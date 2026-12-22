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

export const LAKE = { center: polar(24.5, 162 * DEG), radius: 6 };

export function angleDelta(from: number, to: number): number {
  return ((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
}
