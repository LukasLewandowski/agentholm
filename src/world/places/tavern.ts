import * as THREE from 'three';
import { createFire } from '../fire.ts';
import { Kit, box, cone, cyl, gable, horn, ring, rock } from '../kit.ts';
import { LAMP_POSTS, polar } from '../layout.ts';
import { HEARTH_LAYER, addLamp } from '../render/frame.ts';
import { type Fx, type Place, type Slot, barrel, litWindow, rand, site, vec, wall } from './place.ts';

const FIRE_SEATS = 9;
const FIRE_RADIUS = 3.35;
const IRON = '#46464b';

/** Karczma z ogniskiem na środku obozu: odpoczynek i czekanie na człowieka. */
export function createTavern(fx: Fx): Place {
  const root = new THREE.Group();
  const house = site('tavern');
  root.add(house);

  const kit = new Kit(81);
  const beam = '#1f1712';
  const plaster = '#6b5f4a';
  const stone = '#46423f';
  const [w, d] = [7, 4];
  const z = -2.6;
  for (const s of [-1, 1]) {
    wall(kit, { from: [-w / 2, z + (s * d) / 2], to: [w / 2, z + (s * d) / 2], height: 2.45, course: 0.35, stone: 0.58, color: stone });
    wall(kit, { from: [(s * w) / 2, z - d / 2], to: [(s * w) / 2, z + d / 2], height: 2.45, course: 0.35, stone: 0.56, color: stone });
  }

  // Piętro z muru pruskiego, wysunięte i lekko przekrzywione.
  const [w2, d2, y2, h2] = [w + 0.8, d + 0.8, 2.55, 2.1];
  const front = z + d2 / 2;
  kit.add(box(w2, h2, d2), plaster, { at: [0, y2 + h2 / 2, z], shade: 0.5, jitter: 0.02, tex: 'plaster' });
  for (const y of [y2, y2 + h2]) {
    kit.add(box(w2 + 0.3, 0.27, 0.28), beam, { at: [0, y, front], rot: [0, 0, 0.012] });
    for (const s of [-1, 1]) kit.add(box(0.28, 0.27, d2 + 0.25), beam, { at: [(s * w2) / 2, y, z] });
  }
  for (let i = 0; i <= 6; i++) {
    const x = -w2 / 2 + (i / 6) * w2;
    kit.add(box(0.2, h2, 0.2), beam, { at: [x, y2 + h2 / 2, front], rot: [0, 0, (kit.random() - 0.5) * 0.04] });
    if (i === 6) continue;
    const mid = x + w2 / 12;
    if (i === 1 || i === 4) litWindow(kit, [mid, y2 + 1.1, front + 0.04], 0, 0.62, 0.95);
    else for (const s of i % 2 ? [1] : [1, -1]) kit.add(box(0.13, 2.25, 0.13), beam, { at: [mid, y2 + h2 / 2, front], rot: [0, 0, s * 0.56] });
  }
  for (const s of [-1, 1]) {
    for (const k of [-0.5, 0, 0.5]) kit.add(box(0.2, h2, 0.2), beam, { at: [(s * w2) / 2, y2 + h2 / 2, z + k * d2] });
    litWindow(kit, [(s * w2) / 2 + s * 0.04, y2 + 1.1, z + d2 / 4], (s * Math.PI) / 2, 0.55, 0.95);
  }
  for (let i = 0; i < 8; i++) kit.add(box(0.2, 0.5, 0.5), beam, { at: [-w / 2 + 0.3 + i * (w - 0.6) / 7, y2 - 0.25, z + d / 2 + 0.3], rot: [0.6, 0, 0] });
  gable(kit, { at: [0, y2 + h2 + 0.05, z], width: w2 + 1.2, depth: d2 + 1.8, height: 4.3, rows: 17, cols: 24, color: '#2f2926' });
  // Skrzyżowane rogi na szczytach dachu.
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    kit.add(horn([[0, 0, 0], [0, 0.6, t * 0.35], [0, 1.25, t * 0.3]], 0.12), beam, { at: [(s * (w2 + 1.1)) / 2, y2 + h2 + 4.1, z] });
  }
  // Lukarna.
  kit.add(box(1.5, 1.5, 1.7), plaster, { at: [0, 6, z + 1.35], shade: 0.4, tex: 'plaster' });
  gable(kit, { at: [0, 6.75, z + 1.3], width: 2.1, depth: 1.9, height: 1.1, rows: 5, cols: 7, color: '#2f2926' });
  litWindow(kit, [0, 6.05, z + 2.24], 0, 0.5, 0.8);

  // Wrota, szyld z czaszką, okna parteru.
  const wallZ = z + d / 2;
  kit.add(box(1.8, 2.3, 0.24), beam, { at: [0, 1.15, wallZ + 0.16] });
  for (let i = -2; i <= 2; i++) kit.add(box(0.27, 2.05, 0.1), '#36261b', { at: [i * 0.285, 1.04, wallZ + 0.3], shade: 0.3, jitter: 0.14 });
  for (const y of [0.55, 1.55]) kit.add(box(1.4, 0.1, 0.05), IRON, { at: [0, y, wallZ + 0.37], finish: 'metal' });
  kit.add(ring(0.1, 0.025, 10), IRON, { at: [0.42, 1.05, wallZ + 0.4], finish: 'metal' });
  litWindow(kit, [-2.2, 1.35, wallZ + 0.2], 0, 0.75, 0.7);
  litWindow(kit, [2.2, 1.35, wallZ + 0.2], 0, 0.75, 0.7);
  kit.add(box(0.1, 0.1, 1.5), beam, { at: [1.35, 2.35, wallZ + 1.1] });
  for (const o of [0.8, 1.5]) for (let i = 0; i < 2; i++) kit.add(ring(0.05, 0.014, 7), IRON, { at: [1.35, 2.26 - i * 0.08, wallZ + o], finish: 'metal' });
  kit.add(box(0.08, 0.7, 0.95), '#36261b', { at: [1.35, 1.72, wallZ + 1.15], rot: [0.05, 0, 0], shade: 0.3 });

  // Komin, beczki, ława.
  kit.add(box(1, 9.3, 1), '#4a4340', { at: [-2.7, 4.65, z - 1.2], jitter: 0.1, tex: 'brick' });
  kit.add(box(1.25, 0.3, 1.25), '#2c2928', { at: [-2.7, 9.35, z - 1.2] });
  barrel(kit, [3.1, 0, wallZ + 0.8], 1.1);
  barrel(kit, [3.95, 0, wallZ + 0.6]);
  barrel(kit, [3.5, 0.95, wallZ + 0.7], 0.8);
  kit.add(box(1.9, 0.1, 0.85), '#36281d', { at: [-3.1, 0.82, wallZ + 1.5] });
  for (const s of [-1, 1]) {
    kit.add(box(0.14, 0.8, 0.65), beam, { at: [-3.1 + s * 0.7, 0.4, wallZ + 1.5] });
    kit.add(box(1.9, 0.08, 0.3), '#36281d', { at: [-3.1, 0.46, wallZ + 1.5 + s * 0.78] });
  }
  for (const [x, o] of [[-3.5, 1.6], [-2.7, 1.35]] as const) kit.add(cyl(0.09, 0.1, 0.22, 9), IRON, { at: [x, 0.98, wallZ + o], finish: 'metal' });
  house.add(kit.build());
  for (const s of [-1, 1]) addLamp(house.localToWorld(vec(s * 2.2, 1.5, wallZ + 0.8)), '#ff9a3e', 6, 7);
  addLamp(house.localToWorld(vec(0, 4.4, front + 1)), '#ff9a3e', 5, 8);

  // Ognisko: stos bierwion w kręgu osmalonych głazów.
  const fire = new Kit(82);
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2;
    fire.add(rock(0.24 + fire.random() * 0.14, 1), '#343235', { at: [Math.cos(a) * 1.4, 0.1, Math.sin(a) * 1.4], rot: [i, i, 0], shade: 0.6 });
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    fire.add(cyl(0.09, 0.13, 1.8, 7), i % 2 ? '#120d0b' : '#241912', { at: [Math.cos(a) * 0.42, 0.62, Math.sin(a) * 0.42], rot: [Math.sin(a) * -0.6, 0, Math.cos(a) * 0.6], jitter: 0.2 });
  }
  fire.add(cyl(0.75, 0.95, 0.1, 12), '#d8380a', { at: [0, 0.07, 0], finish: 'glow', power: 1.1 });
  // Kłody do siedzenia stoją między miejscami, żeby nie tarasować drogi.
  for (let i = 0; i < FIRE_SEATS; i++) {
    const a = seatAngle(i) + Math.PI / FIRE_SEATS;
    const p = polar(FIRE_RADIUS + 0.6, a);
    fire.add(cyl(0.3, 0.34, 0.45, 9), '#2f231a', { at: [p.x, 0.22, p.z], rot: [0.05, i, 0.04] });
    fire.add(cyl(0.26, 0.26, 0.03, 9), '#51402d', { at: [p.x, 0.46, p.z], shade: 0 });
  }
  const pit = fire.build();
  pit.traverse((o) => o.layers.enable(HEARTH_LAYER));
  root.add(pit);
  const light = new THREE.PointLight('#ff9347', 110, 22, 1.6);
  light.position.set(0, 1.9, 0);
  root.add(light, createFire(vec(0, 0.12, 0), 2.5, 3.1));

  // Latarnie na krzywych żelaznych słupach.
  const lamps = new Kit(83);
  const flicker: ((k: number) => void)[] = [];
  for (const p of LAMP_POSTS) {
    lamps.add(cyl(0.05, 0.09, 2.7, 6), '#262427', { at: [p.x, 1.35, p.z], rot: [0.03, 0, 0.04] });
    lamps.add(horn([[0, 2.65, 0], [0.24, 3, 0], [0.55, 2.86, 0]], 0.06), '#262427', { at: [p.x, 0, p.z] });
    lamps.add(cone(0.22, 0.24, 6), '#1d1b1e', { at: [p.x + 0.52, 2.68, p.z] });
    lamps.add(cyl(0.12, 0.09, 0.28, 6), '#ff9436', { at: [p.x + 0.52, 2.42, p.z], finish: 'glow', power: 1.7 });
    for (let k = 0; k < 4; k++) lamps.add(cyl(0.013, 0.013, 0.34, 4), '#1d1b1e', { at: [p.x + 0.52 + Math.cos(k * 1.57) * 0.14, 2.42, p.z + Math.sin(k * 1.57) * 0.14] });
    lamps.add(cyl(0.16, 0.12, 0.05, 6), '#1d1b1e', { at: [p.x + 0.52, 2.25, p.z] });
    flicker.push(addLamp(vec(p.x + 0.52, 2.35, p.z), '#ff9a42', 9, 9));
  }
  const posts = lamps.build();
  posts.traverse((o) => o.layers.enable(HEARTH_LAYER));
  root.add(posts);

  const chimney = house.localToWorld(vec(-2.7, 9.6, z - 1.2));
  let sparks = 0;
  let smoke = 0;
  const slots: Slot[] = Array.from({ length: FIRE_SEATS }, (_, i) => ({ position: polar(FIRE_RADIUS, seatAngle(i)), look: vec(0, 0, 0) }));

  return {
    group: root,
    light,
    slots,
    update(dt, t) {
      light.intensity = 105 * (0.86 + Math.sin(t * 9) * 0.07 + Math.sin(t * 15.7) * 0.07);
      flicker.forEach((set, i) => set(0.9 + Math.sin(t * (7 + i) + i * 2) * 0.06 + Math.sin(t * 13.1 + i * 5) * 0.05));
      sparks += dt * 22;
      while (sparks > 1) {
        sparks--;
        fx.glow.emit({
          position: vec(rand(-0.5, 0.5), rand(0.6, 1.6), rand(-0.5, 0.5)), velocity: vec(rand(-0.3, 0.3), rand(1.4, 3.2), rand(-0.3, 0.3)),
          color: '#ff6a1c', size: rand(0.04, 0.1), life: rand(1.4, 3.2), sway: 0.9, power: 3,
        });
      }
      smoke += dt * 2.6;
      while (smoke > 1) {
        smoke--;
        const hearthSmoke = Math.random() < 0.5;
        fx.smoke.emit({
          position: hearthSmoke ? vec(rand(-0.3, 0.3), 2.3, rand(-0.3, 0.3)) : chimney.clone(), velocity: vec(rand(0.3, 0.7), rand(0.9, 1.5), 0),
          color: hearthSmoke ? '#1a1614' : '#2b2a2d', size: 0.8, grow: 4, life: 4.6, alpha: 0.26,
        });
      }
    },
    strike() {},
  };
}

/** Najpierw miejsca po bokach tyłu, przodem do kamery i poza płomieniem, potem coraz bliżej widza. */
function seatAngle(index: number): number {
  const step = (Math.PI * 2) / FIRE_SEATS;
  const side = index % 2 ? 1 : -1;
  return -Math.PI / 2 + side * (Math.floor(index / 2) + 0.5) * step;
}
