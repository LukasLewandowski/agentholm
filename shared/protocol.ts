// Kontrakt między serwerem a przeglądarką: typy, stałe i nazwy.

import { tr } from './lang.ts';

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

const PLACES: Record<LocationId, [pl: string, en: string]> = {
  library: ['Wieża Maga', 'Mage Tower'],
  forge: ['Kuźnia', 'Forge'],
  arena: ['Arena', 'Arena'],
  tavern: ['Tawerna', 'Tavern'],
  portal: ['Portal przywołań', 'Summoning portal'],
};
export const placeName = (id: LocationId): string => tr(...PLACES[id]);

const CREATURES: Record<Species, [pl: string, en: string]> = {
  mage: ['Mag', 'Mage'],
  smith: ['Kowal', 'Smith'],
  knight: ['Rycerz', 'Knight'],
  minotaur: ['Minotaur', 'Minotaur'],
  lich: ['Licz', 'Lich'],
  archangel: ['Archanioł', 'Archangel'],
  demon: ['Demon', 'Demon'],
  eye: ['Oko Otchłani', 'Eye of the Abyss'],
  golem: ['Golem', 'Golem'],
  dragon: ['Wiwerna', 'Wyvern'],
  imp: ['Gargulec', 'Gargoyle'],
  treant: ['Ent', 'Treant'],
  skeleton: ['Kościej', 'Skeleton'],
  hound: ['Cerber', 'Cerberus'],
  wraith: ['Upiór', 'Wraith'],
};
export const SPECIES = Object.keys(CREATURES) as Species[];
export const speciesName = (species: Species): string => tr(...CREATURES[species]);

/** Osiem chorągwi, po jednej na sesję. */
export const BANNERS = [
  '#96281f', '#2f5592', '#b98a2c', '#41703a', '#63407e', '#b05a22', '#2c7476', '#a9a49a',
] as const;
