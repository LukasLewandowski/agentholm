import * as THREE from 'three';
import { Kit, type Vec3, box, cone, cyl, gem, plate, ring, sheet } from '../kit.ts';
import { CAMP } from '../layout.ts';
import { barrel } from '../places/place.ts';
import { addLamp } from '../render/frame.ts';

const POLE = '#3a2b1f';
const ROPE = '#6d5c42';
const IRON = '#47474c';
const lerp = THREE.MathUtils.lerp;

/** Obozowisko: namioty najemników, okrągły pawilon i wóz karawany. */
export function createCamp(): THREE.Group {
  const group = new THREE.Group();
  const [first, second] = CAMP.tents;
  group.add(
    pitch(first, 61, (kit) => ridgeTent(kit, '#6f5f45')),
    pitch(second, 62, (kit) => ridgeTent(kit, '#5d5241', 0.88)),
    pitch(CAMP.pavilion, 63, (kit) => pavilion(kit, '#541b19', '#6f6049')),
    pitch(CAMP.wagon, 64, wagon),
  );
  addLamp(first.at.clone().setY(1.5).addScaledVector(new THREE.Vector3(Math.sin(first.turn), 0, Math.cos(first.turn)), 1.1), '#ff9d45', 5, 6);
  addLamp(CAMP.wagon.at.clone().setY(1.9).addScaledVector(new THREE.Vector3(Math.cos(CAMP.wagon.turn), 0, -Math.sin(CAMP.wagon.turn)), 1.5), '#ff9d45', 5, 6);
  return group;
}

function pitch({ at, turn }: { at: THREE.Vector3; turn: number }, seed: number, make: (kit: Kit) => void): THREE.Group {
  const kit = new Kit(seed);
  make(kit);
  const group = kit.build();
  group.position.copy(at);
  group.rotation.y = turn;
  return group;
}

/** Lina od namiotu do śledzia wbitego w ziemię. */
function rope(kit: Kit, from: Vec3, to: Vec3): void {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const along = b.clone().sub(a);
  const middle = a.clone().add(b).multiplyScalar(0.5);
  const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize()));
  kit.add(cyl(0.014, 0.014, along.length(), 5), ROPE, { at: [middle.x, middle.y, middle.z], rot: [turn.x, turn.y, turn.z], tex: 'cloth' });
  kit.add(cyl(0.035, 0.012, 0.34, 6), POLE, { at: [b.x, 0.1, b.z], rot: [along.z * 0.12, 0, -along.x * 0.12], tex: 'wood' });
}

/** Dwuspadowy namiot z wysłużonego płótna. Wejście od +Z, a w środku ktoś zostawił lampę. */
export function ridgeTent(kit: Kit, color: string, size = 1): void {
  const [half, high, deep] = [1.45 * size, 2.15 * size, 1.65 * size];
  const ridge = (z: number) => high - 0.13 * Math.cos((z / deep) * 1.4);
  for (const s of [-1, 1]) {
    // Płótno zwisa między kalenicą a śledziami, a dół faluje.
    const side = sheet(12, 9, (u, v) => {
      const z = lerp(-deep, deep, u);
      const sag = Math.sin(v * Math.PI) * (0.13 + 0.07 * Math.sin(u * Math.PI));
      return [s * (half * v ** 0.94 - sag * 0.5 + 0.03 * Math.sin(u * 19) * v), ridge(z) * (1 - v) - sag * 0.42 + 0.05 + 0.035 * Math.sin(u * 23 + s) * v, z];
    });
    kit.add(side, color, { finish: 'smooth', tex: 'cloth', shade: 0.65 });
    // Łata i podwinięta poła przy wejściu.
    kit.add(sheet(3, 3, (u, v) => {
      const [k, z] = [0.42 + v * 0.24, lerp(-0.5, 0.15, u) * size - 0.2];
      const sag = Math.sin(k * Math.PI) * 0.17;
      return [s * (half * k ** 0.94 - sag * 0.5 + 0.035), ridge(z) * (1 - k) - sag * 0.42 + 0.085, z];
    }), s > 0 ? '#5a4a36' : '#6b3a2c', { finish: 'smooth', tex: 'cloth', shade: 0.2 });
    kit.add(sheet(5, 7, (u, v) => {
      const open = 0.36 + 0.3 * v;
      return [s * half * v * lerp(open, 1, u), ridge(deep) * (1 - v) + 0.05, deep + 0.02 + 0.3 * (1 - u) * v + 0.05 * Math.sin(u * 7 + v * 4)];
    }), color, { finish: 'smooth', tex: 'cloth', shade: 0.6 });
    // Tył zamknięty.
    kit.add(sheet(4, 6, (u, v) => [s * half * v * u, ridge(-deep) * (1 - v) + 0.05, -deep - 0.02 - 0.08 * Math.sin(v * Math.PI)]), color, { finish: 'smooth', tex: 'cloth', shade: 0.7 });
    for (const z of [-deep, deep]) {
      const lean = Math.atan2(half, high);
      kit.add(cyl(0.035, 0.05, Math.hypot(half, high) + 0.55, 7), POLE, { at: [s * (half / 2 - 0.09), high / 2 + 0.17, z + Math.sign(z) * 0.05], rot: [0, 0, s * lean], tex: 'bark' });
      rope(kit, [0, high, z], [s * 1.15 * size, 0, z + Math.sign(z) * 1.5 * size]);
    }
  }
  kit.add(cyl(0.04, 0.045, deep * 2 + 0.7, 7), POLE, { at: [0, high + 0.03, 0], rot: [Math.PI / 2, 0, 0], tex: 'bark' });
  // Posłanie i lampa w środku.
  kit.add(box(0.95, 0.16, 1.9), '#4a3a30', { at: [-0.42 * size, 0.1, -0.35], finish: 'smooth', tex: 'fur' });
  kit.add(cyl(0.16, 0.16, 0.8, 9), '#7b6a4c', { at: [-0.42 * size, 0.27, -1.1], rot: [0, 0, Math.PI / 2], finish: 'smooth', tex: 'cloth' });
  lantern(kit, [0.45 * size, 0.02, 0.35]);
}

/** Mała latarnia stojąca albo zawieszona. */
function lantern(kit: Kit, [x, y, z]: Vec3): void {
  for (const h of [0.02, 0.3]) kit.add(cyl(0.11, 0.12, 0.045, 7), IRON, { at: [x, y + h, z], finish: 'metal' });
  kit.add(cyl(0.075, 0.085, 0.22, 7), '#ffa84a', { at: [x, y + 0.16, z], finish: 'glow', power: 2.4 });
  kit.add(ring(0.07, 0.012, 10), IRON, { at: [x, y + 0.38, z], finish: 'metal' });
}

/** Okrągły pawilon w pasy, z ząbkowaną falbaną i proporcem. Wejście od +Z. */
export function pavilion(kit: Kit, bright: string, pale: string, size = 1): void {
  const PANELS = 14;
  const [r, wall, peak] = [1.85 * size, 1.65 * size, 3.35 * size];
  const door = 0.42;
  for (let i = 0; i < PANELS; i++) {
    const [from, to] = [(i / PANELS) * Math.PI * 2, ((i + 1) / PANELS) * Math.PI * 2];
    const color = i % 2 ? bright : pale;
    const middle = (from + to) / 2;
    // Dach zapada się między żebrami.
    kit.add(sheet(4, 7, (u, v) => {
      const a = lerp(from, to, u);
      const out = (r * 1.12) * v ** 0.8 * (1 - 0.035 * Math.sin(u * Math.PI));
      return [Math.sin(a) * out, lerp(peak, wall, v ** 0.72) - 0.05 * Math.sin(u * Math.PI) * v, Math.cos(a) * out];
    }), color, { finish: 'smooth', tex: 'cloth', shade: 0.35 });
    kit.add(plate([[-0.42 * size, 0], [0.42 * size, 0], [0.4 * size, -0.2], [0.2 * size, -0.34], [0, -0.4], [-0.2 * size, -0.34], [-0.4 * size, -0.2]], 0.03), i % 2 ? pale : bright, {
      at: [Math.sin(middle) * r * 1.1, wall + 0.02, Math.cos(middle) * r * 1.1], rot: [0, middle, 0], finish: 'smooth', tex: 'cloth', shade: 0.3,
    });
    const aside = Math.min(middle, Math.PI * 2 - middle);
    if (aside < door) continue;
    kit.add(sheet(4, 4, (u, v) => {
      const a = lerp(from, to, u);
      const out = r * (1 + 0.05 * v + 0.018 * Math.sin(u * 12 + i));
      return [Math.sin(a) * out, lerp(wall, 0.03, v), Math.cos(a) * out];
    }), color, { finish: 'smooth', tex: 'cloth', shade: 0.6 });
  }
  for (const s of [-1, 1]) {
    // Odsunięte poły wejścia.
    kit.add(sheet(3, 6, (u, v) => {
      const a = s * lerp(0.46, 0.3 + 0.12 * v, u);
      return [Math.sin(a) * r * 1.03, lerp(wall, 0.05, v), Math.cos(a) * r * 1.03 + 0.12 * u + 0.05 * Math.sin(v * 9)];
    }), bright, { finish: 'smooth', tex: 'cloth', shade: 0.6 });
    rope(kit, [Math.sin(s * 0.7) * r * 1.1, wall, Math.cos(0.7) * r * 1.1], [Math.sin(s * 0.75) * (r + 1.3), 0, Math.cos(0.75) * (r + 1.3)]);
    rope(kit, [Math.sin(s * 2.3) * r * 1.1, wall, Math.cos(2.3) * r * 1.1], [Math.sin(s * 2.35) * (r + 1.3), 0, Math.cos(2.35) * (r + 1.3)]);
  }
  kit.add(cyl(0.045, 0.06, peak + 0.9, 8), POLE, { at: [0, (peak + 0.9) / 2, 0], tex: 'bark' });
  kit.add(gem(0.12), '#a8843c', { at: [0, peak + 1, 0], finish: 'metal' });
  kit.add(sheet(7, 2, (u, v) => [0.05 + u * 1.05, peak + 0.86 - v * 0.42 * (1 - u * 0.75) - u * 0.12 + 0.04 * Math.sin(u * 8), 0.07 * Math.sin(u * 7)]), bright, { finish: 'smooth', tex: 'cloth', shade: 0.2, sway: 0.12 });
  // Stół z mapą i lampą.
  kit.add(cyl(0.5, 0.46, 0.07, 12), '#4a382a', { at: [0.25, 0.78, -0.35], tex: 'wood' });
  kit.add(cyl(0.08, 0.13, 0.78, 8), POLE, { at: [0.25, 0.39, -0.35], tex: 'wood' });
  lantern(kit, [0.4, 0.82, -0.5]);
}

/** Kryty wóz karawany. Wzdłuż X, dyszel z przodu oparty o ziemię. */
export function wagon(kit: Kit): void {
  const wood = '#5b4531';
  for (let i = 0; i < 5; i++) kit.add(box(3, 0.07, 0.27), wood, { at: [0, 0.82, -0.56 + i * 0.28], tex: 'wood', jitter: 0.18 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 2; i++) kit.add(box(3.05, 0.25, 0.06), wood, { at: [0, 1 + i * 0.27, s * 0.72], rot: [s * 0.1, 0, 0], tex: 'wood', jitter: 0.18 });
    for (const x of [-1.35, 0, 1.35]) kit.add(box(0.09, 0.66, 0.09), POLE, { at: [x, 1.08, s * 0.78], rot: [s * 0.1, 0, 0], tex: 'wood' });
    for (const [x, r] of [[-0.95, 0.6], [1, 0.5]] as const) {
      const at: Vec3 = [x, r, s * 0.98];
      kit.add(ring(r - 0.05, 0.05, 26), POLE, { at, tex: 'wood', finish: 'smooth' });
      kit.add(ring(r, 0.022, 26), IRON, { at, finish: 'metal' });
      kit.add(cyl(0.1, 0.1, 0.22, 10), POLE, { at, rot: [Math.PI / 2, 0, 0], tex: 'wood' });
      for (let k = 0; k < 4; k++) kit.add(box(0.055, r * 1.9, 0.04), wood, { at, rot: [0, 0, (k / 4) * Math.PI + 0.2], tex: 'wood' });
    }
  }
  for (const x of [-0.95, 1]) kit.add(cyl(0.05, 0.05, 2, 8), POLE, { at: [x, x < 0 ? 0.6 : 0.5, 0], rot: [Math.PI / 2, 0, 0], tex: 'wood' });
  // Płótno napięte na pałąkach zapada się między nimi.
  const HOOPS = 4;
  kit.add(sheet(24, 14, (u, v) => {
    const a = lerp(-0.06, Math.PI + 0.06, v);
    const sag = 0.075 * Math.abs(Math.sin(u * HOOPS * Math.PI)) * Math.sin(a);
    return [lerp(-1.6, 1.6, u), 1.32 + Math.sin(a) * (1.12 - sag), Math.cos(a) * (0.86 - sag * 0.6)];
  }), '#76694f', { finish: 'smooth', tex: 'cloth', shade: 0.5 });
  for (let i = 0; i <= HOOPS; i++) kit.add(ring(0.84, 0.035, 18, Math.PI), POLE, { at: [lerp(-1.6, 1.6, i / HOOPS), 1.32, 0], rot: [0, Math.PI / 2, 0], scale: [1, 1.3, 1], tex: 'wood', finish: 'smooth' });
  kit.add(cyl(0.05, 0.07, 2.3, 8), POLE, { at: [2.45, 0.42, 0.12], rot: [0, 0.05, Math.PI / 2 - 0.33], tex: 'bark' });
  // Ładunek zdjęty z wozu.
  barrel(kit, [-2.15, 0, 0.45], 0.95);
  for (const [x, y, z, w, turn] of [[-2.1, 0.27, -0.55, 0.62, 0.2], [-2.02, 0.75, -0.5, 0.42, -0.25], [0.35, 0.24, 1.7, 0.54, 0.5]] as const) crate(kit, [x, y, z], w, turn);
  kit.add(cyl(0.2, 0.26, 0.5, 10), '#857351', { at: [0.98, 0.24, 1.72], rot: [0.1, 0, 0.14], finish: 'smooth', tex: 'cloth' });
  kit.add(cone(0.12, 0.2, 9), '#857351', { at: [0.95, 0.56, 1.74], finish: 'smooth', tex: 'cloth' });
  kit.add(cyl(0.02, 0.02, 0.4, 5), IRON, { at: [1.72, 2.1, 0], rot: [0, 0, 1.2], finish: 'metal' });
  lantern(kit, [1.88, 1.66, 0]);
}

/** Skrzynia okuta na rogach. */
export function crate(kit: Kit, [x, y, z]: Vec3, size: number, turn: number): void {
  kit.add(box(size, size * 0.86, size), '#5d4833', { at: [x, y, z], rot: [0, turn, 0], tex: 'wood', shade: 0.4 });
  for (const h of [-1, 1]) kit.add(box(size * 1.06, size * 0.13, size * 1.06), '#3d2e21', { at: [x, y + h * size * 0.36, z], rot: [0, turn, 0], tex: 'wood' });
}
