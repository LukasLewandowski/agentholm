import { BANNERS, type Species } from '../../../shared/protocol.ts';
import { HERO_BUILDERS } from './heroes.ts';
import type { CreatureView } from './rig.ts';
import { UNIT_BUILDERS } from './units.ts';

const BUILDERS = { ...HERO_BUILDERS, ...UNIT_BUILDERS };

export function buildCreature(species: Species, color: number | string): CreatureView {
  return BUILDERS[species](typeof color === 'string' ? color : BANNERS[color % BANNERS.length]!).finish();
}
