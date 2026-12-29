import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { tr } from '../../shared/lang.ts';
import { UNITS, UNIT_FOR_TYPE, leastUsed } from '../../shared/looks.ts';
import { clip, describeInput, locationForTool, toolLabel } from '../../shared/tools.ts';
import { type Actor, type Entry, type Limit, MAX_ENTRIES, MODES, type Objective, type Petition, type Preview, type Quest, type ServerMessage } from '../shared/protocol.ts';
import { type Readings, fromEvent } from './allowance.ts';
import { type Feat, Ledger, makesCommit } from './deeds.ts';

const MAX_RESULT = 4000;
const WANE_MS = 2000;

interface Call {
  tool: string;
  input: unknown;
  at: number;
  /** Wpis w rozmowie; narzędzia subagentów go nie mają. */
  entry: (Entry & { type: 'tool' }) | null;
}

/** Jedno zadanie subagenta, od przywołania do raportu. */
interface Run {
  taskId: string;
  toolUseId: string | null;
  actorId: string;
  title: string;
  lastText: string;
  calls: Map<string, Call>;
}

export interface WorldHooks {
  emit: (message: ServerMessage) => void;
  /** Ukończona praca, za którą należą się punkty. */
  onFeat?: (feat: Feat) => void;
  onLimit?: (limit: Limit) => void;
  /** Zużycie planu, które Claude Code podaje na początku tury. */
  onUse?: (use: Readings) => void;
  /** Tura zaczyna się bez promptu, bo skończyła się komenda w tle. */
  onStir?: () => void;
  /** Agent użył gita albo skończył turę: gałąź mogła się zmienić. `since`: od kiedy szukać commita, którego nie widać w wyniku. */
  onGit?: (since: number | null) => void;
  now?: () => number;
}

// Omit na unii gubi pola wariantów, więc rozkładamy ją ręcznie.
type NewEntry = Entry extends infer E ? (E extends Entry ? Omit<E, 'id' | 'at'> : never) : never;

/**
 * Stan jednej wyprawy. Zamienia strumień wiadomości Claude Agent SDK na postacie, rozmowę i zwoje.
 * Nie zna SDK poza typami, więc da się go sprawdzić samymi wiadomościami.
 */
export class World {
  readonly quest: Quest;
  readonly ledger: Ledger;
  private actors = new Map<string, Actor>();
  private entries: Entry[] = [];
  private petitions = new Map<string, Petition>();
  private runs = new Map<string, Run>();
  /** tool_use_id głównego agenta → wywołanie. */
  private calls = new Map<string, Call>();
  private objectives = new Map<string, Objective>();
  /** Wypowiedź, do której właśnie spływają słowa. */
  private live: (Entry & { type: 'say' }) | null = null;
  private lastSay: (Entry & { type: 'say' }) | null = null;
  /** Odpowiedź komendy lokalnej w tej turze. Zostaje w rozmowie i w dymku, ale nie jest zwojem. */
  private reply: string | null = null;
  /** Przerwanie poszło, a wynik tej tury jeszcze nie wrócił. */
  private stopping = false;
  private waning: NodeJS.Timeout | undefined;
  private nextId = 1;
  private cwd: string;
  private hooks: Required<WorldHooks>;

  constructor(quest: Quest, cwd: string, hooks: WorldHooks, proofs: string[] = []) {
    this.quest = quest;
    this.cwd = cwd;
    this.hooks = { onFeat: () => {}, onLimit: () => {}, onUse: () => {}, onStir: () => {}, onGit: () => {}, now: Date.now, ...hooks };
    this.ledger = new Ledger(quest.tests, proofs);
    quest.objectives.forEach((objective, i) => this.objectives.set(String(i), objective));
    this.actors.set(quest.id, {
      id: quest.id, quest: quest.id, role: 'hero', name: quest.title, description: quest.project,
      species: quest.species, color: quest.color, status: 'idle', location: 'tavern', bubble: null, attention: false,
    });
  }

  get busy(): boolean {
    return this.quest.state === 'busy';
  }

  /** Subagent w tle pracuje dalej także wtedy, gdy bohater skończył już swoją turę. */
  get working(): boolean {
    return this.busy || this.runs.size > 0;
  }

  /** Wszyscy, którzy pracowali, stoją i czekają na decyzję gracza. */
  get waiting(): boolean {
    return this.petitions.size >= this.runs.size + Number(this.busy);
  }

  snapshot(): { actors: Actor[]; entries: Entry[]; petitions: Petition[] } {
    return { actors: [...this.actors.values()], entries: this.entries, petitions: [...this.petitions.values()] };
  }

  update(patch: Partial<Quest>): void {
    if (Object.entries(patch).every(([key, value]) => this.quest[key as keyof Quest] === value)) return;
    Object.assign(this.quest, patch);
    if (patch.title) this.change(this.hero, { name: patch.title });
    this.hooks.emit({ type: 'quest', quest: this.quest });
  }

  prompt(text: string, to: string | null, images = 0): void {
    this.stopping = false;
    this.add({ type: 'prompt', text, to, images });
    this.update({ state: 'busy', stopped: null, touchedAt: this.hooks.now() });
    if (this.hero.status === 'idle') this.change(this.hero, { status: 'thinking', bubble: null });
  }

  /** Zwoje przeczytane przez człowieka. */
  seen(ids: number[]): void {
    const unread = this.quest.unread.filter((id) => !ids.includes(id));
    if (unread.length !== this.quest.unread.length) this.update({ unread });
  }

  deed(feat: Feat, xp: number): void {
    this.add({ type: 'deed', kind: feat.kind, text: feat.text, xp });
    this.update({ xp: this.quest.xp + xp });
  }

  committed(hash: string, subject: string): void {
    this.reward(this.ledger.commit(hash, subject));
  }

  notice(text: string, urgent = false): void {
    this.add({ type: 'notice', text, urgent });
  }

  /** Wczytana historia wznowionej sesji: same wpisy, bez ruchu postaci i bez punktów. */
  recall(messages: { type: 'user' | 'assistant' | 'system'; message: unknown; parent_tool_use_id: string | null }[]): void {
    let last: (Entry & { type: 'say' }) | null = null;
    for (const { type, message, parent_tool_use_id } of messages) {
      const content = (message as { content?: unknown } | null)?.content;
      if (type === 'system' || parent_tool_use_id) continue;
      const blocks = (typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : []) as {
        type: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean;
      }[];
      for (const block of blocks) {
        if (block.type === 'text' && block.text?.trim()) {
          // <command-name>, [Request interrupted…] i podobne to notatki Claude Code, nie słowa rozmowy.
          if (type === 'user' && /^(<|\[Request interrupted)/.test(block.text)) continue;
          if (type === 'user') {
            if (last) last.final = true;
            last = null;
            this.add({ type: 'prompt', text: block.text, to: null, images: blocks.filter((b) => b.type === 'image').length });
          } else {
            const entry = this.add({ type: 'say', text: block.text, final: false });
            // Potwierdzenie komendy lokalnej nie było zwojem, więc i w historii nim nie jest.
            if (!isLocal(message)) last = entry;
          }
        } else if (block.type === 'tool_use' && block.name) {
          const entry = this.add({ type: 'tool', tool: toolLabel(block.name), detail: describeInput(block.input), preview: this.preview(block.name, block.input), result: null, state: 'done' });
          this.calls.set(block.id!, { tool: block.name, input: block.input, at: 0, entry });
        } else if (block.type === 'tool_result') {
          const entry = this.calls.get(block.tool_use_id!)?.entry;
          if (!entry) continue;
          if (block.is_error) entry.state = 'failed';
          if (block.is_error || entry.preview?.kind === 'command') entry.result = plain(block.content);
        }
      }
    }
    if (last) last.final = true;
    this.calls.clear();
  }

  stop(by: NonNullable<Quest['stopped']>): void {
    this.stopping = true;
    this.update({ stopped: by });
  }

  /** Koniec przerwanej tury. O progu zużycia opowiada gildia, bo to ona zna powód. */
  rest(): void {
    if (this.quest.stopped === 'player') this.notice(tr('Praca przerwana.', 'Work interrupted.'));
    this.stopping = false;
    this.endTurn(null);
    this.update({ state: 'ready', touchedAt: this.hooks.now() });
  }

  /** Proces Claude Code się skończył: nic już nie pracuje i nikt nie czeka na odpowiedź. */
  halt(): void {
    for (const run of [...this.runs.values()]) this.finish(run, false, tr('Praca przerwana, zanim powstał raport.', 'The work was interrupted before there was a report.'));
    this.endTurn(null);
    clearTimeout(this.waning);
    // Komendy w tle giną razem z procesem, a nowy o nich nie wspomni.
    this.update({ state: 'asleep', effort: null, errands: 0 });
  }

  petition(petition: Omit<Petition, 'actorId' | 'who' | 'quest'>, agentId: string | undefined): void {
    const actor = this.actorOf(agentId);
    this.petitions.set(petition.id, { ...petition, preview: this.nearby(petition.preview), quest: this.quest.id, actorId: actor.id, who: actor.role === 'hero' ? 'Claude' : actor.name });
    this.hooks.emit({ type: 'petition', petition: this.petitions.get(petition.id)! });
    this.change(actor, { attention: true, status: 'waiting', bubble: petition.preview.kind === 'questions' ? tr('Mam pytanie', 'I have a question') : tr('Proszę o zgodę', 'I need your approval') });
  }

  settlePetition(id: string): void {
    const petition = this.petitions.get(id);
    if (!petition) return;
    this.petitions.delete(id);
    this.hooks.emit({ type: 'settled', id });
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
      case 'rate_limit_event': {
        const { status, resetsAt, utilization } = message.rate_limit_info;
        this.hooks.onUse(fromEvent(message.rate_limit_info));
        return this.hooks.onLimit({ blocked: status === 'rejected', used: status === 'allowed' ? null : utilization ?? null, resetsAt: resetsAt ?? null });
      }
    }
  }

  private system(message: Extract<SDKMessage, { type: 'system' }>): void {
    switch (message.subtype) {
      case 'init':
        this.update({ model: message.model, sessionId: message.session_id, ...(isMode(message.permissionMode) ? { mode: message.permissionMode } : {}) });
        // Pierwszy znak nowej tury, jeszcze zanim pójdzie zapytanie do modelu.
        if (this.quest.state === 'ready') this.hooks.onStir();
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
        if (run) this.finish(run, message.status === 'completed', run.lastText || message.summary || tr('Bez raportu.', 'No report.'));
        break;
      }
      case 'background_tasks_changed':
        // Zawsze cały stan, a nie zmiana. Subagentów w tle widać jako postacie, a zadania porządkowe to nie praca.
        this.awaitErrands(message.tasks.filter((task) => !task.ambient && task.task_type !== 'local_agent').length);
        break;
      case 'compact_boundary':
        this.notice(tr('Kontekst rozmowy został skrócony.', 'The conversation context was shortened.'));
        break;
      case 'api_retry':
        this.change(this.hero, { bubble: tr(`Serwer Claude nie odpowiada, próba ${message.attempt}`, `Claude’s server is not responding, attempt ${message.attempt}`) });
        break;
      case 'status':
        if (isMode(message.permissionMode)) this.update({ mode: message.permissionMode });
        break;
    }
  }

  /** Koniec komendy zaczyna nową turę dopiero po chwili. Bez tej zwłoki bohater wołałby w przerwie, że skończył. */
  private awaitErrands(errands: number): void {
    clearTimeout(this.waning);
    if (this.busy || errands >= this.quest.errands) return this.update({ errands });
    this.waning = setTimeout(() => this.update({ errands }), WANE_MS).unref();
  }

  /** Słowa głównego agenta na żywo. Subagenci przychodzą tylko całymi wypowiedziami. */
  private stream(message: Extract<SDKMessage, { type: 'stream_event' }>): void {
    if (message.parent_tool_use_id) return;
    const { event } = message;
    if (event.type === 'message_start') {
      this.live = null;
      // Po przerwaniu mogą jeszcze dolecieć resztki tej samej tury. Dopiero nowa znosi znak postoju.
      if (!this.busy) {
        this.stopping = false;
        this.update({ state: 'busy', stopped: null });
        this.hooks.onStir();
      }
      if (this.hero.status === 'idle') this.change(this.hero, { status: 'thinking', bubble: null });
    } else if (event.type === 'content_block_start' && event.content_block.type === 'text') {
      this.live = this.add({ type: 'say', text: '', final: false });
    } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta' && this.live) {
      this.live.text += event.delta.text;
      this.hooks.emit({ type: 'delta', quest: this.quest.id, id: this.live.id, text: event.delta.text });
    }
  }

  private assistant(message: Extract<SDKMessage, { type: 'assistant' }>): void {
    const run = this.runOf(message.agent_id, message.parent_tool_use_id);
    if (!run && (message.agent_id || message.parent_tool_use_id)) return;
    const actor = run ? this.actors.get(run.actorId)! : this.hero;

    for (const block of message.message.content) {
      if (block.type === 'text' && block.text.trim()) {
        if (run) run.lastText = block.text;
        else if (isLocal(message.message) && !message.error) this.answer(block.text);
        else this.say(block.text);
      } else if (block.type === 'tool_use') {
        const detail = describeInput(block.input);
        const label = toolLabel(block.name);
        const entry = run ? null : this.add({ type: 'tool', tool: label, detail, preview: this.preview(block.name, block.input), result: null, state: 'running' });
        (run ? run.calls : this.calls).set(block.id, { tool: block.name, input: block.input, at: this.hooks.now(), entry });
        if (block.name === 'TodoWrite') this.plan(block.input);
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
      const calls = run ? run.calls : this.calls;
      const call = calls.get(block.tool_use_id);
      if (!call) continue;
      calls.delete(block.tool_use_id);
      const failed = block.is_error ?? false;
      const { entry } = call;
      if (entry) {
        entry.state = failed ? 'failed' : 'done';
        // Raport subagenta ma własny zwój, a treść pliku po Read tylko zaśmieca rozmowę.
        if (failed || entry.preview?.kind === 'command') entry.result = plain(block.content);
        this.publish(entry);
      }
      if (!failed) this.planned(call, 'tool_use_result' in message ? message.tool_use_result : null);
      const feats = this.ledger.observe(call.tool, call.input, plain(block.content, Infinity), failed);
      this.reward(feats);
      const { command } = (call.input ?? {}) as { command?: unknown };
      if (typeof command !== 'string' || !/\bgit\b/.test(command)) continue;
      // „git commit -q” milczy, więc o nowy commit trzeba zapytać samo repo.
      this.hooks.onGit(!failed && makesCommit(command) && !feats.some((f) => f.kind === 'commit') ? call.at : null);
    }
    const actor = run ? this.actors.get(run.actorId)! : agentId || message.parent_tool_use_id ? null : this.hero;
    const pending = run ? run.calls.size : this.calls.size;
    if (actor && pending === 0 && actor.status === 'working') this.change(actor, { status: 'thinking' });
  }

  private result(message: Extract<SDKMessage, { type: 'result' }>): void {
    // Spóźnione echo przerwania na progu: tura już się skończyła, więc znak postoju zostaje.
    if (message.subtype === 'error_during_execution' && !this.busy && this.quest.stopped === 'limit') return;
    // Gdy plan się skończył, tura kończy się „sukcesem” z błędem. To też postój, a nie gotowa praca.
    if (this.stopping && (message.subtype !== 'success' || (message.is_error && this.quest.stopped === 'limit'))) {
      this.update({ cost: message.total_cost_usd ?? this.quest.cost });
      this.rest();
      return this.hooks.onGit(null);
    }
    // Zdążył skończyć, zanim dotarło przerwanie: to zwykły, gotowy zwój.
    this.stopping = false;
    this.update({ stopped: null });
    if (message.subtype === 'success') {
      if (message.is_error) this.notice(message.result || tr('Claude Code zgłosił błąd.', 'Claude Code reported an error.'), true);
      // Starsze Claude Code odpowiada na komendy lokalne (np. /context) tylko tutaj, bez wypowiedzi.
      else if (!this.lastSay && !this.reply && message.result.trim()) this.answer(message.result);
    } else {
      this.notice(message.errors.join('\n') || tr('Praca skończyła się błędem.', 'The work ended with an error.'), true);
    }
    this.endTurn(this.lastSay?.text ?? this.reply);
    this.update({ state: 'ready', cost: message.total_cost_usd ?? this.quest.cost, touchedAt: this.hooks.now() });
    this.hooks.onGit(null);
  }

  private endTurn(text: string | null): void {
    // Urwane zdanie to nie zwój: zostaje w rozmowie, ale bohater nikogo do niego nie woła.
    if (this.lastSay && !this.quest.stopped) {
      this.lastSay.final = true;
      this.publish(this.lastSay);
      this.update({ unread: [...this.quest.unread, this.lastSay.id] });
    }
    for (const { entry } of this.calls.values()) {
      if (!entry) continue;
      entry.state = 'failed';
      this.publish(entry);
    }
    this.calls.clear();
    this.live = null;
    this.lastSay = null;
    this.reply = null;
    this.change(this.hero, { status: 'idle', location: 'tavern', bubble: text && headline(text) });
  }

  private say(text: string): void {
    if (this.live) {
      this.live.text = text;
      this.publish(this.live);
      this.lastSay = this.live;
      this.live = null;
    } else {
      this.lastSay = this.add({ type: 'say', text, final: false });
    }
  }

  private answer(text: string): void {
    this.reply = text;
    this.add({ type: 'say', text, final: false });
  }

  private begin(taskId: string, toolUseId: string | null, kind: string, title: string): void {
    const actorId = `${this.quest.id}/${taskId}`;
    this.runs.set(taskId, { taskId, toolUseId, actorId, title, lastText: '', calls: new Map() });
    this.show({
      id: actorId, quest: this.quest.id, role: 'unit', name: kind, description: title, species: this.speciesFor(kind), color: this.quest.color,
      status: 'thinking', location: 'portal', bubble: clip(title), attention: false,
    });
  }

  private finish(run: Run, ok: boolean, text: string): void {
    this.runs.delete(run.taskId);
    const actor = this.actors.get(run.actorId);
    if (!actor) return;
    const { id } = this.add({ type: 'report', who: actor.name, title: run.title, text, ok });
    if (ok || !this.quest.stopped) this.update({ unread: [...this.quest.unread, id] });
    this.actors.delete(actor.id);
    this.hooks.emit({ type: 'gone', id: actor.id });
  }

  /** Lista celów, którą prowadzi agent. TodoWrite przysyła ją zawsze w całości. */
  private plan(input: unknown): void {
    const { todos } = (input ?? {}) as { todos?: { content?: string; status?: Objective['status'] }[] };
    if (!Array.isArray(todos)) return;
    const before = new Map([...this.objectives.values()].map((o) => [o.text, o.status]));
    this.objectives = new Map(todos.map((todo, i) => [String(i), { text: clip(todo.content ?? '', 200), status: todo.status ?? 'pending' }]));
    for (const { text, status } of this.objectives.values()) {
      if (status === 'completed' && before.has(text) && before.get(text) !== 'completed') this.reward(this.ledger.objective(text));
    }
    this.update({ objectives: [...this.objectives.values()] });
  }

  /** Nowsze Claude Code prowadzi cele osobnymi narzędziami, a numer celu podaje dopiero w odpowiedzi. */
  private planned({ tool, input }: Call, output: unknown): void {
    if (tool === 'TaskCreate') {
      const task = (output as { task?: { id?: string; subject?: string } } | null)?.task;
      if (!task?.id) return;
      if ([...this.objectives.values()].every((o) => o.status === 'completed')) this.objectives.clear();
      this.objectives.set(task.id, { text: clip(task.subject ?? '', 200), status: 'pending' });
    } else if (tool === 'TaskUpdate') {
      const { taskId, status } = input as { taskId?: string; status?: string };
      const objective = this.objectives.get(taskId ?? '');
      if (!objective || !status) return;
      if (status === 'deleted') this.objectives.delete(taskId!);
      else objective.status = status as Objective['status'];
      if (status === 'completed') this.reward(this.ledger.objective(objective.text));
    } else {
      return;
    }
    this.update({ objectives: [...this.objectives.values()] });
  }

  private reward(feats: Feat[]): void {
    if (this.ledger.tests !== this.quest.tests) this.update({ tests: this.ledger.tests });
    for (const feat of feats) this.hooks.onFeat(feat);
  }

  private runOf(agentId: string | undefined, toolUseId: string | null): Run | undefined {
    if (agentId) return this.runs.get(agentId);
    return toolUseId ? [...this.runs.values()].find((run) => run.toolUseId === toolUseId) : undefined;
  }

  private actorOf(agentId: string | undefined): Actor {
    const run = agentId && this.runs.get(agentId);
    return (run && this.actors.get(run.actorId)) || this.hero;
  }

  private get hero(): Actor {
    return this.actors.get(this.quest.id)!;
  }

  /** Stały wygląd dla znanych subagentów, a dla reszty stwór, którego tu jeszcze nie ma. */
  private speciesFor(kind: string): Actor['species'] {
    return UNIT_FOR_TYPE[kind] ?? leastUsed(UNITS, [...this.actors.values()].map((a) => a.species), kind);
  }

  private preview(tool: string, input: unknown): Preview | null {
    const preview = previewOf(tool, input);
    return preview && this.nearby(preview);
  }

  /** Podgląd ze ścieżką liczoną od folderu wyprawy. */
  private nearby(preview: Preview): Preview {
    return preview.kind === 'diff' && preview.file.startsWith(`${this.cwd}/`) ? { ...preview, file: preview.file.slice(this.cwd.length + 1) } : preview;
  }

  private show(actor: Actor): void {
    this.actors.set(actor.id, actor);
    this.hooks.emit({ type: 'actor', actor });
  }

  private change(actor: Actor, patch: Partial<Actor>): void {
    Object.assign(actor, patch);
    this.hooks.emit({ type: 'actor', actor });
  }

  private add<T extends NewEntry>(entry: T): T & { id: number; at: number } {
    const full = { ...entry, id: this.nextId++, at: this.hooks.now() };
    this.entries.push(full as unknown as Entry);
    // Nowy wpis zajmuje miejsce najstarszego, ale nie zwoju, na który ktoś jeszcze czeka.
    if (this.entries.length > MAX_ENTRIES) this.entries.splice(this.entries.findIndex((e) => e !== this.lastSay && !this.quest.unread.includes(e.id)), 1);
    this.publish(full as unknown as Entry);
    return full;
  }

  private publish(entry: Entry): void {
    this.hooks.emit({ type: 'entry', quest: this.quest.id, entry });
  }
}

export const isMode = (mode: unknown): mode is Quest['mode'] => MODES.some((known) => known === mode);

/** Tak Claude Code podpisuje wypowiedzi, których nie napisał model: odpowiedzi komend lokalnych i błędy API. */
const isLocal = (message: unknown): boolean => (message as { model?: unknown } | null)?.model === '<synthetic>';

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

function plain(content: unknown, limit = MAX_RESULT): string {
  const text = typeof content === 'string' ? content
    : Array.isArray(content) ? content.map((b: { type?: string; text?: string }) => (b.type === 'text' ? b.text : `[${b.type}]`)).join('\n') : '';
  return text.length > limit ? `${text.slice(0, limit)}\n… (${tr('skrócono, całość widzi agent', 'shortened, the agent sees all of it')})` : text;
}
