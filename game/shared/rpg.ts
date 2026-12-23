// Zasady rozwoju: wspólne dla serwera, który liczy, i przeglądarki, która pokazuje.
import type { LocationId } from '../../shared/protocol.ts';

/** Punkty są tylko za ukończoną pracę. Prompty, tokeny i walki na arenie nic nie dają. */
export type DeedKind = 'tests' | 'mended' | 'commit' | 'pr' | 'objective' | 'quest';
export const DEEDS: Record<DeedKind, { xp: number; label: string }> = {
  objective: { xp: 10, label: 'Cel osiągnięty' },
  tests: { xp: 25, label: 'Testy przechodzą' },
  mended: { xp: 45, label: 'Testy znów zielone' },
  commit: { xp: 40, label: 'Commit' },
  pr: { xp: 120, label: 'Pull request' },
  quest: { xp: 60, label: 'Wyprawa ukończona' },
};

export interface Hero {
  xp: number;
  tally: Record<DeedKind, number>;
  talents: Partial<Record<TalentId, number>>;
  /** Zdobyte relikty i te, które nosisz. */
  relics: string[];
  worn: Partial<Record<Slot, string>>;
  /** Najwyższa fala, którą przetrwałeś na arenie. */
  wave: number;
  chronicle: { kind: DeedKind; text: string; project: string; xp: number; at: number }[];
}

export const newHero = (): Hero => ({
  xp: 0, tally: { tests: 0, mended: 0, commit: 0, pr: 0, objective: 0, quest: 0 }, talents: {}, relics: [], worn: {}, wave: 0, chronicle: [],
});

/** Ile trzeba, żeby przejść z tego poziomu na następny. */
export const xpForLevel = (level: number): number => Math.round((120 * level ** 1.35) / 10) * 10;

export function levelOf(xp: number): { level: number; into: number; needed: number } {
  let level = 1;
  let into = xp;
  while (into >= xpForLevel(level)) into -= xpForLevel(level++);
  return { level, into, needed: xpForLevel(level) };
}

const RANKS: [from: number, name: string][] = [
  [1, 'Przybysz'], [3, 'Giermek'], [5, 'Rycerz'], [8, 'Strażnik Obozu'], [12, 'Chorąży'], [16, 'Kasztelan'], [21, 'Hetman'], [28, 'Pogromca Błędów'], [36, 'Legenda Agentholm'],
];
export const rankOf = (level: number): string => RANKS.findLast(([from]) => level >= from)![1];

/** Talenty działają na arenie. Na pracę agentów nie mają żadnego wpływu. */
export type TalentId = 'blade' | 'guard' | 'stride' | 'whirl' | 'flame' | 'thunder';
export const TALENTS: Record<TalentId, { name: string; text: string; max: number; from: number }> = {
  blade: { name: 'Ostrze', text: 'Ciosy mocniejsze o 15% za stopień.', max: 5, from: 1 },
  guard: { name: 'Pancerz', text: 'Więcej zdrowia: 20 za stopień.', max: 5, from: 1 },
  stride: { name: 'Krok cienia', text: 'Unik wraca szybciej i niesie dalej.', max: 3, from: 2 },
  whirl: { name: 'Wir ostrzy', text: 'Klawisz F: cios dookoła. Kolejne stopnie skracają oczekiwanie.', max: 3, from: 3 },
  flame: { name: 'Płomień ogniska', text: 'Trafieni wrogowie płoną.', max: 3, from: 5 },
  thunder: { name: 'Gniew burzy', text: 'Co kilka trafień we wroga uderza piorun i razi sąsiadów.', max: 3, from: 8 },
};
export const talentPoints = (hero: Hero): number =>
  levelOf(hero.xp).level - 1 - Object.values(hero.talents).reduce((sum, rank) => sum + rank, 0);

export function canLearn(hero: Hero, id: TalentId): boolean {
  const { max, from } = TALENTS[id];
  return talentPoints(hero) > 0 && (hero.talents[id] ?? 0) < max && levelOf(hero.xp).level >= from;
}

export type Slot = 'cloak' | 'blade' | 'aura';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export const SLOT_LABEL: Record<Slot, string> = { cloak: 'Płaszcz', blade: 'Ostrze', aura: 'Aura' };
export const RARITY_LABEL: Record<Rarity, string> = { common: 'zwykły', rare: 'rzadki', epic: 'epicki', legendary: 'legendarny' };
export interface Relic { slot: Slot; rarity: Rarity; name: string; text: string; color: string }

/** Nagrody za ukończone wyprawy. Zmieniają tylko wygląd rycerza. */
export const RELICS: Record<string, Relic> = {
  'cloak-moss': { slot: 'cloak', rarity: 'common', name: 'Płaszcz leśnika', text: 'Pachnie igliwiem i dobrze napisanym README.', color: '#3f6a35' },
  'cloak-ash': { slot: 'cloak', rarity: 'common', name: 'Popielny płaszcz', text: 'Po tylu wdrożeniach w piątek każdy byłby siwy.', color: '#7d7a78' },
  'blade-ember': { slot: 'blade', rarity: 'common', name: 'Żarząca klinga', text: 'Hartowana w ognisku obozu.', color: '#ff7a2a' },
  'aura-fireflies': { slot: 'aura', rarity: 'common', name: 'Świetliki', text: 'Lgną do tych, którzy kończą, co zaczęli.', color: '#c8f06a' },
  'cloak-wine': { slot: 'cloak', rarity: 'rare', name: 'Karmazyn przeglądów', text: 'Noszą go ci, którzy przeżyli code review.', color: '#8c1f2c' },
  'blade-frost': { slot: 'blade', rarity: 'rare', name: 'Mroźne ostrze', text: 'Zatrzymuje nieskończone pętle.', color: '#6fd0ff' },
  'blade-venom': { slot: 'blade', rarity: 'rare', name: 'Jad cerbera', text: 'Na błędy, które wracają.', color: '#7dff5a' },
  'aura-snow': { slot: 'aura', rarity: 'rare', name: 'Pierwszy śnieg', text: 'Cichy jak zielony potok CI.', color: '#dfeeff' },
  'cloak-royal': { slot: 'cloak', rarity: 'epic', name: 'Purpura kasztelana', text: 'Tkana przez trzy sprinty.', color: '#5b2a86' },
  'blade-storm': { slot: 'blade', rarity: 'epic', name: 'Klinga burzy', text: 'Wyjęta z pioruna, zanim zgasł.', color: '#a58bff' },
  'aura-embers': { slot: 'aura', rarity: 'epic', name: 'Iskry kuźni', text: 'Kowal mówi, że same za Tobą chodzą.', color: '#ff9238' },
  'cloak-gold': { slot: 'cloak', rarity: 'legendary', name: 'Płaszcz świtu', text: 'Widać go z drugiego końca doliny.', color: '#d9a02e' },
  'blade-dawn': { slot: 'blade', rarity: 'legendary', name: 'Zorza', text: 'Świeci, gdy cały zestaw testów przechodzi.', color: '#ffe08a' },
  'aura-souls': { slot: 'aura', rarity: 'legendary', name: 'Dusze zamkniętych zgłoszeń', text: 'Dziękują, że ktoś w końcu się nimi zajął.', color: '#6affd8' },
};

const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
/** Im więcej dowodów ukończonej pracy w wyprawie, tym rzadszy relikt. */
export const rarityFor = (xp: number): Rarity => (xp >= 500 ? 'legendary' : xp >= 250 ? 'epic' : xp >= 100 ? 'rare' : 'common');

/** Relikt, którego jeszcze nie masz. Gdy w tej klasie masz wszystko, schodzi o klasę niżej. */
export function pickRelic(owned: string[], rarity: Rarity, roll: number): string | null {
  for (let i = RARITIES.indexOf(rarity); i >= 0; i--) {
    const free = Object.keys(RELICS).filter((id) => RELICS[id]!.rarity === RARITIES[i] && !owned.includes(id));
    if (free.length) return free[Math.floor(roll * free.length) % free.length]!;
  }
  return null;
}

/** Obóz rośnie od tego, co w nim zrobiono. Każde miejsce ma trzy stopnie, od gołych murów do pełnego blasku. */
export const WORKS: Record<LocationId, { from: DeedKind[]; steps: [number, number, number]; unit: [string, string, string]; gains: [string, string, string] }> = {
  forge: { from: ['commit'], steps: [1, 12, 50], unit: ['commit', 'commity', 'commitów'], gains: ['zbroja i tarcze', 'skrzyżowane młoty nad piecem', 'złote kowadła'] },
  arena: { from: ['tests', 'mended'], steps: [1, 12, 50], unit: ['zielony przebieg testów', 'zielone przebiegi testów', 'zielonych przebiegów testów'], gains: ['tarcze na palisadzie', 'czaszka smoka nad bramą', 'złoty posąg mistrza'] },
  library: { from: ['objective'], steps: [3, 36, 150], unit: ['cel', 'cele', 'celów'], gains: ['unoszące się świece', 'latające księgi', 'złote astrolabium'] },
  tavern: { from: ['quest'], steps: [1, 6, 25], unit: ['wyprawa', 'wyprawy', 'wypraw'], gains: ['chorągwie i proporce', 'trofeum i girlanda lampionów', 'złoty smok na dachu'] },
  portal: { from: ['pr'], steps: [1, 4, 17], unit: ['pull request', 'pull requesty', 'pull requestów'], gains: ['kamienie runiczne', 'korona z kryształów', 'krąg przejścia i zielone ognie'] },
};
export const doneAt = ({ tally }: Hero, id: LocationId): number => WORKS[id].from.reduce((sum, kind) => sum + tally[kind], 0);

export function growthOf(hero: Hero): Record<LocationId, number> {
  const stage = (id: LocationId) => WORKS[id].steps.filter((from) => doneAt(hero, id) >= from).length;
  return { forge: stage('forge'), arena: stage('arena'), portal: stage('portal'), library: stage('library'), tavern: stage('tavern') };
}
