import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type {
  AgentInfo, CanUseTool, Options, PermissionResult, PermissionUpdate, SDKMessage, SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';
import type { Preview, Question, Verdict } from '../shared/protocol.ts';
import { type AgentKind, World, previewOf } from './world.ts';

/** Tyle z SDK potrzebuje gra. Demo i testy podstawiają tu własną wersję. */
export interface AgentStream extends AsyncIterable<SDKMessage> {
  initializationResult(): Promise<{ agents: AgentInfo[] }>;
  interrupt(): Promise<unknown>;
  stopTask(taskId: string): Promise<void>;
  close(): void;
}
export type RunAgent = (params: { prompt: AsyncIterable<SDKUserMessage>; options: Options }) => AgentStream;

export interface SessionOptions {
  run: RunAgent;
  world: World;
  cwd: string;
  resume?: string;
  model?: string;
  /** Kto mieszka w osadzie na stałe. Domyślnie subagenci z repo. */
  residents?: (agents: AgentInfo[], cwd: string) => Promise<AgentKind[]>;
}

interface Pending {
  input: Record<string, unknown>;
  suggestions: PermissionUpdate[];
  settle: (result: PermissionResult) => void;
}

const MAX_PREVIEW = 200_000;
const MAX_RESIDENTS = 9;

/** Rozmowa z jednym procesem Claude Code: prompty w jedną stronę, wiadomości i prośby w drugą. */
export class Session {
  private options: SessionOptions;
  private stream: AgentStream | null = null;
  private inbox: Inbox | null = null;
  private pending = new Map<string, Pending>();
  private closing = false;

  constructor(options: SessionOptions) {
    this.options = options;
  }

  private get world(): World {
    return this.options.world;
  }

  async start(): Promise<void> {
    const { run, cwd, model } = this.options;
    const inbox = new Inbox();
    const resume = this.world.realm.sessionId ?? this.options.resume;
    const stream = run({
      prompt: inbox,
      options: {
        cwd, model, resume, env: cleanEnv(process.env), canUseTool: this.ask,
        includePartialMessages: true, forwardSubagentText: true, agentProgressSummaries: true,
        // Bez tego SDK zaczyna z pustym promptem systemowym, a ma być jak w Claude Code.
        systemPrompt: { type: 'preset', preset: 'claude_code' },
      },
    });
    this.inbox = inbox;
    this.stream = stream;
    void this.pump(stream);
    const { agents } = await stream.initializationResult();
    this.world.settle(await (this.options.residents ?? ownAgents)(agents, cwd));
    this.world.update({ alive: true });
  }

  async prompt(text: string, to: string | null): Promise<void> {
    this.world.prompt(text, to);
    try {
      if (!this.stream) await this.start();
    } catch {
      return; // Powód zapisał już pump().
    }
    const content = to ? `Użyj subagenta "${to}" do tego zadania i przekaż mu je w całości:\n\n${text}` : text;
    this.inbox?.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
  }

  answer(id: string, verdict: Verdict): void {
    const request = this.pending.get(id);
    if (!request) return;
    const { input, suggestions } = request;
    switch (verdict.decision) {
      case 'allow': return request.settle({ behavior: 'allow', updatedInput: input });
      case 'always': return request.settle({ behavior: 'allow', updatedInput: input, updatedPermissions: suggestions });
      case 'answer': return request.settle({ behavior: 'allow', updatedInput: { ...input, answers: verdict.answers } });
      case 'deny': return request.settle({ behavior: 'deny', message: verdict.message.trim() || 'Użytkownik odmówił. Nie próbuj obejść tej decyzji, zapytaj, co dalej.' });
    }
  }

  async interrupt(): Promise<void> {
    if (!this.stream || !this.world.realm.busy) return;
    this.world.markInterrupted();
    await this.stream.interrupt();
  }

  async dismiss(actorId: string): Promise<void> {
    const task = this.world.taskOf(actorId);
    if (task) await this.stream?.stopTask(task);
  }

  close(): void {
    this.closing = true;
    this.stream?.close();
  }

  private async pump(stream: AgentStream): Promise<void> {
    let reason = 'Claude Code zakończył pracę. Następny prompt wznowi rozmowę.';
    try {
      for await (const message of stream) this.world.handle(message);
    } catch (error) {
      reason = `Claude Code przerwał: ${error instanceof Error ? error.message : String(error)}`;
    }
    if (this.stream === stream) this.stream = this.inbox = null;
    if (this.closing) return;
    for (const request of [...this.pending.values()]) request.settle({ behavior: 'deny', message: 'Sesja się skończyła.' });
    this.world.halt();
    this.world.notice(reason, true);
  }

  private ask: CanUseTool = async (tool, input, { signal, suggestions = [], suppressAlwaysAllowRule, defaultToNo, decisionReason, requestId, agentID }) => {
    const preview = await this.preview(tool, input);
    if (signal.aborted) return { behavior: 'deny', message: 'Prośba wycofana.' };
    return new Promise((done) => {
      const settle = (result: PermissionResult) => {
        if (!this.pending.delete(requestId)) return;
        signal.removeEventListener('abort', withdraw);
        this.world.settlePetition(requestId);
        done(result);
      };
      const withdraw = () => settle({ behavior: 'deny', message: 'Prośba wycofana.' });
      signal.addEventListener('abort', withdraw);
      this.pending.set(requestId, { input, suggestions, settle });
      this.world.petition({
        id: requestId, tool, preview, reason: decisionReason ?? null, careful: defaultToNo ?? false,
        always: suppressAlwaysAllowRule || preview.kind === 'questions' || suggestions.length === 0 ? null : suggestions.map(describeUpdate).join('; '),
      }, agentID);
    });
  };

  private async preview(tool: string, input: Record<string, unknown>): Promise<Preview> {
    if (tool === 'AskUserQuestion' && Array.isArray(input.questions)) return { kind: 'questions', questions: input.questions.map(toQuestion) };
    const preview = previewOf(tool, input);
    if (tool === 'Write' && preview?.kind === 'diff') {
      const current = await readFile(resolve(this.options.cwd, preview.file), 'utf8').catch(() => '');
      return { ...preview, before: current.length > MAX_PREVIEW ? '' : current };
    }
    return preview ?? { kind: 'raw', text: JSON.stringify(input, null, 2) };
  }
}

/** Kolejka promptów, z której SDK czyta przez całe życie sesji. */
class Inbox implements AsyncIterable<SDKUserMessage> {
  private queue: SDKUserMessage[] = [];
  private wake: (() => void) | null = null;

  push(message: SDKUserMessage): void {
    this.queue.push(message);
    this.wake?.();
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<SDKUserMessage> {
    for (;;) {
      const next = this.queue.shift();
      if (next) yield next;
      else await new Promise<void>((wake) => { this.wake = wake; });
    }
  }
}

/** Mieszkają tu subagenci z repo i Twoi własni; gdy ich brak, ci wbudowani. Reszta przychodzi portalem. */
async function ownAgents(agents: AgentInfo[], cwd: string): Promise<AgentKind[]> {
  const folders = [join(cwd, '.claude/agents'), join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'agents')];
  const own = new Set((await Promise.all(folders.map(agentNames))).flat());
  const mine = agents.filter((a) => own.has(a.name));
  const builtin = agents.filter((a) => ['Explore', 'Plan', 'general-purpose'].includes(a.name));
  return (mine.length ? mine : builtin).slice(0, MAX_RESIDENTS).map(({ name, description }) => ({ name, description }));
}

export async function agentNames(folder: string): Promise<string[]> {
  const files = (await readdir(folder, { recursive: true }).catch(() => [])).filter((f) => f.endsWith('.md'));
  const names = await Promise.all(files.map(async (file) => {
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(await readFile(join(folder, file), 'utf8').catch(() => ''))?.[1] ?? '';
    return /^name:\s*["']?(.+?)["']?\s*$/m.exec(head)?.[1] ?? null;
  }));
  return names.filter((n) => n !== null);
}

/** Gra uruchomiona z terminala Claude Code nie może udawać jego sesji podrzędnej. */
export function cleanEnv(env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const inherited = /^(CLAUDECODE|AI_AGENT|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_CODE_(CHILD|SESSION|MESSAGING|STARTER)_.*|CLAUDE_CODE_(ENTRYPOINT|EXECPATH|SSE_PORT))$/;
  return Object.fromEntries(Object.entries(env).filter(([key]) => !inherited.test(key)));
}

const SCOPE: Record<PermissionUpdate['destination'], string> = {
  session: 'w tej sesji', localSettings: 'na stałe w tym repo (tylko u Ciebie)', projectSettings: 'na stałe w tym repo (dla wszystkich)',
  userSettings: 'na stałe we wszystkich projektach', cliArg: 'w tej sesji',
};

function describeUpdate(update: PermissionUpdate): string {
  const scope = SCOPE[update.destination];
  switch (update.type) {
    case 'setMode': return update.mode === 'acceptEdits' ? `wszystkie edycje plików ${scope}` : `tryb ${update.mode} ${scope}`;
    case 'addDirectories': return `dostęp do ${update.directories.join(', ')} ${scope}`;
    case 'addRules': return `${update.rules.map((r) => (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName)).join(', ')} ${scope}`;
    default: return `${update.type} ${scope}`;
  }
}

function toQuestion(raw: unknown): Question {
  const q = raw as Partial<Question>;
  return {
    question: q.question ?? '', header: q.header ?? '', multiSelect: q.multiSelect ?? false,
    options: (q.options ?? []).map((o) => ({ label: o.label, description: o.description ?? '' })),
  };
}
