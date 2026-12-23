import * as THREE from 'three';
import { createFire } from '../fire.ts';
import { Kit, box, cone, cyl, gable, horn, masonry, plate, ring, rock } from '../kit.ts';
import { addLamp } from '../render/frame.ts';
import { type Fx, type Place, barrel, litWindow, rand, site, slotsAt, vec, wall } from './place.ts';

const EMBER = '#ff5a12';
const IRON = '#46464b';
const ANVILS: [number, number][] = [[-2.05, 2.3], [2.05, 2.3]];

/** Kuźnia: pisanie i edycja plików. Piec w kształcie paszczy. */
export function createForge(fx: Fx): Place {
  const group = site('forge');
  const kit = new Kit(31);
  const stone = '#3f3b3b';
  const beam = '#241a14';

  const [w, d, h] = [6.6, 3.8, 3];
  const z = -3.2;
  wall(kit, { from: [-w / 2, z + d / 2], to: [w / 2, z + d / 2], height: h, course: 0.38, stone: 0.62, color: stone });
  wall(kit, { from: [-w / 2, z - d / 2], to: [w / 2, z - d / 2], height: h, course: 0.38, stone: 0.62, color: stone });
  for (const s of [-1, 1]) wall(kit, { from: [(s * w) / 2, z - d / 2], to: [(s * w) / 2, z + d / 2], height: h, course: 0.38, stone: 0.6, color: stone });
  for (const x of [-w / 2, w / 2]) for (const s of [-1, 1]) kit.add(box(0.36, h + 0.2, 0.36), beam, { at: [x, h / 2, z + (s * d) / 2], rot: [0, 0, 0.03 * s] });
  kit.add(box(w + 0.7, 0.32, 0.36), beam, { at: [0, h, z + d / 2 + 0.1] });
  gable(kit, { at: [0, h + 0.05, z], width: w + 1.2, depth: d + 1.7, height: 3.1, rows: 12, cols: 19, color: '#2b2523' });
  // Żelazne kolce na kalenicy.
  for (let i = 0; i < 9; i++) kit.add(cone(0.06, 0.5 + (i % 2) * 0.3, 5), IRON, { at: [-w / 2 + 0.2 + i * (w - 0.4) / 8, h + 3.5, z], finish: 'metal' });
  litWindow(kit, [-2.5, 1.75, z + d / 2 + 0.18], 0, 0.5, 0.75, '#c4481a');
  litWindow(kit, [2.5, 1.75, z + d / 2 + 0.18], 0, 0.5, 0.75, '#c4481a');

  // Piec: paszcza z żelaznymi kłami.
  const oven = new Kit(32);
  masonry(oven, { y: 0, height: 2.52, r0: 1.75, r1: 1.4, stones: 14, course: 0.36, color: '#353133', arc: [0.5, Math.PI * 2 - 0.5], depth: 0.5 });
  oven.add(new THREE.SphereGeometry(1.42, 14, 6, 0, 6.29, 0, 1.55), '#2d2a2c', { at: [0, 2.45, 0], scale: [1, 0.6, 1], shade: 0.3 });
  oven.add(cyl(1, 1, 1.9, 12), '#080505', { at: [0, 0.95, 0], shade: 0 });
  // Żar w głębi; płomień stoi przed nim.
  oven.add(plate([[-0.72, 0.3], [0.72, 0.3], [0.78, 1.1], [0.5, 1.7], [0, 1.9], [-0.5, 1.7], [-0.78, 1.1]], 0.1), '#7a1c04', { at: [0, 0, 0.98], finish: 'glow', power: 1.1 });
  for (let i = 0; i < 15; i++) oven.add(rock(0.1 + oven.random() * 0.09), i % 3 ? EMBER : '#ffb03a', { at: [(oven.random() - 0.5) * 1.15, 0.36 + oven.random() * 0.1, 1.05 + oven.random() * 0.28], finish: 'glow', power: 1 + oven.random() * 1.8 });
  for (let i = -4; i <= 4; i++) {
    const a = (i / 4) * 1.5;
    oven.add(box(0.36, 0.44, 0.55), '#4c4748', { at: [Math.sin(a) * 1, 1.1 + Math.cos(a) * 1, 1.15], rot: [0, 0, -a], shade: 0.25 });
  }
  for (const s of [-1, 1]) oven.add(box(0.4, 1.2, 0.55), '#4c4748', { at: [s * 1, 0.55, 1.15] });
  for (let i = -2; i <= 2; i++) {
    oven.add(cone(0.09, 0.5 - Math.abs(i) * 0.05, 5), IRON, { at: [i * 0.29, 1.66 - Math.abs(i) * 0.13, 1.32], rot: [Math.PI, 0, 0], finish: 'metal' });
    if (i) oven.add(cone(0.08, 0.36, 5), IRON, { at: [i * 0.29, 0.5, 1.4], finish: 'metal' });
  }
  for (const s of [-1, 1]) oven.add(horn([[s * 0.9, 2.1, 1.1], [s * 1.5, 2.6, 1.25], [s * 1.35, 3.5, 1.3]], 0.19), IRON, { finish: 'metal' });
  oven.add(box(2.6, 0.32, 1), '#343032', { at: [0, 0.16, 1.25] });
  const ovenMesh = oven.build();
  ovenMesh.position.set(0, 0, -0.95);
  group.add(ovenMesh);

  // Dwa kominy.
  for (const [x, cz, height, seed] of [[1.9, -4.1, 9.4, 33], [-2.2, -4.3, 6.9, 34]] as const) {
    const stack = new Kit(seed);
    masonry(stack, { y: 0, height, r0: 1, r1: 0.55, stones: 10, course: 0.38, color: '#37333a', depth: 0.32 });
    stack.add(cyl(0.8, 0.62, 0.32, 10), '#29262a', { at: [0, height + 0.08, 0] });
    for (let i = 0; i < 5; i++) stack.add(cone(0.07, 0.45, 5), IRON, { at: [Math.cos(i * 1.26) * 0.68, height + 0.4, Math.sin(i * 1.26) * 0.68], finish: 'metal' });
    stack.add(cyl(0.45, 0.45, 0.1, 10), EMBER, { at: [0, height + 0.22, 0], finish: 'glow', power: 0.9 });
    const mesh = stack.build();
    mesh.position.set(x, 0, cz);
    group.add(mesh);
  }

  for (const [x, az] of ANVILS) anvil(kit, x, az);

  // Stojak z mieczami, łańcuchy, węgiel, beczki.
  kit.add(box(2.2, 0.1, 0.16), beam, { at: [-4.2, 1.15, 0.9], rot: [0, 0.9, 0] });
  kit.add(box(2.2, 0.12, 0.42), beam, { at: [-4.2, 0.08, 0.9], rot: [0, 0.9, 0] });
  for (let i = -3; i <= 3; i++) {
    const x = -4.2 + Math.cos(0.9) * i * 0.3;
    const sz = 0.9 - Math.sin(0.9) * i * 0.3;
    const long = 1.5 + (i % 2) * 0.25;
    kit.add(plate([[-0.05, 0], [0.05, 0], [0.045, long - 0.15], [0, long], [-0.045, long - 0.15]], 0.03), '#83868c', { at: [x, 0.12, sz], rot: [0.1, 0.9, 0], finish: 'metal', shade: 0.4 });
    kit.add(box(0.3, 0.05, 0.07), IRON, { at: [x, 0.42, sz + 0.03], rot: [0, 0.9, 0], finish: 'metal' });
  }
  for (const [x, cy] of [[-1.7, 2.3], [1.65, 2.1], [2.1, 2.5]] as const) {
    for (let i = 0; i < 7; i++) kit.add(ring(0.08, 0.02, 8), IRON, { at: [x, cy - i * 0.13, z + d / 2 + 0.42], rot: [0, (i % 2) * 1.57, 0], finish: 'metal' });
  }
  for (let i = 0; i < 34; i++) {
    kit.add(rock(0.12 + kit.random() * 0.16), i % 7 === 0 ? '#3d1a10' : '#131214', {
      at: [4.1 + (kit.random() - 0.5) * 1.7, 0.08 + kit.random() * 0.45, -0.4 + (kit.random() - 0.5) * 1.4], rot: [i, i * 2, 0],
    });
  }
  barrel(kit, [-3.8, 0, -0.75]);
  barrel(kit, [-3.05, 0, -0.85], 0.85);
  kit.add(box(1.6, 0.55, 0.75), '#2b2019', { at: [4.5, 0.27, 2], rot: [0, -0.8, 0] });
  kit.add(box(1.4, 0.06, 0.55), '#15191d', { at: [4.5, 0.55, 2], rot: [0, -0.8, 0], finish: 'metal', shade: 0 });
  group.add(kit.build());

  const light = new THREE.PointLight('#ff7a30', 60, 17, 1.6);
  light.position.set(0, 1.6, 1.4);
  group.add(light, createFire(vec(0, 0.3, 0.32), 1.5, 1.7, '#ff6418'));
  for (const s of [-1, 1]) addLamp(group.localToWorld(vec(s * 2.5, 1.75, -0.7)), '#ff6a24', 5, 6);

  const chimneys = [vec(1.9, 9.8, -4.1), vec(-2.2, 7.3, -4.3)].map((v) => group.localToWorld(v));
  const mouth = group.localToWorld(vec(0, 1.1, 0.5));
  const anvilTops = ANVILS.map(([x, az]) => group.localToWorld(vec(x, 1.05, az)));
  let heat = 0;
  let smoke = 0;
  let embers = 0;

  return {
    group,
    light,
    slots: slotsAt(group, [
      [-3.3, 2.3, -2.05, 2.3], [3.3, 2.3, 2.05, 2.3], [-0.8, 2.5, -2.05, 2.3], [0.8, 2.5, 2.05, 2.3], [-2.05, 3.8, -2.05, 2.3], [2.05, 3.8, 2.05, 2.3],
    ]),
    update(dt, t, busy) {
      heat = THREE.MathUtils.damp(heat, Math.min(busy, 3), 2, dt);
      light.intensity = (52 + heat * 26) * (0.84 + Math.sin(t * 11) * 0.08 + Math.sin(t * 17.3) * 0.08);
      smoke += dt * (3 + heat * 3);
      while (smoke > 1) {
        smoke--;
        const from = chimneys[Math.random() < 0.65 ? 0 : 1]!;
        fx.smoke.emit({
          position: from.clone().add(vec(rand(-0.2, 0.2), 0, rand(-0.2, 0.2))), velocity: vec(rand(0.5, 1), rand(1, 1.6), rand(-0.15, 0.15)),
          color: '#0d0c0e', size: rand(1, 1.5), grow: 4.2, life: rand(4, 6), alpha: 0.5,
        });
      }
      embers += dt * (4 + heat * 9);
      while (embers > 1) {
        embers--;
        fx.glow.emit({
          position: mouth.clone().add(vec(rand(-0.6, 0.6), rand(-0.3, 0.5), rand(-0.3, 0.3))), velocity: vec(rand(-0.5, 0.5), rand(1, 2.3), rand(-0.5, 0.5)),
          color: '#ff6a1c', size: rand(0.04, 0.1), life: rand(0.9, 2), sway: 0.7, power: 3,
        });
      }
    },
    strike(slot) {
      const top = anvilTops[slot % 2]!;
      for (let i = 0; i < 32; i++) {
        const a = Math.random() * 6.28;
        const speed = rand(1.2, 4.6);
        fx.glow.emit({
          position: top.clone(), velocity: vec(Math.cos(a) * speed, rand(1.5, 4.8), Math.sin(a) * speed),
          color: Math.random() < 0.35 ? '#ffc05a' : '#ff5e14', size: rand(0.04, 0.11), life: rand(0.35, 0.85), gravity: 11, power: 3.4,
        });
      }
      fx.glow.emit({ position: top.clone(), color: '#ff8a34', size: 1.6, life: 0.16, power: 1.5 });
    },
  };
}

/** `skin`: o ile większe od zwykłego. Tak kowadło dostaje złotą powłokę. */
export function anvil(kit: Kit, x: number, z: number, steel = '#5a5c63', skin = 0): void {
  kit.add(cyl(0.4 + skin, 0.48 + skin, 0.52, 11), '#2e2119', { at: [x, 0.26, z] });
  kit.add(ring(0.44 + skin, 0.035, 16), skin ? steel : IRON, { at: [x, 0.4, z], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
  kit.add(box(0.5 + skin, 0.12, 0.42 + skin), steel, { at: [x, 0.58, z], finish: 'metal' });
  kit.add(box(0.26 + skin, 0.2, 0.24 + skin), steel, { at: [x, 0.73, z], finish: 'metal' });
  kit.add(box(0.74 + skin, 0.18 + skin, 0.34 + skin), steel, { at: [x, 0.91, z], finish: 'metal', shade: 0.15 });
  kit.add(cyl(0.01, 0.14 + skin, 0.46 + skin, 9), steel, { at: [x, 0.92, z + 0.38], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
  kit.add(box(0.62, 0.035, 0.08), EMBER, { at: [x, 1.02, z], rot: [0, 0.5, 0], finish: 'glow', power: 2.4 });
}
