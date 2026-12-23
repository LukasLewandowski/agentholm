import type { HeroSpecies, UnitSpecies } from './protocol.ts';

export const HEROES: HeroSpecies[] = ['mage', 'smith', 'knight', 'minotaur', 'lich', 'archangel', 'demon'];

/** Stwory wbudowanych subagentów stoją na końcu, żeby własny nie wyglądał jak Explore. */
export const UNITS: UnitSpecies[] = ['dragon', 'hound', 'wraith', 'imp', 'skeleton', 'eye', 'treant', 'golem'];

/** Znane typy subagentów dostają stałego stwora, reszta najrzadziej używanego. */
export const UNIT_FOR_TYPE: Record<string, UnitSpecies> = { Explore: 'eye', Plan: 'treant', 'general-purpose': 'golem' };

/** Wśród najrzadziej użytych wybiera pierwszy, a z ziarnem: los zależny od niego. */
export function leastUsed<T>(options: readonly T[], used: readonly unknown[], seed = ''): T {
  const count = (o: T) => used.filter((u) => u === o).length;
  const fewest = Math.min(...options.map(count));
  const free = options.filter((o) => count(o) === fewest);
  let hash = 0;
  for (const char of seed) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return free[hash % free.length]!;
}
