import type {
  AgentState, HeroSpecies, LogEntry, ServerMessage, Species, UnitSpecies,
} from '../shared/protocol.ts';
import { BANNERS, LOCATION_LABEL } from '../shared/protocol.ts';
import { ASKS_HUMAN, clip, describeInput, locationForTool, toolLabel } from '../shared/tools.ts';

const HEROES: HeroSpecies[] = ['mage', 'smith', 'knight', 'minotaur', 'lich', 'archangel', 'demon'];
const UNITS: UnitSpecies[] = ['golem', 'dragon', 'skeleton', 'imp', 'treant', 'eye', 'hound', 'wraith'];

/** Znane typy subagentów dostają stałego stwora, reszta najrzadziej używanego. */
const UNIT_FOR_TYPE: Record<string, UnitSpecies> = {
  Explore: 'eye',
  Plan: 'treant',
  'general-purpose': 'golem',
};

const LOG_SIZE = 40;
/** Równoległe narzędzia startują w tej samej chwili; ich PreToolUse nie kasuje wykrzyknika. */
const PARALLEL_WINDOW_MS = 1000;

export interface RegistryOptions {
  emit: (message: ServerMessage) => void;
  now?: () => number;
  idleAfterMs?: number;
  /** Sesja bez zdarzeń przez ten czas znika (np. zamknięta bez hooka SessionEnd). */
  staleAfterMs?: number;
}

/** Stan, którego przeglądarka nie potrzebuje. */
interface Internal {
  state: AgentState;
  currentCall: string | null;
  asking: { call: string | null; at: number } | null;
}

interface HookEvent {
  session_id: string;
  hook_event_name: string;
  agent_id: string | null;
  agent_type: string | null;
  tool_name: string | null;
  tool_input: unknown;
  message: string | null;
  cwd: string | null;
  source: string | null;
  /** Tylko demo: wymusza postać i imię. */
  species: Species | null;
  name: string | null;
}

export type HandleResult = { ok: true } | { ok: false; error: string };

export class AgentRegistry {
  private agents = new Map<string, Internal>();
  private log: LogEntry[] = [];
  private nextLogId = 1;
  private emit: (message: ServerMessage) => void;
  private now: () => number;
  private idleAfterMs: number;
  private staleAfterMs: number;

  constructor(options: RegistryOptions) {
    this.emit = options.emit;
    this.now = options.now ?? Date.now;
    this.idleAfterMs = options.idleAfterMs ?? 30_000;
    this.staleAfterMs = options.staleAfterMs ?? 30 * 60_000;
  }

  snapshot(): Extract<ServerMessage, { type: 'snapshot' }> {
    return { type: 'snapshot', agents: [...this.agents.values()].map((a) => a.state), log: this.log };
  }

  handle(raw: unknown): HandleResult {
    const event = parse(raw);
    if (typeof event === 'string') return { ok: false, error: event };

    const id = event.agent_id ? `${event.session_id}:${event.agent_id}` : event.session_id;
    const known = this.agents.get(id);

    if (event.hook_event_name === 'SessionEnd') {
      this.removeSession(event.session_id);
      return { ok: true };
    }
    if (event.hook_event_name === 'SubagentStop') {
      // Claude Code zgłasza tu też wewnętrznych agentów (np. podpowiedzi promptów).
      // Nigdy ich nie widzieliśmy, więc nie ma kogo odprawić.
      if (known && event.agent_id) {
        this.say(known.state, 'wraca do portalu');
        this.remove(id);
      }
      return { ok: true };
    }

    const agent = known ?? this.spawn(id, event);
    agent.state.lastEventAt = this.now();
    this.apply(agent, event);
    this.emit({ type: 'agent', agent: agent.state });
    return { ok: true };
  }

  /** Wołane co sekundę: usypia nieaktywnych i usuwa porzuconych. */
  tick(): void {
    const now = this.now();
    for (const [id, { state }] of this.agents) {
      const silence = now - state.lastEventAt;
      if (silence >= this.staleAfterMs) {
        this.remove(id);
      } else if (silence >= this.idleAfterMs && state.status !== 'idle') {
        rest(state);
        this.emit({ type: 'agent', agent: state });
      }
    }
  }

  private apply(agent: Internal, event: HookEvent): void {
    const { state } = agent;
    const tool = event.tool_name;
    const detail = describeInput(event.tool_input);
    const call = tool && `${tool}|${detail ?? ''}`;
    const what = tool && (detail ? `${toolLabel(tool)}: ${detail}` : toolLabel(tool));

    switch (event.hook_event_name) {
      case 'PreToolUse': {
        if (!tool) break;
        const parallel = agent.asking && this.now() - agent.asking.at < PARALLEL_WINDOW_MS;
        if (parallel) break;
        clearAttention(agent);
        agent.currentCall = call;
        state.status = 'working';
        state.location = locationForTool(tool);
        state.tool = toolLabel(tool);
        state.detail = detail;
        if (ASKS_HUMAN.has(tool)) this.ask(agent, call, 'Czeka na Twoją odpowiedź');
        this.say(state, `${what} (${LOCATION_LABEL[state.location]})`, state.attention);
        break;
      }

      case 'PostToolUse':
      case 'PostToolUseFailure': {
        const failed = event.hook_event_name === 'PostToolUseFailure';
        if (failed && what) this.say(state, `nie powiodło się: ${what}`);
        if (agent.asking && agent.asking.call === call) clearAttention(agent);
        const stillAsking = agent.asking !== null;
        const olderParallelCall = agent.currentCall !== null && agent.currentCall !== call;
        if (stillAsking || olderParallelCall) break;
        agent.currentCall = null;
        state.status = 'thinking';
        break;
      }

      case 'PermissionRequest':
        if (tool) {
          state.location = locationForTool(tool);
          state.tool = toolLabel(tool);
          state.detail = detail;
        }
        agent.currentCall = call;
        this.ask(agent, call, event.message ?? (what ? `Prosi o zgodę: ${what}` : 'Prosi o zgodę'));
        this.say(state, state.message!, true);
        break;

      case 'Notification':
        state.location = 'tavern';
        this.ask(agent, agent.asking?.call ?? null, event.message ?? 'Ma dla Ciebie wiadomość');
        this.say(state, state.message!, true);
        break;

      case 'SessionStart':
        // Kompaktowanie kontekstu też zgłasza SessionStart, ale w środku pracy.
        if (event.source === 'compact') break;
        clearAttention(agent);
        rest(state);
        break;

      case 'SubagentStart':
      case 'UserPromptSubmit':
        clearAttention(agent);
        agent.currentCall = null;
        state.status = 'thinking';
        break;

      case 'Stop':
      case 'StopFailure':
      case 'Interrupt':
        clearAttention(agent);
        agent.currentCall = null;
        rest(state);
        this.say(state, event.hook_event_name === 'Stop' ? 'skończył, odpoczywa' : 'przerwał pracę');
        break;
    }
  }

  private ask(agent: Internal, call: string | null, message: string): void {
    agent.asking = { call, at: this.now() };
    agent.state.status = 'waiting';
    agent.state.attention = true;
    agent.state.message = clip(message, 140);
  }

  private spawn(id: string, event: HookEvent): Internal {
    const kind = event.agent_id ? 'unit' : 'hero';
    const peers = [...this.agents.values()].map((a) => a.state);
    const sameSession = peers.find((p) => p.sessionId === event.session_id);
    const species = event.species
      ?? (kind === 'unit'
        ? UNIT_FOR_TYPE[event.agent_type ?? ''] ?? leastUsed(UNITS, peers.map((p) => p.species), id)
        : leastUsed(HEROES, peers.map((p) => p.species), id));
    const folder = event.cwd?.split(/[\\/]/).filter(Boolean).pop();
    const name = event.name
      ?? (kind === 'unit' ? event.agent_type ?? 'subagent' : folder ?? `sesja ${event.session_id.slice(0, 6)}`);

    const agent: Internal = {
      currentCall: null,
      asking: null,
      state: {
        id,
        sessionId: event.session_id,
        kind,
        name: clip(name, 40),
        species,
        color: sameSession?.color ?? leastUsed(BANNERS.map((_, i) => i), peers.map((p) => p.color)),
        status: 'idle',
        location: kind === 'unit' ? 'portal' : 'tavern',
        tool: null,
        detail: null,
        attention: false,
        message: null,
        lastEventAt: this.now(),
      },
    };
    this.agents.set(id, agent);
    this.say(agent.state, kind === 'unit' ? 'przybywa przez portal' : 'wkracza do osady');
    return agent;
  }

  private removeSession(sessionId: string): void {
    for (const [id, { state }] of [...this.agents]) {
      if (state.sessionId !== sessionId) continue;
      if (state.kind === 'hero') this.say(state, 'opuszcza osadę');
      this.remove(id);
    }
  }

  private remove(id: string): void {
    if (this.agents.delete(id)) this.emit({ type: 'remove', id });
  }

  private say(state: AgentState, text: string, urgent = false): void {
    const entry: LogEntry = {
      id: this.nextLogId++, at: this.now(), name: state.name, color: state.color, text, urgent,
    };
    this.log = [...this.log, entry].slice(-LOG_SIZE);
    this.emit({ type: 'log', entry });
  }
}

function rest(state: AgentState): void {
  state.status = 'idle';
  state.location = 'tavern';
}

function clearAttention(agent: Internal): void {
  agent.asking = null;
  agent.state.attention = false;
  agent.state.message = null;
}

/** Wśród najrzadziej użytych wybiera los zależny od id, więc nowa sesja nie jest zawsze Magiem. */
function leastUsed<T>(options: readonly T[], used: readonly unknown[], seed = ''): T {
  const count = (o: T) => used.filter((u) => u === o).length;
  const fewest = Math.min(...options.map(count));
  const free = options.filter((o) => count(o) === fewest);
  let hash = 0;
  for (const char of seed) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return free[hash % free.length]!;
}

function parse(raw: unknown): HookEvent | string {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return 'oczekiwano obiektu JSON';
  const r = raw as Record<string, unknown>;
  const text = (key: string) => (typeof r[key] === 'string' && r[key] ? (r[key] as string) : null);
  const session_id = text('session_id');
  const hook_event_name = text('hook_event_name');
  if (!session_id) return 'brak pola session_id';
  if (!hook_event_name) return 'brak pola hook_event_name';
  const species = text('demo_species');
  return {
    session_id: session_id.slice(0, 200),
    hook_event_name,
    agent_id: text('agent_id')?.slice(0, 200) ?? null,
    agent_type: text('agent_type'),
    tool_name: text('tool_name')?.slice(0, 200) ?? null,
    tool_input: r.tool_input,
    message: text('message'),
    cwd: text('cwd'),
    source: text('source'),
    species: species && ([...HEROES, ...UNITS] as string[]).includes(species) ? (species as Species) : null,
    name: text('demo_name'),
  };
}
