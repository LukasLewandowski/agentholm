// Kontrakt między serwerem a przeglądarką: typy, stałe i nazwy.

import { tr } from '../../shared/lang.ts';
import type { LocationId, Species } from '../../shared/protocol.ts';
import type { Allowance } from './allowance.ts';
import type { DeedKind, Hero } from './rpg.ts';

export { BANNERS, placeName } from '../../shared/protocol.ts';
export type { LocationId, Species };

/** Tyle wpisów rozmowy pamiętają serwer i karta, więc cały dzień pracy ich nie zapcha. */
export const MAX_ENTRIES = 500;
/** Ile obrazków mieści się w jednym prompcie i ile może ważyć każdy z nich. */
export const MAX_IMAGES = 8;
export const MAX_IMAGE_BYTES = 5_000_000;

/** Kiedy Claude pyta o zgodę. Trybu bez żadnych pytań gra celowo nie podaje. */
export const MODES = ['default', 'acceptEdits', 'plan', 'auto'] as const;
export type Mode = (typeof MODES)[number];
export const MODE_LABEL: Record<Mode, string> = {
  default: tr('pyta o zgodę', 'asks for approval'), acceptEdits: tr('edytuje bez pytania', 'edits without asking'), plan: tr('najpierw plan', 'plan first'), auto: tr('sam ocenia ryzyko', 'judges the risk itself'),
};

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];
/** Z czym wyprawa rusza w drogę. null: tak, jak każą ustawienia Claude Code. */
export interface Outfit {
  model: string | null;
  effort: Effort | null;
  mode: Mode;
}

export interface Objective {
  text: string;
  status: 'pending' | 'in_progress' | 'completed';
}

/** Jedno zadanie: folder, rozmowa z Claude Code i bohater, który je prowadzi. */
export interface Quest {
  id: string;
  title: string;
  /** Nazwa repozytorium albo folderu. */
  project: string;
  path: string;
  branch: string | null;
  /** Osobna kopia robocza repo (git worktree). */
  worktree: boolean;
  species: Species;
  /** Indeks w palecie BANNERS. */
  color: number;
  /** asleep: proces nie działa, najbliższy prompt go obudzi. */
  state: 'asleep' | 'waking' | 'ready' | 'busy';
  /** Kto zatrzymał pracę w połowie: gracz klawiszem P albo jego próg zużycia planu. Mija z następną turą. */
  stopped: 'player' | 'limit' | null;
  /** Komendy, które agent zostawił w tle. Koniec każdej z nich sam zaczyna nową turę. */
  errands: number;
  model: string | null;
  mode: Mode;
  /** Poziom effort, z którym ruszy najbliższy prompt. null: proces śpi albo model go nie ma. */
  effort: string | null;
  sessionId: string | null;
  /** Zajęte miejsce w pamięci rozmowy, w tokenach. */
  context: { used: number; max: number } | null;
  /** Koszt według cennika API, w dolarach. */
  cost: number;
  objectives: Objective[];
  /** Zwoje, których jeszcze nie czytałeś. */
  unread: number[];
  /** Wynik ostatnich testów; null, gdy nikt ich tu nie uruchamiał. */
  tests: 'green' | 'red' | null;
  /** Doświadczenie zdobyte w tej wyprawie. Od niego zależy nagroda. */
  xp: number;
  touchedAt: number;
}

export type ActorStatus = 'idle' | 'thinking' | 'working' | 'waiting';

/** Postać w obozie. hero: Claude prowadzący wyprawę; unit: jego subagent na czas zadania. */
export interface Actor {
  id: string;
  quest: string;
  role: 'hero' | 'unit';
  name: string;
  description: string;
  species: Species;
  color: number;
  status: ActorStatus;
  location: LocationId;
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
  quest: string;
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
  | { type: 'prompt'; text: string; to: string | null; images: number }
  | { type: 'say'; text: string; final: boolean }
  | { type: 'tool'; tool: string; detail: string | null; preview: Preview | null; result: string | null; state: 'running' | 'done' | 'failed' }
  | { type: 'report'; who: string; title: string; text: string; ok: boolean }
  | { type: 'deed'; kind: DeedKind; text: string; xp: number }
  | { type: 'notice'; text: string; urgent: boolean }
);

/** Ukończona praca. Tylko za nią są punkty. */
export interface Deed {
  kind: DeedKind;
  text: string;
  xp: number;
  at: number;
  quest: string;
  project: string;
}

export interface Project {
  name: string;
  path: string;
  branch: string | null;
  /** Kiedy ostatnio coś się tu działo. */
  at: number;
}
export interface Worktree {
  path: string;
  branch: string | null;
  /** Główna kopia repo, a nie dodatkowa. */
  main: boolean;
}
export interface PastTalk {
  id: string;
  title: string;
  branch: string | null;
  at: number;
}
export interface Survey {
  name: string;
  path: string;
  /** null: to nie jest repozytorium git, więc nie ma też worktree. */
  worktrees: Worktree[] | null;
  /** Od czego może wyrosnąć nowa gałąź: najpierw główna, potem ta, na której stoi główny folder. */
  bases: string[];
  /** Rozmowy z Claude Code z tego folderu, także te z terminala. */
  talks: PastTalk[];
}

export interface FileChange {
  path: string;
  state: 'new' | 'edited' | 'deleted' | 'renamed';
  added: number;
  removed: number;
  /** Linie w formacie unified diff, bez nagłówków. */
  patch: string;
}
export interface Changes {
  branch: string | null;
  /** Od czego liczymy różnicę: gałąź główna albo ostatni commit. */
  base: string;
  commits: { hash: string; subject: string }[];
  files: FileChange[];
  /** Ile plików pominęliśmy, bo zmian jest za dużo. */
  hidden: number;
}

/** `id` to pełna nazwa modelu, do którego prowadzi skrót w rodzaju „opus”. */
export interface Model {
  value: string;
  id: string;
  name: string;
  description: string;
  /** Poziomy effort, które ten model zna. */
  efforts: Effort[];
  /** Czy umie sam oceniać ryzyko (tryb „auto”). */
  auto: boolean;
}

/** Czym można się posłużyć w promptach tej wyprawy. */
export interface Lore {
  commands: { name: string; description: string; hint: string }[];
  agents: { name: string; description: string; own: boolean }[];
  models: Model[];
}

export type EngineKind = 'installed' | 'bundled';
export interface Engines {
  chosen: EngineKind;
  installed: { version: string; path: string } | null;
  bundled: string | null;
}

/** Limit planu Claude, gdy zbliża się do końca. */
export interface Limit {
  used: number | null;
  resetsAt: number | null;
  blocked: boolean;
}

export type Reward = { xp: number; relic: string | null };

/** Co oddają polecenia, które na coś odpowiadają. Reszta oddaje tylko „zrobione”. */
export interface Gives {
  read: Entry[];
  lore: Lore;
  files: string[];
  changes: Changes;
  projects: Project[];
  folders: string[];
  survey: Survey;
  embark: string;
  finish: Reward;
}

export type ServerMessage =
  | {
    type: 'snapshot'; quests: Quest[]; actors: Actor[]; petitions: Petition[]; hero: Hero; engines: Engines; limit: Limit | null; allowance: Allowance; awake: boolean; demo: boolean;
    /** Ostatni wybór z tablicy wypraw i ostatnia znana lista modeli. */
    outfit: Outfit; models: Model[];
    /** Wyprawa do otwarcia, gdy folder podał terminal albo ekran startowy. */
    invite: string | null;
  }
  | { type: 'quest'; quest: Quest }
  | { type: 'invite'; quest: string }
  | { type: 'farewell'; id: string }
  | { type: 'actor'; actor: Actor }
  | { type: 'gone'; id: string }
  | { type: 'entry'; quest: string; entry: Entry }
  | { type: 'delta'; quest: string; id: number; text: string }
  | { type: 'petition'; petition: Petition }
  | { type: 'settled'; id: string }
  | { type: 'hero'; hero: Hero }
  | { type: 'deed'; deed: Deed; hero: Hero }
  | { type: 'engines'; engines: Engines }
  | { type: 'limit'; limit: Limit | null }
  | { type: 'allowance'; allowance: Allowance }
  | { type: 'awake'; awake: boolean }
  | { type: 'outfit'; outfit: Outfit; models: Model[] }
  | { type: 'reply'; id: number; data?: unknown; error?: string };
