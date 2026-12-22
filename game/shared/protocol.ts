// Kontrakt między serwerem a przeglądarką. Tylko typy i stałe, bez logiki.

import type { LocationId, Species } from '../../shared/protocol.ts';

export { BANNERS, LOCATION_LABEL, SPECIES_LABEL } from '../../shared/protocol.ts';
export type { LocationId, Species };

/** companion: główny agent; resident: subagent zdefiniowany w repo; summoned: każdy inny, na czas zadania. */
export type Role = 'companion' | 'resident' | 'summoned';
export type ActorStatus = 'idle' | 'thinking' | 'working' | 'waiting';

export const COMPANION = 'companion';

export interface Actor {
  id: string;
  role: Role;
  name: string;
  description: string;
  species: Species;
  /** Indeks w palecie BANNERS. */
  color: number;
  status: ActorStatus;
  /** Gdzie postać ma być; 'player' to miejsce przy bohaterze. */
  location: LocationId | 'player';
  /** Jedno zdanie do dymku: co robi teraz albo z czym wrócił. */
  bubble: string | null;
  /** Czeka na Twoją decyzję. */
  attention: boolean;
}

export type Preview =
  | { kind: 'command'; command: string; note: string | null }
  | { kind: 'diff'; file: string; before: string; after: string }
  | { kind: 'plan'; markdown: string }
  | { kind: 'questions'; questions: Question[] }
  | { kind: 'raw'; text: string };

export interface Question {
  question: string;
  header: string;
  multiSelect: boolean;
  options: { label: string; description: string }[];
}

/** Prośba o zgodę albo pytanie. Agent stoi, dopóki nie odpowiesz. */
export interface Petition {
  id: string;
  actorId: string;
  who: string;
  tool: string;
  reason: string | null;
  preview: Preview;
  /** Co dokładnie da „zawsze pozwalaj”; null, gdy nie wolno tego proponować. */
  always: string | null;
  /** Bez skrótu klawiszowego: przypadkowy klawisz nie może tego zatwierdzić. */
  careful: boolean;
}

interface EntryBase {
  id: number;
  at: number;
}
export type Entry = EntryBase & (
  | { type: 'prompt'; text: string; to: string | null }
  | { type: 'say'; text: string; final: boolean }
  | { type: 'tool'; tool: string; detail: string | null; preview: Preview | null; result: string | null; state: 'running' | 'done' | 'failed' }
  | { type: 'report'; actorId: string; who: string; title: string; text: string; ok: boolean }
  | { type: 'notice'; text: string; urgent: boolean }
);

export interface Realm {
  project: string;
  path: string;
  model: string | null;
  sessionId: string | null;
  busy: boolean;
  /** Proces Claude Code działa. Gdy padnie, następny prompt go wznowi. */
  alive: boolean;
}

export type ServerMessage =
  | { type: 'snapshot'; realm: Realm; actors: Actor[]; entries: Entry[]; petitions: Petition[] }
  | { type: 'realm'; realm: Realm }
  | { type: 'actor'; actor: Actor }
  | { type: 'gone'; id: string }
  | { type: 'entry'; entry: Entry }
  | { type: 'delta'; id: number; text: string }
  | { type: 'petition'; petition: Petition }
  | { type: 'settled'; id: string };

export type Verdict =
  | { decision: 'allow' }
  | { decision: 'always' }
  | { decision: 'deny'; message: string }
  | { decision: 'answer'; answers: Record<string, string | string[]> };

export type ClientMessage =
  | { type: 'hello'; token: string }
  | { type: 'prompt'; text: string; to: string | null }
  | { type: 'verdict'; id: string; verdict: Verdict }
  | { type: 'interrupt' }
  | { type: 'dismiss'; actorId: string };
