import * as THREE from 'three';
import { Kit, ball, box, cone, cyl, horn, masonry, ring } from '../kit.ts';
import { type Fx, type Place, banner, rand, site, slotsAt, vec } from './place.ts';

const DUMMIES: [number, number][] = [[-2.5, -1], [2.5, -1], [0, -2.5]];
const IRON = '#47474c';
const WOOD = '#33261c';

/** Arena: polecenia Bash. Każdy cios trafia w drewnianego manekina. */
export function createArena(fx: Fx): Place {
  const group = site('arena');
  const kit = new Kit(51);
  const R = 5;

  masonry(kit, { y: 0, height: 0.76, r0: R, r1: R, stones: 42, course: 0.38, color: '#4d473f', arc: [0.36, Math.PI * 2 - 0.36], depth: 0.5 });
  // Palisada z zaostrzonych pali, pochylona na zewnątrz. Od strony kamery niska.
  for (let i = 0; i < 52; i++) {
    const a = 0.42 + (i / 51) * (Math.PI * 2 - 0.84);
    const h = 1 + kit.random() * 0.5 + (Math.abs(a - Math.PI) > 1.9 ? 0.5 : 0);
    const [x, z] = [Math.sin(a) * (R + 0.12), Math.cos(a) * (R + 0.12)];
    const rot: [number, number, number] = [Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2];
    kit.add(cyl(0.1, 0.13, h, 6), WOOD, { at: [x, 0.5 + h / 2, z], rot, jitter: 0.16 });
    kit.add(cone(0.1, 0.34, 6), '#5a4936', { at: [x + Math.sin(a) * h * 0.1, 0.62 + h, z + Math.cos(a) * h * 0.1], rot });
  }
  // Brama: słupy z czaszkami rogaczy i żelaznymi koszami ognia.
  for (const s of [-1, 1]) {
    const x = s * 1.95;
    kit.add(box(1, 0.4, 1), '#3f3a36', { at: [x, 0.2, R - 0.35] });
    kit.add(box(0.62, 2.5, 0.62), '#4d473f', { at: [x, 1.6, R - 0.35], shade: 0.4 });
    kit.add(box(0.9, 0.22, 0.9), '#3f3a36', { at: [x, 2.95, R - 0.35] });
    kit.add(cyl(0.42, 0.22, 0.42, 8), IRON, { at: [x, 3.25, R - 0.35], finish: 'metal' });
    for (let i = 0; i < 6; i++) kit.add(cone(0.035, 0.3, 4), IRON, { at: [x + Math.cos(i * 1.05) * 0.41, 3.58, R - 0.35 + Math.sin(i * 1.05) * 0.41], finish: 'metal' });
    kit.add(ball(0.09, 8), '#a39a82', { at: [x, 2.3, R + 0.02], scale: [1.4, 1.6, 1], finish: 'smooth' });
    for (const t of [-1, 1]) kit.add(horn([[t * 0.08, 0.1, 0], [t * 0.4, 0.2, 0.06], [t * 0.46, 0.55, 0.12]], 0.06), '#8f866f', { at: [x, 2.32, R + 0.02], finish: 'smooth' });
  }
  for (const [a, color] of [[1.2, '#5a1713'], [-1.2, '#5a1713'], [2.35, '#1f1c1c'], [-2.35, '#1f1c1c']] as const) {
    banner(kit, [Math.sin(a) * (R + 0.4), 0, Math.cos(a) * (R + 0.4)], 4.2, color, a + Math.PI / 2);
  }

  // Potrzaskane tarcze na sztalugach.
  for (const [x, z, turn] of [[-4, 0.9, 1.15], [4, 0.9, -1.15]] as const) {
    const easel = new Kit(Math.round(60 + x));
    for (const s of [-1, 1]) easel.add(cyl(0.05, 0.06, 2, 6), WOOD, { at: [s * 0.4, 0.95, -0.1], rot: [0.12, 0, s * -0.16] });
    for (let i = -2; i <= 2; i++) easel.add(box(0.27, 1.36 - Math.abs(i) * 0.2, 0.09), '#4c3a29', { at: [i * 0.275, 1.3, 0.04], jitter: 0.16 });
    easel.add(ring(0.7, 0.05, 22), IRON, { at: [0, 1.3, 0.07], finish: 'metal' });
    easel.add(ring(0.42, 0.045, 20), '#5a1713', { at: [0, 1.3, 0.09], finish: 'smooth' });
    easel.add(cyl(0.14, 0.14, 0.1, 12), '#5a1713', { at: [0, 1.3, 0.07], rot: [Math.PI / 2, 0, 0] });
    for (const [ax, ay, tilt] of [[0.1, 1.38, 0.1], [-0.22, 1.1, -0.2]] as const) {
      easel.add(cyl(0.016, 0.016, 0.85, 5), '#6b5a43', { at: [ax, ay, 0.5], rot: [Math.PI / 2, 0, tilt] });
      easel.add(box(0.09, 0.015, 0.2), '#7b776e', { at: [ax, ay, 0.86] });
    }
    const mesh = easel.build();
    mesh.position.set(x, 0, z);
    mesh.rotation.y = turn;
    group.add(mesh);
  }
  group.add(kit.build());

  const dummies = DUMMIES.map(([x, z], i) => {
    const pivot = new THREE.Group();
    pivot.add(createDummy(i).build());
    pivot.position.set(x, 0, z);
    group.add(pivot);
    return { pivot, swing: 0 };
  });
  const hits = DUMMIES.map(([x, z]) => group.localToWorld(vec(x, 1.4, z + 0.3)));
  const braziers = [-1, 1].map((s) => group.localToWorld(vec(s * 1.95, 3.45, R - 0.35)));
  const light = new THREE.PointLight('#ff7a2a', 26, 12, 1.7);
  light.position.set(0, 3.2, R - 0.6);
  group.add(light);
  let flames = 0;

  return {
    group,
    slots: slotsAt(group, [
      [-2.5, 0.6, -2.5, -1], [2.5, 0.6, 2.5, -1], [0, -0.85, 0, -2.5], [-1, 2.6, 1, 2.6], [1, 2.6, -1, 2.6], [0, 0.95, 0, -2.5],
    ]),
    update(dt, t) {
      for (const dummy of dummies) {
        dummy.swing = THREE.MathUtils.damp(dummy.swing, 0, 3.6, dt);
        dummy.pivot.rotation.x = -Math.abs(Math.sin(t * 15)) * dummy.swing * 0.2;
        dummy.pivot.rotation.z = Math.sin(t * 13) * dummy.swing * 0.06;
      }
      light.intensity = 24 * (0.86 + Math.sin(t * 10.3) * 0.08 + Math.sin(t * 16) * 0.07);
      flames += dt * 34;
      while (flames > 1) {
        flames--;
        flame(fx, braziers[Math.random() < 0.5 ? 0 : 1]!, 0.26, 0.6);
      }
    },
    strike(slot) {
      const index = slot === 5 ? 2 : slot;
      const sparring = index === 3 || index === 4;
      if (!sparring) dummies[index % 3]!.swing = 1;
      const at = sparring ? group.localToWorld(vec(0, 1.7, 2.6)) : hits[index % 3]!;
      for (let i = 0; i < 12; i++) {
        const v = vec(rand(-2, 2), rand(0.6, 2.8), rand(-2, 2));
        if (sparring) fx.glow.emit({ position: at.clone(), velocity: v, color: '#ffd9a0', size: 0.08, life: 0.4, gravity: 7, power: 3 });
        else fx.smoke.emit({ position: at.clone(), velocity: v, color: '#6d5637', size: rand(0.06, 0.14), life: rand(0.4, 0.8), gravity: 8, alpha: 0.95 });
      }
      for (let i = 0; i < 4; i++) {
        fx.smoke.emit({ position: at.clone().setY(0.15), velocity: vec(rand(-0.8, 0.8), 0.3, rand(-0.8, 0.8)), color: '#5d4e3a', size: 0.5, grow: 3, life: 1, alpha: 0.3 });
      }
    },
  };
}

/** Pojedynczy język ognia z cząsteczek. Wspólny dla zniczy i ogniska. */
export function flame(fx: Fx, at: THREE.Vector3, spread: number, height: number): void {
  const x = rand(-spread, spread);
  const z = rand(-spread, spread);
  const core = Math.hypot(x, z) < spread * 0.6;
  fx.flame.emit({
    position: at.clone().add(vec(x, rand(0.1, 0.35) * height, z)), velocity: vec(-x * 0.6, rand(0.7, 1.5) * height, -z * 0.6),
    color: core ? '#ff9a30' : '#e0440c', size: rand(0.9, 1.7) * (0.35 + height * 0.8), grow: 0.55, life: rand(0.4, 0.8), power: core ? 0.72 : 0.6, alpha: 0.72,
  });
}

function createDummy(seed: number): Kit {
  const kit = new Kit(70 + seed);
  kit.add(cyl(0.12, 0.16, 2.1, 8), WOOD, { at: [0, 1.05, 0], shade: 0.5 });
  kit.add(cyl(0.07, 0.08, 1.35, 7), WOOD, { at: [0, 1.62, 0], rot: [0, 0, Math.PI / 2 + (seed - 1) * 0.1] });
  // Owinięty słomą i sznurem tułów, pocięty pancerz, worek zamiast głowy.
  kit.add(cyl(0.27, 0.21, 0.85, 9), '#5e4d30', { at: [0, 1.25, 0], shade: 0.5, jitter: 0.2 });
  for (let i = 0; i < 14; i++) kit.add(cone(0.035, 0.3, 4), '#6e5c39', { at: [Math.cos(i * 0.9) * 0.22, 0.82, Math.sin(i * 0.9) * 0.22], rot: [Math.PI + Math.sin(i) * 0.3, 0, Math.cos(i) * 0.3] });
  for (const y of [1, 1.3, 1.55]) kit.add(ring(0.27, 0.025, 14), '#2f251a', { at: [0, y, 0], rot: [Math.PI / 2, 0, 0.1] });
  kit.add(new THREE.SphereGeometry(0.31, 12, 8, 0.35, 2.45, 0.7, 1.3), IRON, { at: [0, 1.3, 0.02], scale: [1, 1.15, 0.95], finish: 'metal' });
  kit.add(ball(0.17, 10), '#54472f', { at: [0, 2.02, 0], scale: [0.95, 1.15, 1], finish: 'smooth' });
  kit.add(ring(0.12, 0.025, 10), '#2f251a', { at: [0, 1.87, 0], rot: [Math.PI / 2, 0, 0] });
  if (seed !== 1) kit.add(new THREE.SphereGeometry(0.2, 12, 6, 0, 6.29, 0, 1.4), IRON, { at: [0, 2.06, 0], rot: [0, 0, 0.12], finish: 'metal' });
  kit.add(cyl(0.012, 0.012, 0.6, 5), '#6b5a43', { at: [0.14, 1.45, 0.34], rot: [1.3, 0, -0.3] });
  return kit;
}
