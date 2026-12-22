// Kontrakt między serwerem a przeglądarką. Tylko typy i stałe, bez logiki.

export type LocationId = 'library' | 'forge' | 'arena' | 'tavern' | 'portal';

/** Bohaterowie to sesje, stwory to subagenci. */
export type HeroSpecies = 'mage' | 'smith' | 'knight' | 'minotaur' | 'lich' | 'archangel' | 'demon';
export type UnitSpecies = 'eye' | 'golem' | 'dragon' | 'imp' | 'treant' | 'skeleton' | 'hound' | 'wraith';
export type Species = HeroSpecies | UnitSpecies;

/** working: narzędzie działa; thinking: między narzędziami; waiting: potrzebuje człowieka. */
export type AgentStatus = 'idle' | 'working' | 'thinking' | 'waiting';

export interface AgentState {
  id: string;
  sessionId: string;
  kind: 'hero' | 'unit';
  name: string;
  species: Species;
  /** Indeks w palecie BANNERS. Subagenci dziedziczą kolor sesji. */
  color: number;
  status: AgentStatus;
  location: LocationId;
  /** Ostatnie narzędzie. Zostaje po zakończeniu pracy, żeby HUD mógł je pokazać. */
  tool: string | null;
  detail: string | null;
  /** Wykrzyknik nad głową. Trwa, dopóki prośba nie zostanie rozstrzygnięta. */
  attention: boolean;
  message: string | null;
  lastEventAt: number;
}

export interface LogEntry {
  id: number;
  at: number;
  name: string;
  color: number;
  text: string;
  urgent: boolean;
}

export type ServerMessage =
  | { type: 'snapshot'; agents: AgentState[]; log: LogEntry[] }
  | { type: 'agent'; agent: AgentState }
  | { type: 'remove'; id: string }
  | { type: 'log'; entry: LogEntry };

export const LOCATION_LABEL: Record<LocationId, string> = {
  library: 'Wieża Maga',
  forge: 'Kuźnia',
  arena: 'Arena',
  tavern: 'Tawerna',
  portal: 'Portal przywołań',
};

export const SPECIES_LABEL: Record<Species, string> = {
  mage: 'Mag',
  smith: 'Kowal',
  knight: 'Rycerz',
  minotaur: 'Minotaur',
  lich: 'Licz',
  archangel: 'Archanioł',
  demon: 'Demon',
  eye: 'Oko Otchłani',
  golem: 'Golem',
  dragon: 'Wiwerna',
  imp: 'Gargulec',
  treant: 'Ent',
  skeleton: 'Kościej',
  hound: 'Cerber',
  wraith: 'Upiór',
};

/** Osiem chorągwi, po jednej na sesję. */
export const BANNERS = [
  '#96281f', '#2f5592', '#b98a2c', '#41703a', '#63407e', '#b05a22', '#2c7476', '#a9a49a',
] as const;
