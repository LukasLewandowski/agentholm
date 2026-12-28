import { tr } from '../shared/lang.ts';
import { type Species, speciesName } from '../shared/protocol.ts';

type Send = (event: Record<string, unknown>) => void;

interface Actor {
  session: string;
  /** Typ subagenta. Bohaterowie nazywają się jak ich gatunek. */
  type?: string;
  species: Species;
  agent?: string;
}

const MAG: Actor = { session: 'demo-mag', species: 'mage' };
const KOWAL: Actor = { session: 'demo-kowal', species: 'smith' };
const RYCERZ: Actor = { session: 'demo-rycerz', species: 'knight' };
const OKO: Actor = { session: 'demo-mag', agent: 'oko', type: 'Explore', species: 'eye' };
const SMOK: Actor = { session: 'demo-kowal', agent: 'smok', type: 'code-reviewer', species: 'dragon' };

/** [sekunda, kto, zdarzenie, narzędzie, opis]. Idzie tą samą drogą co prawdziwe hooki. */
type Step = [at: number, who: Actor, event: string, tool?: string, input?: Record<string, string>];

const script = (): Step[] => [
  [0.0, MAG, 'SessionStart'],
  [0.6, KOWAL, 'SessionStart'],
  [1.2, RYCERZ, 'SessionStart'],

  [3, MAG, 'PreToolUse', 'Grep', { pattern: tr('zaklęcie ognia', 'fire spell') }],
  [4, KOWAL, 'PreToolUse', 'Edit', { file_path: tr('miecz.ts', 'sword.ts') }],
  [5, RYCERZ, 'PreToolUse', 'Bash', { command: 'npm test' }],

  [14, MAG, 'PostToolUse', 'Grep', { pattern: tr('zaklęcie ognia', 'fire spell') }],
  [15, MAG, 'PreToolUse', 'Agent', { description: tr('Zbadaj ruiny na północy', 'Explore the northern ruins') }],
  [18, OKO, 'SubagentStart'],
  [19, OKO, 'PreToolUse', 'Glob', { pattern: tr('ruiny/**/*.md', 'ruins/**/*.md') }],

  [16, KOWAL, 'PostToolUse', 'Edit', { file_path: tr('miecz.ts', 'sword.ts') }],
  [17, KOWAL, 'PreToolUse', 'Write', { file_path: tr('tarcza.ts', 'shield.ts') }],

  [18, RYCERZ, 'PreToolUse', 'Bash', { command: 'git push --force' }],
  [21, RYCERZ, 'PermissionRequest', 'Bash', { command: 'git push --force' }],

  [28, KOWAL, 'PreToolUse', 'Agent', { description: tr('Sprawdź jakość stali', 'Check the quality of the steel') }],
  [31, SMOK, 'SubagentStart'],
  [32, SMOK, 'PreToolUse', 'Edit', { file_path: tr('zbroja.ts', 'armor.ts') }],

  [33, RYCERZ, 'PostToolUse', 'Bash', { command: 'git push --force' }],
  [34, RYCERZ, 'PreToolUse', 'Read', { file_path: tr('kodeks.md', 'codex.md') }],
  [36, KOWAL, 'PreToolUse', 'Bash', { command: 'npm run build' }],
  [38, OKO, 'PostToolUse', 'Glob', { pattern: tr('ruiny/**/*.md', 'ruins/**/*.md') }],
  [39, OKO, 'SubagentStop'],
  [40, MAG, 'PreToolUse', 'Write', { file_path: tr('zwoj.md', 'scroll.md') }],

  [48, SMOK, 'SubagentStop'],
  [48, MAG, 'PostToolUse', 'Write', { file_path: tr('zwoj.md', 'scroll.md') }],
  [49, RYCERZ, 'Stop'],
  [51, MAG, 'Notification'],
  [54, KOWAL, 'Stop'],
  [62, MAG, 'Stop'],
];

const LEAVE_AFTER_S = 120;

export class Demo {
  private timers: NodeJS.Timeout[] = [];
  private send: Send;

  constructor(send: Send) {
    this.send = send;
  }

  /** Ponowne wywołanie zaczyna scenariusz od nowa. */
  start(): void {
    this.stop();
    for (const [at, who, event, tool, input] of script()) {
      this.after(at, () => this.send({
        session_id: who.session,
        agent_id: who.agent,
        agent_type: who.type,
        hook_event_name: event,
        tool_name: tool,
        tool_input: input,
        message: event === 'Notification' ? tr('Zwój gotowy. Rzucisz okiem?', 'The scroll is ready. Will you take a look?') : undefined,
        demo_species: who.species,
        demo_name: who.type ?? speciesName(who.species),
      }));
    }
    for (const who of [MAG, KOWAL, RYCERZ]) {
      this.after(LEAVE_AFTER_S, () => this.send({ session_id: who.session, hook_event_name: 'SessionEnd' }));
    }
  }

  stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  private after(seconds: number, run: () => void): void {
    this.timers.push(setTimeout(run, seconds * 1000));
  }
}
