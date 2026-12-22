import * as THREE from 'three';
import type { LocationId } from '../../shared/protocol.ts';

/** Plan wioski we współrzędnych biegunowych. Kąt 0 to +X, 90 to +Z (w stronę kamery). */
export const PLACE_RADIUS = 15;
/** Droga dookoła ogniska, którą chodzą wszyscy. */
export const ROAD_RADIUS = 6.6;
/** W tym promieniu teren jest płaski. */
export const FLAT_RADIUS = 22;

const DEG = Math.PI / 180;
export const PLACE_ANGLE: Record<LocationId, number> = {
  tavern: -90 * DEG,
  library: -162 * DEG,
  forge: -18 * DEG,
  arena: 126 * DEG,
  portal: 54 * DEG,
};

export const polar = (radius: number, angle: number) =>
  new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);

/** Bryły, przez które się nie przechodzi: ognisko i domy. Drogi do miejsc pracy zostają wolne. */
const OBSTACLES: { center: THREE.Vector3; radius: number }[] = [
  { center: new THREE.Vector3(), radius: 1.5 },
  ...([['library', 1.1, 2.6], ['forge', 1.4, 3], ['tavern', 2.6, 4], ['portal', 1.7, 2], ['arena', 3.4, 1.6]] as const)
    .map(([id, back, radius]) => ({ center: polar(PLACE_RADIUS + back, PLACE_ANGLE[id]), radius })),
];
/** Dalej zaczyna się las. */
const WALK_RADIUS = 18;

/** Wypycha idącego z murów i pilnuje, żeby nie wyszedł z osady. Ślizga się po ścianie, zamiast stawać. */
export function keepClear(position: THREE.Vector3, girth = 0.6): void {
  const r = Math.hypot(position.x, position.z);
  if (r > WALK_RADIUS) position.multiplyScalar(WALK_RADIUS / r);
  for (const { center, radius } of OBSTACLES) {
    const dx = position.x - center.x;
    const dz = position.z - center.z;
    const distance = Math.hypot(dx, dz);
    const min = radius + girth;
    if (distance >= min) continue;
    const scale = distance > 0.001 ? min / distance : 0;
    position.x = scale ? center.x + dx * scale : center.x + min;
    position.z = center.z + dz * scale;
    if (Math.hypot(position.x, position.z) <= WALK_RADIUS) continue;
    // Mur wystaje za granicę. Cofnięcie do niej wepchnęłoby w ścianę, więc stajemy tam, gdzie się stykają.
    const far = center.length();
    const angle = Math.atan2(center.z, center.x);
    const spread = Math.acos((far ** 2 + WALK_RADIUS ** 2 - min ** 2) / (2 * far * WALK_RADIUS));
    const side = angleDelta(angle, Math.atan2(position.z, position.x)) < 0 ? -1 : 1;
    position.copy(polar(WALK_RADIUS, angle + side * spread));
  }
}

export const LAKE = { center: polar(24.5, 162 * DEG), radius: 6 };

export function angleDelta(from: number, to: number): number {
  return ((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
}
