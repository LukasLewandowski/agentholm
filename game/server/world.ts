import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { UnitSpecies } from '../../shared/protocol.ts';
import { clip, describeInput, locationForTool, toolLabel } from '../../shared/tools.ts';
import {
  type Actor, BANNERS, COMPANION, type Entry, type Petition, type Preview, type Realm, type ServerMessage,
} from '../shared/protocol.ts';

/** Stwory wbudowanych subagentów stoją na końcu, żeby własny nie wyglądał jak Explore. */
const UNITS: UnitSpecies[] = ['dragon', 'hound', 'wraith', 'imp', 'skeleton', 'eye', 'treant', 'golem'];
const UNIT_FOR_TYPE: Record<string, UnitSpecies> = { Explore: 'eye', Plan: 'treant', 'general-purpose': 'golem' };
const MAX_ENTRIES = 500;
const MAX_RESULT = 4000;

export interface AgentKind {
  name: string;
  description: string;
}

/** Jedno zadanie subagenta, od przywołania do raportu. */
interface Run {
  taskId: string;
  toolUseId: string | null;
  actorId: string;
  title: string;
  lastText: string;
  calls: Set<string>;
}

// Omit na unii gubi pola wariantów, więc rozkładamy ją ręcznie.
type NewEntry = Entry extends infer E ? (E extends Entry ? Omit<E, 'id' | 'at'> : never) : never;

/**
 * Stan gry. Zamienia strumień wiadomości Claude Agent SDK na postacie, rozmowę i zwoje.
 * Nie zna SDK poza typami, więc da się go sprawdzić samymi wiadomościami.
 */
export class World {
  readonly realm: Realm;
  private actors = new Map<string, Actor>();
  private entries: Entry[] = [];
  private petitions = new Map<string, Petition>();
  private runs = new Map<string, Run>();
  /** tool_use_id głównego agenta → wpis w rozmowie. */
  private calls = new Map<string, Entry & { type: 'tool' }>();
  /** Wypowiedź, do której właśnie spływają słowa. */
  private live: (Entry & { type: 'say' }) | null = null;
  private lastSay: (Entry & { type: 'say' }) | null = null;
  private interrupted = false;
  private nextId = 1;
  private emit: (message: ServerMessage) => void;
  private now: () => number;

  constructor(realm: Pick<Realm, 'project' | 'path'>, emit: (message: ServerMessage) => void, now: () => number = Date.now) {
    this.realm = { ...realm, model: null, sessionId: null, busy: false, alive: false };
    this.emit = emit;
    this.now = now;
    this.actors.set(COMPANION, {
      id: COMPANION, role: 'companion', name: 'Claude', description: 'Twój towarzysz. Prowadzi całą robotę i wzywa pozostałych.',
      species: 'mage', color: 2, status: 'idle', location: 'player', bubble: null, attention: false,
    });
  }

  snapshot(): Extract<ServerMessage, { type: 'snapshot' }> {
    return {
      type: 'snapshot', realm: this.realm, actors: [...this.actors.values()], entries: this.entries, petitions: [...this.petitions.values()],
    };
  }

  update(patch: Partial<Realm>): void {
    if (Object.entries(patch).every(([key, value]) => this.realm[key as keyof Realm] === value)) return;
    Object.assign(this.realm, patch);
    this.emit({ type: 'realm', realm: this.realm });
  }

  /** Stali mieszkańcy osady. Ponowne wywołanie nie rusza tych, którzy już są. */
  settle(kinds: AgentKind[]): void {
    for (const { name, description } of kinds) {
      if (this.actors.has(name)) continue;
      this.show({ id: name, role: 'resident', name, description, ...this.look(name), status: 'idle', location: 'tavern', bubble: null, attention: false });
    }
  }

  prompt(text: string, to: string | null): void {
    this.interrupted = false;
    this.add({ type: 'prompt', text, to });
    this.update({ busy: true });
    if (this.companion.status === 'idle') this.change(this.companion, { status: 'thinking', bubble: null });
  }

  notice(text: string, urgent = false): void {
    this.add({ type: 'notice', text, urgent });
  }

  /** Wczytana historia wznowionej sesji. */
  recall(role: 'user' | 'assistant', text: string): void {
    if (role === 'user') this.add({ type: 'prompt', text, to: null });
    else this.add({ type: 'say', text, final: false });
  }

  markInterrupted(): void {
    this.interrupted = true;
  }

  /** Proces Claude Code się skończył: nic już nie pracuje i nikt nie czeka na odpowiedź. */
  halt(): void {
    for (const run of [...this.runs.values()]) this.finish(run, false, 'Praca przerwana, zanim powstał raport.');
    this.endTurn(null);
    this.update({ alive: false, busy: false });
  }

  petition(petition: Omit<Petition, 'actorId' | 'who'>, agentId: string | undefined): void {
    const actor = this.actorOf(agentId);
    this.petitions.set(petition.id, { ...petition, actorId: actor.id, who: actor.name });
    this.emit({ type: 'petition', petition: this.petitions.get(petition.id)! });
    this.change(actor, { attention: true, status: 'waiting', bubble: petition.preview.kind === 'questions' ? 'Mam pytanie' : 'Proszę o zgodę' });
  }

  settlePetition(id: string): void {
    const petition = this.petitions.get(id);
    if (!petition) return;
    this.petitions.delete(id);
    this.emit({ type: 'settled', id });
    const actor = this.actors.get(petition.actorId);
    if (!actor || [...this.petitions.values()].some((p) => p.actorId === actor.id)) return;
    this.change(actor, { attention: false, status: 'thinking', bubble: null });
  }

  taskOf(actorId: string): string | null {
    return [...this.runs.values()].find((run) => run.actorId === actorId)?.taskId ?? null;
  }

  handle(message: SDKMessage): void {
    switch (message.type) {
      case 'system': return this.system(message);
      case 'stream_event': return this.stream(message);
      case 'assistant': return this.assistant(message);
      case 'user': return this.toolResults(message);
      case 'result': return this.result(message);
    }
  }

  private system(message: Extract<SDKMessage, { type: 'system' }>): void {
    switch (message.subtype) {
      case 'init':
        this.update({ model: message.model, sessionId: message.session_id, alive: true });
        break;
      case 'task_started': {
        // W tle bywają też komendy i zadania porządkowe. Postaciami są tylko subagenci.
        if (message.ambient || message.skip_transcript || (message.task_type && message.task_type !== 'local_agent')) break;
        this.begin(message.task_id, message.tool_use_id ?? null, message.subagent_type ?? 'subagent', message.description);
        break;
      }
      case 'task_progress': {
        const run = this.runs.get(message.task_id);
        const actor = run && this.actors.get(run.actorId);
        if (actor && !actor.attention) this.change(actor, { bubble: clip(message.summary ?? message.description) });
        break;
      }
      case 'task_notification': {
        const run = this.runs.get(message.task_id);
        if (run) this.finish(run, message.status === 'completed', run.lastText || message.summary || 'Bez raportu.');
        break;
      }
      case 'compact_boundary':
        this.notice('Kontekst rozmowy został skrócony.');
        break;
    }
  }

  /** Słowa głównego agenta na żywo. Subagenci przychodzą tylko całymi wypowiedziami. */
  private stream(message: Extract<SDKMessage, { type: 'stream_event' }>): void {
    if (message.parent_tool_use_id) return;
    const { event } = message;
    if (event.type === 'message_start') {
      this.live = null;
      this.update({ busy: true });
      if (this.companion.status === 'idle') this.change(this.companion, { status: 'thinking', bubble: null });
    } else if (event.type === 'content_block_start' && event.content_block.type === 'text') {
      this.live = this.add({ type: 'say', text: '', final: false });
    } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta' && this.live) {
      this.live.text += event.delta.text;
      this.emit({ type: 'delta', id: this.live.id, text: event.delta.text });
    }
  }

  private assistant(message: Extract<SDKMessage, { type: 'assistant' }>): void {
    const run = this.runOf(message.agent_id, message.parent_tool_use_id);
    if (!run && (message.agent_id || message.parent_tool_use_id)) return;
    const actor = run ? this.actors.get(run.actorId)! : this.companion;

    for (const block of message.message.content) {
      if (block.type === 'text' && block.text.trim()) {
        if (run) run.lastText = block.text;
        else this.say(block.text);
      } else if (block.type === 'tool_use') {
        const detail = describeInput(block.input);
        const label = toolLabel(block.name);
        if (run) run.calls.add(block.id);
        else this.calls.set(block.id, this.add({ type: 'tool', tool: label, detail, preview: previewOf(block.name, block.input), result: null, state: 'running' }));
        this.change(actor, {
          location: locationForTool(block.name),
          ...(actor.attention ? {} : { status: 'working', bubble: detail ? clip(`${label}: ${detail}`) : label }),
        });
      }
    }
  }

  private toolResults(message: Extract<SDKMessage, { type: 'user' }>): void {
    const { content } = message.message;
    if (typeof content === 'string') return;
    const agentId = 'agent_id' in message ? message.agent_id : undefined;
    const run = this.runOf(agentId, message.parent_tool_use_id);
    for (const block of content) {
      if (block.type !== 'tool_result') continue;
      run?.calls.delete(block.tool_use_id);
      const entry = this.calls.get(block.tool_use_id);
      if (!entry) continue;
      this.calls.delete(block.tool_use_id);
      entry.state = block.is_error ? 'failed' : 'done';
      // Raport subagenta ma własny zwój, a treść pliku po Read tylko zaśmieca rozmowę.
      if (block.is_error || entry.preview?.kind === 'command') entry.result = plain(block.content);
      this.emit({ type: 'entry', entry });
    }
    const actor = run ? this.actors.get(run.actorId)! : agentId || message.parent_tool_use_id ? null : this.companion;
    const pending = run ? run.calls.size : this.calls.size;
    if (actor && pending === 0 && actor.status === 'working') this.change(actor, { status: 'thinking' });
  }

  private result(message: Extract<SDKMessage, { type: 'result' }>): void {
    if (message.subtype === 'success') {
      if (message.is_error) this.notice(message.result || 'Claude Code zgłosił błąd.', true);
      // Komendy lokalne (np. /context) odpowiadają tylko tutaj, bez wypowiedzi agenta.
      else if (!this.lastSay && message.result.trim()) this.say(message.result);
    } else if (this.interrupted) {
      this.notice('Praca przerwana.');
    } else {
      this.notice(message.errors.join('\n') || 'Praca skończyła się błędem.', true);
    }
    this.interrupted = false;
    this.endTurn(this.lastSay?.text ?? null);
    this.update({ busy: false });
  }

  private endTurn(text: string | null): void {
    if (this.lastSay) {
      this.lastSay.final = true;
      this.emit({ type: 'entry', entry: this.lastSay });
    }
    for (const entry of this.calls.values()) {
      entry.state = 'failed';
      this.emit({ type: 'entry', entry });
    }
    this.calls.clear();
    this.live = null;
    this.lastSay = null;
    this.change(this.companion, { status: 'idle', location: 'player', bubble: text && headline(text) });
  }

  private say(text: string): void {
    if (this.live) {
      this.live.text = text;
      this.emit({ type: 'entry', entry: this.live });
      this.lastSay = this.live;
      this.live = null;
    } else {
      this.lastSay = this.add({ type: 'say', text, final: false });
    }
  }

  private begin(taskId: string, toolUseId: string | null, kind: string, title: string): void {
    const resident = this.actors.get(kind);
    const free = resident?.role === 'resident' && !this.taskOf(resident.id);
    const actorId = free ? resident.id : taskId;
    this.runs.set(taskId, { taskId, toolUseId, actorId, title, lastText: '', calls: new Set() });
    if (free) {
      this.change(resident, { status: 'thinking', bubble: clip(title) });
    } else {
      this.show({
        id: actorId, role: 'summoned', name: kind, description: title, ...this.look(kind),
        status: 'thinking', location: 'portal', bubble: clip(title), attention: false,
      });
    }
  }

  private finish(run: Run, ok: boolean, text: string): void {
    this.runs.delete(run.taskId);
    const actor = this.actors.get(run.actorId);
    if (!actor) return;
    this.add({ type: 'report', actorId: actor.id, who: actor.name, title: run.title, text, ok });
    if (actor.role === 'summoned') {
      this.actors.delete(actor.id);
      this.emit({ type: 'gone', id: actor.id });
    } else {
      this.change(actor, { status: 'idle', location: 'tavern', bubble: headline(text), attention: false });
    }
  }

  private runOf(agentId: string | undefined, toolUseId: string | null): Run | undefined {
    if (agentId) return this.runs.get(agentId);
    return toolUseId ? [...this.runs.values()].find((run) => run.toolUseId === toolUseId) : undefined;
  }

  private actorOf(agentId: string | undefined): Actor {
    const run = agentId && this.runs.get(agentId);
    return (run && this.actors.get(run.actorId)) || this.companion;
  }

  private get companion(): Actor {
    return this.actors.get(COMPANION)!;
  }

  /** Najrzadziej używany stwór i barwa, żeby mieszkańcy się nie zlewali. */
  private look(kind: string): Pick<Actor, 'species' | 'color'> {
    const all = [...this.actors.values()];
    const species = UNIT_FOR_TYPE[kind] ?? leastUsed(UNITS, all.map((a) => a.species));
    return { species, color: leastUsed(BANNERS.map((_, i) => i), all.map((a) => a.color)) };
  }

  private show(actor: Actor): void {
    this.actors.set(actor.id, actor);
    this.emit({ type: 'actor', actor });
  }

  private change(actor: Actor, patch: Partial<Actor>): void {
    Object.assign(actor, patch);
    this.emit({ type: 'actor', actor });
  }

  private add<T extends NewEntry>(entry: T): T & { id: number; at: number } {
    const full = { ...entry, id: this.nextId++, at: this.now() };
    this.entries.push(full as unknown as Entry);
    if (this.entries.length > MAX_ENTRIES) this.entries.shift();
    this.emit({ type: 'entry', entry: full as unknown as Entry });
    return full;
  }
}

/** Co pokazać przy narzędziu. `before` dla Write uzupełnia sesja, bo tylko ona czyta dysk. */
export function previewOf(tool: string, input: unknown): Preview | null {
  const i = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const text = (key: string) => (typeof i[key] === 'string' ? (i[key] as string) : '');
  switch (tool) {
    case 'Bash': return { kind: 'command', command: text('command'), note: text('description') || null };
    case 'Edit': return { kind: 'diff', file: text('file_path'), before: text('old_string'), after: text('new_string') };
    case 'Write': return { kind: 'diff', file: text('file_path'), before: '', after: text('content') };
    case 'ExitPlanMode': return text('plan') ? { kind: 'plan', markdown: text('plan') } : null;
    default: return null;
  }
}

/** Pierwsze zdanie bez znaczników Markdown, do dymku. */
export function headline(markdown: string): string {
  const line = markdown.split('\n').map((l) => l.replace(/^[#>*\-\s\d.]+(?=\S)/, '').replace(/[*_`]/g, '').trim()).find((l) => /\p{L}/u.test(l)) ?? '';
  return clip(/^.+?[.!?](?=\s|$)/.exec(line)?.[0] ?? line);
}

function plain(content: unknown): string {
  const text = typeof content === 'string' ? content
    : Array.isArray(content) ? content.map((b: { type?: string; text?: string }) => (b.type === 'text' ? b.text : `[${b.type}]`)).join('\n') : '';
  return text.length > MAX_RESULT ? `${text.slice(0, MAX_RESULT)}\n… (skrócono, całość widzi agent)` : text;
}

function leastUsed<T>(options: readonly T[], used: readonly unknown[]): T {
  const count = (o: T) => used.filter((u) => u === o).length;
  const fewest = Math.min(...options.map(count));
  return options.find((o) => count(o) === fewest)!;
}
