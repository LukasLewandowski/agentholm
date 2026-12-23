import * as THREE from 'three';
import type { LocationId } from '../../../shared/protocol.ts';
import { type Kit, type Vec3, box, cyl, gem, plate } from '../kit.ts';
import { PLACE_ANGLE, PLACE_RADIUS, polar } from '../layout.ts';
import type { Particles } from '../particles.ts';

export interface Slot {
  position: THREE.Vector3;
  /** Punkt, na który patrzy postać stojąca na tym miejscu. */
  look: THREE.Vector3;
}

export interface Fx {
  /** Iskry i magia (mieszanie addytywne). */
  glow: Particles;
  /** Dym i kurz. */
  smoke: Particles;
}

export interface Place {
  group: THREE.Group;
  /** Główne światło miejsca; rozświetla też mgłę wokół. */
  light: THREE.PointLight;
  slots: Slot[];
  /** `busy`: ilu agentów teraz tu pracuje. */
  update(dt: number, t: number, busy: number): void;
  /** Postać na miejscu `slot` właśnie uderzyła (młot, miecz, zaklęcie). */
  strike(slot: number): void;
}

/** Grupa ustawiona na swoim miejscu, lokalne +Z patrzy na ognisko. */
export function site(id: LocationId): THREE.Group {
  const group = new THREE.Group();
  group.position.copy(polar(PLACE_RADIUS, PLACE_ANGLE[id]));
  group.rotation.y = Math.atan2(-group.position.x, -group.position.z);
  group.updateMatrixWorld();
  return group;
}

/** Zamienia lokalne współrzędne [x, z, patrzX, patrzZ] na miejsca w świecie. */
export function slotsAt(group: THREE.Group, spots: [number, number, number, number][]): Slot[] {
  return spots.map(([x, z, lx, lz]) => ({
    position: group.localToWorld(new THREE.Vector3(x, 0, z)),
    look: group.localToWorld(new THREE.Vector3(lx, 0, lz)),
  }));
}

export function wall(kit: Kit, o: {
  from: [number, number]; to: [number, number]; y?: number; height: number; course: number; stone: number; color: string; depth?: number;
}): void {
  const dx = o.to[0] - o.from[0];
  const dz = o.to[1] - o.from[1];
  const length = Math.hypot(dx, dz);
  const angle = Math.atan2(-dz, dx);
  const depth = o.depth ?? 0.35;
  const y = o.y ?? 0;
  kit.add(box(length, o.height, depth * 0.6), '#2b2530', {
    at: [(o.from[0] + o.to[0]) / 2, y + o.height / 2, (o.from[1] + o.to[1]) / 2], rot: [0, angle, 0], shade: 0, tex: 'stone',
  });
  const rows = Math.round(o.height / o.course);
  const count = Math.max(1, Math.round(length / o.stone));
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5 + (row % 2 ? 0.22 : -0.22)) / count;
      const push = (kit.random() - 0.5) * 0.08;
      kit.add(box((length / count) * 0.95, o.course * 0.94, depth + push), o.color, {
        at: [o.from[0] + dx * u, y + (row + 0.5) * o.course, o.from[1] + dz * u], rot: [(kit.random() - 0.5) * 0.03, angle + (kit.random() - 0.5) * 0.03, (kit.random() - 0.5) * 0.025],
        shade: 0.28, jitter: 0.13, tex: 'stone',
      });
    }
  }
}

/** Świecące okno z szybek w ołowiu, każda o trochę innym blasku. `turn` to obrót wokół osi Y. */
export function litWindow(kit: Kit, at: Vec3, turn: number, w: number, h: number, color = '#d9812c'): void {
  const n: Vec3 = [Math.sin(turn), 0, Math.cos(turn)];
  const out = (d: number): Vec3 => [at[0] + n[0] * d, at[1], at[2] + n[2] * d];
  kit.add(box(w + 0.2, h + 0.2, 0.14), '#1d1815', { at, rot: [0, turn, 0], shade: 0.2 });
  const [cols, rows] = [Math.max(2, Math.round(w / 0.17)), Math.max(3, Math.round(h / 0.21))];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = ((i + 0.5) / cols - 0.5) * w;
      const front = out(0.07);
      // Środek okna jaśniejszy, jakby świeca stała za szybą.
      const near = 1 - Math.hypot(x / w, (j + 0.5) / rows - 0.42) * 0.9;
      kit.add(box((w / cols) * 0.86, (h / rows) * 0.88, 0.03), color, {
        at: [front[0] + Math.cos(turn) * x, at[1] - h / 2 + ((j + 0.5) / rows) * h, front[2] - Math.sin(turn) * x], rot: [0, turn, 0],
        finish: 'glow', power: (0.7 + kit.random() * 0.7) * (0.55 + near * 1.15),
      });
    }
  }
  kit.add(box(0.05, h, 0.06), '#1d1815', { at: out(0.1), rot: [0, turn, 0] });
  kit.add(box(w, 0.05, 0.06), '#1d1815', { at: out(0.1), rot: [0, turn, 0] });
  kit.add(box(w + 0.34, 0.1, 0.26), '#2f2822', { at: [out(0.06)[0], at[1] - h / 2 - 0.12, out(0.06)[2]], rot: [0, turn, 0] });
}

export function barrel(kit: Kit, at: Vec3, s = 1): void {
  const [x, y, z] = at;
  kit.add(cyl(0.3, 0.36, 0.42, 12), '#3d2d21', { at: [x, y + 0.62 * s, z], scale: s });
  kit.add(cyl(0.36, 0.3, 0.42, 12), '#35271d', { at: [x, y + 0.21 * s, z], scale: s });
  for (const h of [0.12, 0.42, 0.72]) {
    kit.add(cyl(h === 0.42 ? 0.375 : 0.335, h === 0.42 ? 0.375 : 0.335, 0.06, 12), '#3e3d40', { at: [x, y + h * s, z], scale: s, finish: 'metal' });
  }
}

/** Maszt z postrzępionym proporcem. */
export function banner(kit: Kit, at: Vec3, height: number, color: string, turn = 0): void {
  const [x, y, z] = at;
  kit.add(cyl(0.06, 0.09, height, 7), '#2e241d', { at: [x, y + height / 2, z] });
  kit.add(gem(0.15), '#77746d', { at: [x, y + height + 0.2, z], scale: [0.7, 2.4, 0.4], finish: 'metal' });
  kit.add(plate([[0, 0], [1.05, 0], [1.02, -1.3], [0.9, -1.75], [0.78, -1.42], [0.62, -2.05], [0.47, -1.5], [0.3, -1.85], [0.18, -1.4], [0.04, -1.62]], 0.04), color, { finish: 'smooth',
    at: [x + Math.cos(turn) * 0.08, y + height - 0.2, z - Math.sin(turn) * 0.08], rot: [0, turn, 0], shade: 0.45,
  });
  kit.add(box(1.18, 0.07, 0.09), '#5d564a', {
    at: [x + Math.cos(turn) * 0.62, y + height - 0.18, z - Math.sin(turn) * 0.62], rot: [0, turn, 0], finish: 'metal',
  });
}

export const rand = (min: number, max: number) => min + Math.random() * (max - min);
export const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
