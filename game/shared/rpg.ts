// Zasady rozwoju: wspólne dla serwera, który liczy, i przeglądarki, która pokazuje.
import { tr } from '../../shared/lang.ts';
import type { LocationId } from '../../shared/protocol.ts';

/** Punkty są tylko za ukończoną pracę. Prompty, tokeny i walki na arenie nic nie dają. */
export type DeedKind = 'tests' | 'mended' | 'commit' | 'pr' | 'objective' | 'quest';
export const DEEDS: Record<DeedKind, { xp: number; label: string }> = {
  objective: { xp: 10, label: tr('Cel osiągnięty', 'Goal reached') },
  tests: { xp: 25, label: tr('Testy przechodzą', 'Tests pass') },
  mended: { xp: 45, label: tr('Testy znów zielone', 'Tests green again') },
  commit: { xp: 40, label: 'Commit' },
  pr: { xp: 120, label: 'Pull request' },
  quest: { xp: 60, label: tr('Wyprawa ukończona', 'Quest finished') },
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
  [1, tr('Przybysz', 'Newcomer')], [3, tr('Giermek', 'Squire')], [5, tr('Rycerz', 'Knight')], [8, tr('Strażnik Obozu', 'Encampment Guard')], [12, tr('Chorąży', 'Standard-Bearer')], [16, tr('Kasztelan', 'Castellan')], [21, tr('Hetman', 'Warlord')], [28, tr('Pogromca Błędów', 'Bug Slayer')], [36, tr('Legenda Agentholm', 'Legend of Agentholm')],
];
export const rankOf = (level: number): string => RANKS.findLast(([from]) => level >= from)![1];

/** Talenty działają na arenie. Na pracę agentów nie mają żadnego wpływu. */
export type TalentId = 'blade' | 'guard' | 'stride' | 'whirl' | 'flame' | 'thunder';
export const TALENTS: Record<TalentId, { name: string; text: string; max: number; from: number }> = {
  blade: { name: tr('Ostrze', 'Blade'), text: tr('Ciosy mocniejsze o 15% za stopień.', 'Blows are 15% stronger per rank.'), max: 5, from: 1 },
  guard: { name: tr('Pancerz', 'Armour'), text: tr('Więcej zdrowia: 20 za stopień.', 'More health: 20 per rank.'), max: 5, from: 1 },
  stride: { name: tr('Krok cienia', 'Shadow Step'), text: tr('Unik wraca szybciej i niesie dalej.', 'Dodge recovers faster and carries you further.'), max: 3, from: 2 },
  whirl: { name: tr('Wir ostrzy', 'Whirlwind'), text: tr('Klawisz F: cios dookoła. Kolejne stopnie skracają oczekiwanie.', 'F key: strike all around. Each further rank shortens the wait.'), max: 3, from: 3 },
  flame: { name: tr('Płomień ogniska', 'Campfire Flame'), text: tr('Trafieni wrogowie płoną.', 'Enemies you hit burn.'), max: 3, from: 5 },
  thunder: { name: tr('Gniew burzy', 'Wrath of the Storm'), text: tr('Co kilka trafień we wroga uderza piorun i razi sąsiadów.', 'Every few hits lightning strikes the enemy and those next to it.'), max: 3, from: 8 },
};
export const talentPoints = (hero: Hero): number =>
  levelOf(hero.xp).level - 1 - Object.values(hero.talents).reduce((sum, rank) => sum + rank, 0);

export function canLearn(hero: Hero, id: TalentId): boolean {
  const { max, from } = TALENTS[id];
  return talentPoints(hero) > 0 && (hero.talents[id] ?? 0) < max && levelOf(hero.xp).level >= from;
}

export type Slot = 'cloak' | 'blade' | 'aura';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export const SLOT_LABEL: Record<Slot, string> = { cloak: tr('Płaszcz', 'Cloak'), blade: tr('Ostrze', 'Blade'), aura: 'Aura' };
export const RARITY_LABEL: Record<Rarity, string> = { common: tr('zwykły', 'common'), rare: tr('rzadki', 'rare'), epic: tr('epicki', 'epic'), legendary: tr('legendarny', 'legendary') };
export interface Relic { slot: Slot; rarity: Rarity; name: string; text: string; color: string }

/** Nagrody za ukończone wyprawy. Zmieniają tylko wygląd rycerza. */
export const RELICS: Record<string, Relic> = {
  'cloak-moss': { slot: 'cloak', rarity: 'common', name: tr('Płaszcz leśnika', 'Forester’s Cloak'), text: tr('Pachnie igliwiem i dobrze napisanym README.', 'Smells of pine needles and a well-written README.'), color: '#3f6a35' },
  'cloak-ash': { slot: 'cloak', rarity: 'common', name: tr('Popielny płaszcz', 'Ashen Cloak'), text: tr('Po tylu wdrożeniach w piątek każdy byłby siwy.', 'After that many Friday deploys anyone would go grey.'), color: '#7d7a78' },
  'blade-ember': { slot: 'blade', rarity: 'common', name: tr('Żarząca klinga', 'Glowing Blade'), text: tr('Hartowana w ognisku obozu.', 'Tempered in the campfire.'), color: '#ff7a2a' },
  'aura-fireflies': { slot: 'aura', rarity: 'common', name: tr('Świetliki', 'Fireflies'), text: tr('Lgną do tych, którzy kończą, co zaczęli.', 'They flock to those who finish what they start.'), color: '#c8f06a' },
  'cloak-wine': { slot: 'cloak', rarity: 'rare', name: tr('Karmazyn przeglądów', 'Reviewer’s Crimson'), text: tr('Noszą go ci, którzy przeżyli code review.', 'Worn by those who survived a code review.'), color: '#8c1f2c' },
  'blade-frost': { slot: 'blade', rarity: 'rare', name: tr('Mroźne ostrze', 'Frost Blade'), text: tr('Zatrzymuje nieskończone pętle.', 'Stops infinite loops.'), color: '#6fd0ff' },
  'blade-venom': { slot: 'blade', rarity: 'rare', name: tr('Jad cerbera', 'Venom of Cerberus'), text: tr('Na błędy, które wracają.', 'For bugs that keep coming back.'), color: '#7dff5a' },
  'aura-snow': { slot: 'aura', rarity: 'rare', name: tr('Pierwszy śnieg', 'First Snow'), text: tr('Cichy jak zielony potok CI.', 'Quiet as a green CI pipeline.'), color: '#dfeeff' },
  'cloak-royal': { slot: 'cloak', rarity: 'epic', name: tr('Purpura kasztelana', 'Castellan’s Purple'), text: tr('Tkana przez trzy sprinty.', 'Woven over three sprints.'), color: '#5b2a86' },
  'blade-storm': { slot: 'blade', rarity: 'epic', name: tr('Klinga burzy', 'Stormblade'), text: tr('Wyjęta z pioruna, zanim zgasł.', 'Pulled out of a lightning bolt before it faded.'), color: '#a58bff' },
  'aura-embers': { slot: 'aura', rarity: 'epic', name: tr('Iskry kuźni', 'Forge Sparks'), text: tr('Kowal mówi, że same za Tobą chodzą.', 'The Smith says they follow you on their own.'), color: '#ff9238' },
  'cloak-gold': { slot: 'cloak', rarity: 'legendary', name: tr('Płaszcz świtu', 'Cloak of Dawn'), text: tr('Widać go z drugiego końca doliny.', 'You can see it from the far end of the valley.'), color: '#d9a02e' },
  'blade-dawn': { slot: 'blade', rarity: 'legendary', name: tr('Zorza', 'Aurora'), text: tr('Świeci, gdy cały zestaw testów przechodzi.', 'Shines when the whole test suite passes.'), color: '#ffe08a' },
  'aura-souls': { slot: 'aura', rarity: 'legendary', name: tr('Dusze zamkniętych zgłoszeń', 'Souls of Closed Issues'), text: tr('Dziękują, że ktoś w końcu się nimi zajął.', 'They are grateful that someone finally took care of them.'), color: '#6affd8' },
};

const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
/** Im więcej dowodów ukończonej pracy w wyprawie, tym rzadszy relikt. */
export const rarityFor = (xp: number): Rarity => (xp >= 500 ? 'legendary' : xp >= 250 ? 'epic' : xp >= 100 ? 'rare' : 'common');

const missing = (owned: string[], rarity: Rarity): string[] => Object.keys(RELICS).filter((id) => RELICS[id]!.rarity === rarity && !owned.includes(id));

/** Klasa reliktu, który naprawdę dostaniesz: gdy w należnej masz już wszystko, liczy się niższa. null: nie ma już czego dać. */
export const rarityLeft = (owned: string[], rarity: Rarity): Rarity | null =>
  RARITIES.slice(0, RARITIES.indexOf(rarity) + 1).findLast((r) => missing(owned, r).length) ?? null;

/** Relikt, którego jeszcze nie masz. */
export function pickRelic(owned: string[], rarity: Rarity, roll: number): string | null {
  const left = rarityLeft(owned, rarity);
  if (!left) return null;
  const free = missing(owned, left);
  return free[Math.floor(roll * free.length) % free.length]!;
}

/** Odmiana rzeczownika przy liczbie: 1 zwój, 2 zwoje, 5 zwojów; 1 scroll, 2 scrolls. */
export type Forms = [pl: [one: string, few: string, many: string], en: [one: string, many: string]];

/** Obóz rośnie od tego, co w nim zrobiono. Każde miejsce ma trzy stopnie, od gołych murów do pełnego blasku. */
export const WORKS: Record<LocationId, { from: DeedKind[]; steps: [number, number, number]; unit: Forms; gains: string[] }> = {
  forge: { from: ['commit'], steps: [1, 12, 50], unit: [['commit', 'commity', 'commitów'], ['commit', 'commits']], gains: tr(['zbroja i tarcze', 'skrzyżowane młoty nad piecem', 'złote kowadła'], ['armour and shields', 'crossed hammers above the furnace', 'golden anvils']) },
  arena: { from: ['tests', 'mended'], steps: [1, 12, 50], unit: [['zielony przebieg testów', 'zielone przebiegi testów', 'zielonych przebiegów testów'], ['green test run', 'green test runs']], gains: tr(['tarcze na palisadzie', 'czaszka smoka nad bramą', 'złoty posąg mistrza'], ['shields on the palisade', 'a dragon skull above the gate', 'a golden statue of the champion']) },
  library: { from: ['objective'], steps: [3, 36, 150], unit: [['cel', 'cele', 'celów'], ['goal', 'goals']], gains: tr(['unoszące się świece', 'latające księgi', 'złote astrolabium'], ['floating candles', 'flying books', 'a golden astrolabe']) },
  tavern: { from: ['quest'], steps: [1, 6, 25], unit: [['wyprawa', 'wyprawy', 'wypraw'], ['quest', 'quests']], gains: tr(['chorągwie i proporce', 'trofeum i girlanda lampionów', 'złoty smok na dachu'], ['banners and pennants', 'a trophy and a garland of lanterns', 'a golden dragon on the roof']) },
  portal: { from: ['pr'], steps: [1, 4, 17], unit: [['pull request', 'pull requesty', 'pull requestów'], ['pull request', 'pull requests']], gains: tr(['kamienie runiczne', 'korona z kryształów', 'krąg przejścia i zielone ognie'], ['rune stones', 'a crown of crystals', 'a passage circle and green fires']) },
};
export const doneAt = ({ tally }: Hero, id: LocationId): number => WORKS[id].from.reduce((sum, kind) => sum + tally[kind], 0);

export function growthOf(hero: Hero): Record<LocationId, number> {
  const stage = (id: LocationId) => WORKS[id].steps.filter((from) => doneAt(hero, id) >= from).length;
  return { forge: stage('forge'), arena: stage('arena'), portal: stage('portal'), library: stage('library'), tavern: stage('tavern') };
}
