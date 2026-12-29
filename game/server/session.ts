import { readFile, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type {
  AgentInfo, CanUseTool, ModelInfo, Options, PermissionResult, PermissionUpdate, SDKMessage, SDKUserMessage, SlashCommand,
} from '@anthropic-ai/claude-agent-sdk';
import { tr } from '../../shared/lang.ts';
import type { Effort, Lore, Mode, Model, Preview, Question } from '../shared/protocol.ts';
import { EFFORTS } from '../shared/protocol.ts';
import type { ActOf, Verdict } from './acts.ts';
import { World, previewOf } from './world.ts';

type Images = ActOf<'prompt'>['images'];

/** Tyle z SDK potrzebuje gra. Demo i testy podstawiają tu własną wersję. */
export interface AgentStream extends AsyncIterable<SDKMessage> {
  initializationResult(): Promise<{ agents: AgentInfo[]; commands?: SlashCommand[]; models?: ModelInfo[] }>;
  interrupt(): Promise<unknown>;
  stopTask(taskId: string): Promise<void>;
  setModel(model?: string): Promise<void>;
  setPermissionMode(mode: Mode): Promise<unknown>;
  getContextUsage(options?: { detail?: 'summary' | 'full' }): Promise<{ totalTokens: number; maxTokens: number }>;
  /** SDK ma tę metodę, ale nie opisuje jej w typach. Gdyby zniknęła, gra po prostu nie pokaże poziomu effort. */
  getSettings?(): Promise<{ applied?: { effort?: string | null } }>;
  /** Zużycie planu, bez tokenów. Nazwa sama ostrzega, że metoda może zniknąć: wtedy zostają liczby z początku tury. */
  usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET?(options?: { skipBehaviors?: boolean }): Promise<unknown>;
  close(): void;
}
export type RunAgent = (params: { prompt: AsyncIterable<SDKUserMessage>; options: Options }) => AgentStream;

export interface SessionOptions {
  run: RunAgent;
  world: World;
  cwd: string;
  /** Ścieżka do zainstalowanego Claude Code; undefined to wbudowane w SDK. Pytamy przy każdym starcie, bo wybór może się zmienić. */
  engine?: () => string | undefined;
  /** Poziom effort wybrany na tablicy wypraw; null: z ustawień Claude Code. */
  effort?: Effort | null;
  /** Lista modeli, którą zna dopiero działający proces. */
  onModels?: (models: Model[]) => void;
}

interface Pending {
  input: Record<string, unknown>;
  suggestions: PermissionUpdate[];
  settle: (result: PermissionResult) => void;
}

const MAX_PREVIEW = 200_000;
/** Dopisek Claude Code przy każdej komendzie, więc niczego nie wyjaśnia. */
const NO_REASON = /^this command requires approval\.?$/i;
/** Tak Claude Code odpowiada, gdy na dysku nie ma już zapisu rozmowy, którą miało wznowić. */
const TALK_GONE = /no conversation found/i;

/** Rozmowa z jednym procesem Claude Code: prompty w jedną stronę, wiadomości i prośby w drugą. */
export class Session {
  private options: SessionOptions;
  private stream: AgentStream | null = null;
  private starting: Promise<void> | null = null;
  private inbox: Inbox | null = null;
  private pending = new Map<string, Pending>();
  private knowledge: Lore | null = null;
  private closing = false;
  /** Rozmiar okna pamięci Claude Code zna na pewno dopiero po pierwszej odpowiedzi modelu; wcześniej zgaduje. */
  private sized = false;
  /** Z tym poziomem effort proces wstaje, także po drzemce. */
  effort: Effort | null;
  /** Poszła komenda /effort, więc to jej poziom ma przetrwać drzemkę, a nie ten z tablicy. */
  private retuned = false;

  constructor(options: SessionOptions) {
    this.options = options;
    this.effort = options.effort ?? null;
  }

  private get world(): World {
    return this.options.world;
  }

  /** Nic nie robi, także w tle, i nikt na nic nie czeka, więc proces można uśpić. */
  get idle(): boolean {
    const { quest, working } = this.world;
    return this.stream !== null && quest.state === 'ready' && !working && quest.errands === 0 && this.pending.size === 0;
  }

  /** Pyta działające Claude Code o zużycie planu; null, gdy nie ma kogo zapytać albo nie zna odpowiedzi. */
  async usage(): Promise<unknown> {
    return (await this.stream?.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET?.({ skipBehaviors: true }).catch(() => null)) ?? null;
  }

  /** Budzi Claude Code. Równoległe wywołania czekają na ten sam start. */
  start(): Promise<void> {
    if (this.stream && !this.starting) return Promise.resolve();
    return this.starting ??= this.wake(this.options.engine?.()).finally(() => { this.starting = null; });
  }

  private async wake(engine: string | undefined): Promise<void> {
    const { run, cwd } = this.options;
    const { quest } = this.world;
    const inbox = new Inbox();
    this.closing = this.sized = false;
    if (quest.state === 'asleep') this.world.update({ state: 'waking' });
    const stream = run({
      prompt: inbox,
      options: {
        cwd, model: quest.model ?? undefined, effort: this.effort ?? undefined, permissionMode: quest.mode, resume: quest.sessionId ?? undefined, pathToClaudeCodeExecutable: engine,
        env: cleanEnv(process.env), canUseTool: this.ask,
        includePartialMessages: true, forwardSubagentText: true, agentProgressSummaries: true,
        // Bez tego SDK zaczyna z pustym promptem systemowym, a ma być jak w Claude Code.
        systemPrompt: { type: 'preset', preset: 'claude_code' },
      },
    });
    this.inbox = inbox;
    this.stream = stream;
    let failure: unknown = null;
    const ended = this.pump(stream, () => failure !== null).catch(() => {});
    try {
      const { agents, commands = [], models = [] } = await stream.initializationResult();
      const own = await ownAgents(cwd);
      this.knowledge = {
        commands: commands.map((c) => ({ name: c.name, description: c.description, hint: c.argumentHint })),
        agents: agents.map(({ name, description }) => ({ name, description, own: own.has(name) })).toSorted((a, b) => Number(b.own) - Number(a.own)),
        models: models.map((m) => ({ value: m.value, id: m.resolvedModel ?? m.value, name: m.value === 'default' ? tr('Domyślny', 'Default') : m.displayName, description: m.description, efforts: m.supportedEffortLevels ?? [], auto: m.supportsAutoMode ?? false })),
      };
      this.options.onModels?.(this.knowledge.models);
      if (quest.state === 'waking') this.world.update({ state: 'ready' });
      void this.gauge(stream);
    } catch (error) {
      failure = error;
      stream.close();
      await ended;
      if (!(await stat(cwd).catch(() => null))) {
        this.world.halt();
        this.world.notice(tr(`Nie ma już folderu tej wyprawy: ${cwd}`, `The folder of this quest is gone: ${cwd}`), true);
        throw error;
      }
      if (quest.sessionId && TALK_GONE.test(reasonOf(error)) && !this.closing) {
        this.world.update({ sessionId: null, context: null });
        this.world.notice(tr('Nie ma już zapisu tej rozmowy: Claude Code domyślnie kasuje je po 30 dniach bez użycia. Zaczynam nową w tym samym folderze.', 'This conversation is no longer saved: by default Claude Code deletes them after 30 days without use. Starting a new one in the same folder.'));
        return this.wake(engine);
      }
      if (engine && !this.closing) {
        this.world.notice(tr(`Zainstalowane Claude Code nie ruszyło (${reasonOf(error)}). Próbuję z wbudowanym.`, `The installed Claude Code did not start (${reasonOf(error)}). Trying the bundled one.`), true);
        return this.wake(undefined);
      }
      this.world.halt();
      this.world.notice(tr(`Claude Code nie ruszyło: ${reasonOf(error)}`, `Claude Code did not start: ${reasonOf(error)}`), true);
      throw error;
    }
  }

  async prompt(text: string, to: string | null, images: Images = []): Promise<void> {
    this.world.prompt(text, to, images.length);
    try {
      await this.start();
    } catch {
      return; // Powód jest już w rozmowie.
    }
    // Przerwane, zanim Claude Code wstało: prompt zostaje w rozmowie, ale już nie rusza.
    if (this.world.quest.stopped) return this.world.rest();
    const words = to ? tr(`Użyj subagenta "${to}" do tego zadania i przekaż mu je w całości:\n\n${text}`, `Use the "${to}" subagent for this task and pass it on in full:\n\n${text}`) : text;
    const content = images.length
      ? [...images.map(({ type, data }) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: type, data } })), ...(words.trim() ? [{ type: 'text' as const, text: words }] : [])]
      : words;
    if (/^\/effort\b/.test(text)) this.retuned = true;
    this.inbox?.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
  }

  /** Model i tryb działają od razu, a uśpiona wyprawa zapamięta je na pobudkę. */
  async tune({ model, mode }: { model?: string; mode?: Mode }): Promise<void> {
    if (this.stream) {
      await this.start();
      if (model) await this.stream.setModel(model);
      if (model) this.sized = false;
      if (mode) await this.stream.setPermissionMode(mode);
      // Każdy model ma własny poziom effort.
      if (model) void this.gauge(this.stream);
    }
    this.world.update({ ...(model && { model }), ...(mode && { mode }) });
  }

  /** Komendy, subagenci i modele zna dopiero działający proces. */
  async lore(): Promise<Lore> {
    if (!this.knowledge) await this.start();
    return this.knowledge!;
  }

  answer(id: string, verdict: Verdict): void {
    const request = this.pending.get(id);
    if (!request) return;
    const { input, suggestions } = request;
    switch (verdict.decision) {
      case 'allow': return request.settle({ behavior: 'allow', updatedInput: input });
      case 'always': return request.settle({ behavior: 'allow', updatedInput: input, updatedPermissions: suggestions });
      case 'answer': return request.settle({ behavior: 'allow', updatedInput: { ...input, answers: verdict.answers } });
      case 'deny': return request.settle({ behavior: 'deny', message: verdict.message.trim() || tr('Użytkownik odmówił. Nie próbuj obejść tej decyzji, zapytaj, co dalej.', 'The user said no. Do not try to work around this decision, ask what to do next.') });
    }
  }

  get working(): boolean {
    return this.stream !== null && this.world.working;
  }

  /** Czy proces już wstał i odpowiada na pytania. */
  get awake(): boolean {
    return this.stream !== null && this.starting === null;
  }

  /**
   * Kończy turę razem z subagentami, także tymi w tle: Claude Code zatrzymuje ich samo, dopóki nie zgłosimy
   * `perTaskStopAffordance`. Komendy w tle żyją dalej, a koniec każdej z nich zaczyna nową turę.
   */
  async interrupt(by: 'player' | 'limit' = 'player'): Promise<void> {
    if (!this.stream || (by === 'player' && !this.world.busy)) return;
    this.world.stop(by);
    if (!this.starting) await this.stream.interrupt();
  }

  async dismiss(actorId: string): Promise<void> {
    const task = this.world.taskOf(actorId);
    if (task) await this.stream?.stopTask(task);
  }

  /** Zamyka proces po cichu. Rozmowa zostaje na dysku i następny prompt ją wznowi. */
  close(): void {
    if (!this.stream) return;
    this.closing = true;
    this.stream.close();
    this.stream = this.inbox = null;
    this.withdraw();
    this.world.halt();
  }

  private async pump(stream: AgentStream, stillborn: () => boolean): Promise<void> {
    let reason = tr('Claude Code zakończyło pracę. Następny prompt wznowi rozmowę.', 'Claude Code has exited. The next prompt will resume the conversation.');
    try {
      for await (const message of stream) {
        if (this.stream !== stream) return;
        // Wynik przed końcem startu to tylko powód porażki. O niej opowie wake().
        if (message.type === 'result' && this.starting) continue;
        this.world.handle(message);
        this.follow(stream, message);
        if (message.type !== 'result') continue;
        void this.measure(stream);
        void this.gauge(stream);
      }
    } catch (error) {
      reason = tr(`Claude Code przerwało: ${reasonOf(error)}`, `Claude Code stopped: ${reasonOf(error)}`);
    }
    if (this.stream !== stream) return;
    // Czekamy, aż wake() dowie się o porażce: o nieudanym starcie opowie po swojemu.
    await new Promise((done) => setImmediate(done));
    this.stream = this.inbox = null;
    if (this.closing || stillborn()) return;
    this.withdraw();
    this.world.halt();
    this.world.notice(reason, true);
  }

  private withdraw(): void {
    for (const request of [...this.pending.values()]) request.settle({ behavior: 'deny', message: tr('Sesja się skończyła.', 'The session is over.') });
  }

  /** Pamięć rośnie z każdą odpowiedzią, a nie dopiero na koniec tury, która potrafi trwać pół godziny. */
  private follow(stream: AgentStream, message: SDKMessage): void {
    if (message.type === 'system' && message.subtype === 'compact_boundary') return void this.measure(stream);
    const used = weightOf(message);
    if (!used) return;
    const { context } = this.world.quest;
    if (context && context.used !== used) this.world.update({ context: { used, max: context.max } });
    if (this.sized) return;
    this.sized = true;
    void this.measure(stream);
  }

  private async measure(stream: AgentStream): Promise<void> {
    const usage = await stream.getContextUsage({ detail: 'summary' }).catch(() => null);
    if (!usage || this.stream !== stream) return;
    const known = this.sized ? null : this.world.quest.context;
    this.world.update({ context: { used: usage.totalTokens, max: known?.max ?? usage.maxTokens } });
  }

  /** Pytamy samo Claude Code, zamiast czytać komendę /effort: tylko ono wie, co naprawdę obowiązuje. */
  private async gauge(stream: AgentStream): Promise<void> {
    const settings = await stream.getSettings?.().catch(() => null);
    if (!settings || this.stream !== stream) return;
    const effort = settings.applied?.effort ?? null;
    if (this.retuned && this.effort) this.effort = EFFORTS.find((level) => level === effort) ?? this.effort;
    this.retuned = false;
    this.world.update({ effort });
  }

  private ask: CanUseTool = async (tool, input, { signal, suggestions = [], suppressAlwaysAllowRule, defaultToNo, decisionReason, requestId, agentID }) => {
    const preview = await this.preview(tool, input);
    const id = `${this.world.quest.id}:${requestId}`;
    if (signal.aborted) return { behavior: 'deny', message: tr('Prośba wycofana.', 'Request withdrawn.') };
    return new Promise((done) => {
      const settle = (result: PermissionResult) => {
        if (!this.pending.delete(id)) return;
        signal.removeEventListener('abort', withdraw);
        this.world.settlePetition(id);
        done(result);
      };
      const withdraw = () => settle({ behavior: 'deny', message: tr('Prośba wycofana.', 'Request withdrawn.') });
      signal.addEventListener('abort', withdraw);
      this.pending.set(id, { input, suggestions, settle });
      this.world.petition({
        id, tool, preview, reason: decisionReason && !NO_REASON.test(decisionReason) ? decisionReason : null, careful: defaultToNo ?? false,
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

/** Ile tokenów ma rozmowa po tej odpowiedzi głównego agenta. 0: to nie odpowiedź modelu albo mówi subagent. */
function weightOf(message: SDKMessage): number {
  if ((message.type !== 'assistant' && message.type !== 'stream_event') || message.parent_tool_use_id || ('agent_id' in message && message.agent_id)) return 0;
  // Wypowiedź przychodzi, zanim policzono jej słowa. Pełną liczbę podaje dopiero koniec strumienia.
  const usage = message.type === 'assistant' ? message.message.usage : message.event.type === 'message_delta' ? message.event.usage : null;
  if (usage?.input_tokens == null) return 0;
  return usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.output_tokens ?? 0);
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Subagenci zdefiniowani w repo i Twoi własni. Do nich można pisać wprost. */
async function ownAgents(cwd: string): Promise<Set<string>> {
  const folders = [join(cwd, '.claude/agents'), join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'agents')];
  return new Set((await Promise.all(folders.map(agentNames))).flat());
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

const scopes = (): Record<PermissionUpdate['destination'], string> => ({
  session: tr('w tej sesji', 'in this session'), localSettings: tr('na stałe w tym repo (tylko u Ciebie)', 'permanently in this repo (only for you)'), projectSettings: tr('na stałe w tym repo (dla wszystkich)', 'permanently in this repo (for everyone)'),
  userSettings: tr('na stałe we wszystkich projektach', 'permanently in all projects'), cliArg: tr('w tej sesji', 'in this session'),
});

function describeUpdate(update: PermissionUpdate): string {
  const scope = scopes()[update.destination];
  switch (update.type) {
    case 'setMode': return update.mode === 'acceptEdits' ? tr(`wszystkie edycje plików ${scope}`, `all file edits ${scope}`) : tr(`tryb ${update.mode} ${scope}`, `${update.mode} mode ${scope}`);
    case 'addDirectories': return tr(`dostęp do ${update.directories.join(', ')} ${scope}`, `access to ${update.directories.join(', ')} ${scope}`);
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
