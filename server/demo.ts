import type { Species } from '../shared/protocol.ts';

type Send = (event: Record<string, unknown>) => void;

interface Actor {
  session: string;
  name: string;
  species: Species;
  agent?: string;
}

const MAG: Actor = { session: 'demo-mag', name: 'Mag', species: 'mage' };
const KOWAL: Actor = { session: 'demo-kowal', name: 'Kowal', species: 'smith' };
const RYCERZ: Actor = { session: 'demo-rycerz', name: 'Rycerz', species: 'knight' };
const OKO: Actor = { session: 'demo-mag', agent: 'oko', name: 'Explore', species: 'eye' };
const SMOK: Actor = { session: 'demo-kowal', agent: 'smok', name: 'code-reviewer', species: 'dragon' };

/** [sekunda, kto, zdarzenie, narzędzie, opis]. Idzie tą samą drogą co prawdziwe hooki. */
type Step = [at: number, who: Actor, event: string, tool?: string, input?: Record<string, string>];

const SCRIPT: Step[] = [
  [0.0, MAG, 'SessionStart'],
  [0.6, KOWAL, 'SessionStart'],
  [1.2, RYCERZ, 'SessionStart'],

  [3, MAG, 'PreToolUse', 'Grep', { pattern: 'zaklęcie ognia' }],
  [4, KOWAL, 'PreToolUse', 'Edit', { file_path: 'miecz.ts' }],
  [5, RYCERZ, 'PreToolUse', 'Bash', { command: 'npm test' }],

  [14, MAG, 'PostToolUse', 'Grep', { pattern: 'zaklęcie ognia' }],
  [15, MAG, 'PreToolUse', 'Agent', { description: 'Zbadaj ruiny na północy' }],
  [18, OKO, 'SubagentStart'],
  [19, OKO, 'PreToolUse', 'Glob', { pattern: 'ruiny/**/*.md' }],

  [16, KOWAL, 'PostToolUse', 'Edit', { file_path: 'miecz.ts' }],
  [17, KOWAL, 'PreToolUse', 'Write', { file_path: 'tarcza.ts' }],

  [18, RYCERZ, 'PreToolUse', 'Bash', { command: 'git push --force' }],
  [21, RYCERZ, 'PermissionRequest', 'Bash', { command: 'git push --force' }],

  [28, KOWAL, 'PreToolUse', 'Agent', { description: 'Sprawdź jakość stali' }],
  [31, SMOK, 'SubagentStart'],
  [32, SMOK, 'PreToolUse', 'Edit', { file_path: 'zbroja.ts' }],

  [33, RYCERZ, 'PostToolUse', 'Bash', { command: 'git push --force' }],
  [34, RYCERZ, 'PreToolUse', 'Read', { file_path: 'kodeks.md' }],
  [36, KOWAL, 'PreToolUse', 'Bash', { command: 'npm run build' }],
  [38, OKO, 'PostToolUse', 'Glob', { pattern: 'ruiny/**/*.md' }],
  [39, OKO, 'SubagentStop'],
  [40, MAG, 'PreToolUse', 'Write', { file_path: 'zwoj.md' }],

  [48, SMOK, 'SubagentStop'],
  [48, MAG, 'PostToolUse', 'Write', { file_path: 'zwoj.md' }],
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
    for (const [at, who, event, tool, input] of SCRIPT) {
      this.after(at, () => this.send({
        session_id: who.session,
        agent_id: who.agent,
        agent_type: who.agent && who.name,
        hook_event_name: event,
        tool_name: tool,
        tool_input: input,
        message: event === 'Notification' ? 'Zwój gotowy. Rzucisz okiem?' : undefined,
        demo_species: who.species,
        demo_name: who.name,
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
