import * as THREE from 'three';
import { type Finish, type Kit, type Vec3, ball, box, cone, cyl, horn, plate, ring, tube } from '../kit.ts';
import type { Surface } from '../render/bake.ts';
import type { Rig } from './rig.ts';

/**
 * Wspólna anatomia w metrach, dla postaci o wzroście ok. 1.9:
 * biodra 0.98, barki 1.5, środek głowy 1.74. Postać patrzy w +Z, broń po stronie -X.
 */
export const IRON = '#5d6068';
export const DARK_IRON = '#34363c';
export const TARNISH = '#7d6334';
export const LEATHER = '#2b1d15';
export const BONE = '#9a9078';
export const SKIN = '#8a6a55';
/** Barwy wspólne dla wielu postaci. Bez tego skóra i pasy wyglądałyby z bliska jak płótno. */
export const FLESH: Readonly<Record<string, Surface>> = { [SKIN]: 'skin', [LEATHER]: 'leather', [BONE]: 'bone', '#1c130e': 'leather', '#1a120d': 'leather', '#150c0a': 'leather' };

/** Kształt z profilu, z fałdami narastającymi ku dołowi i postrzępionym brzegiem. */
export function drape(profile: [number, number][], options: { folds?: number; depth?: number; tatter?: number; squash?: number; seed?: number } = {}): THREE.BufferGeometry {
  const { folds = 11, depth = 0.09, tatter = 0, squash = 0.82, seed = 1 } = options;
  const around = 56;
  const positions: number[] = [];
  const index: number[] = [];
  const rings = profile.length;
  profile.forEach(([r, y], j) => {
    const low = 1 - j / (rings - 1);
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      const wave = Math.sin(a * folds + seed + low * 0.8) * 0.65 + Math.sin(a * (folds * 0.5 + 1.5) + seed * 2) * 0.35;
      const radius = r * (1 + wave * depth * low);
      const rag = j === 0 ? Math.abs(Math.sin(a * 13 + seed) * Math.sin(a * 5.3 + seed * 3)) * tatter : 0;
      positions.push(Math.sin(a) * radius, y + rag, Math.cos(a) * radius * squash);
    }
  });
  const stride = around + 1;
  for (let j = 0; j < rings - 1; j++) {
    for (let i = 0; i < around; i++) {
      const p = j * stride + i;
      index.push(p, p + 1, p + stride, p + 1, p + stride + 1, p + stride);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Długi płaszcz otulający barki, z fałdami i poszarpanym dołem. Oś obrotu na barkach. */
export function cloakGeometry(width: number, length: number, options: { flare?: number; tatter?: number; wrap?: number } = {}): THREE.BufferGeometry {
  const { flare = 1.5, tatter = 0.22, wrap = 0.3 } = options;
  const [nx, ny] = [34, 12];
  const geometry = new THREE.PlaneGeometry(1, 1, nx, ny);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) * 2;
    const v = 0.5 - position.getY(i);
    const half = (width / 2) * (1 + (flare - 1) * v);
    const fold = (Math.sin(u * 10 + 0.6) * 0.6 + Math.sin(u * 5.3 + 2) * 0.4) * 0.06 * (0.15 + v);
    const around = (1 - Math.cos(u * 1.35)) * wrap * (1 - v * 0.35);
    const rag = v > 0.99 ? Math.abs(Math.sin(u * 9) * Math.sin(u * 23 + 1)) * tatter : 0;
    const drop = Math.max(Math.abs(u) - 0.55, 0) * 0.16 * (1 - v);
    position.setXYZ(i, u * half, -v * length + rag - drop, -0.08 - v * 0.16 + fold + around);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Peleryna z tkaniny: siatka 3 na 6 punktów, które ciągnie ruch, ciężar i wiatr. */
export function cloak(rig: Rig, y: number, color: string, options: { width?: number; length?: number; z?: number; tatter?: number } = {}): void {
  const { width = 0.62, length = 1.4, z = -0.1, tatter = 0.24 } = options;
  const rows: THREE.Vector3[] = [];
  for (let row = 0; row < 6; row++) for (const u of [-1, 0, 1]) {
    const v = row / 5;
    rows.push(new THREE.Vector3(u * (width / 2) * (1 + 0.5 * v), -v * length, -0.08 - v * 0.16 + (1 - Math.cos(u * 1.35)) * 0.3 * (1 - v * 0.35)));
  }
  rig.drape([0, y, z], 3, rows, (k) => {
    k.add(cloakGeometry(width, length, { tatter }), color, { finish: 'smooth', shade: 0.75, jitter: 0 });
    for (const s of [-1, 1]) k.add(cyl(0.04, 0.045, 0.025, 10), TARNISH, { at: [s * width * 0.36, -0.03, 0.14], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
  });
}

/** Kaptur: skorupa z otworem na twarz i cieniem w środku. */
export function hood(kit: Kit, color: string, size = 1): void {
  kit.add(new THREE.SphereGeometry(0.165 * size, 20, 12, Math.PI * 0.5 + 0.72, Math.PI * 2 - 1.44, 0, 2.3), color, { at: [0, 0.14, -0.015], scale: [0.98, 1.2, 1.2], finish: 'smooth', shade: 0.4 });
  // Szpiczasty tył opadający na kark.
  kit.add(horn([[0, 0.24, -0.08], [0, 0.2, -0.24], [0, 0.03, -0.32]], 0.1 * size), color, { finish: 'smooth', shade: 0.3 });
  const rim: Vec3[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = -0.35 + (i / 10) * (Math.PI + 0.7);
    rim.push([Math.cos(a) * 0.128 * size, 0.14 + Math.sin(a) * 0.185 * size, 0.125 * size + Math.sin(a) * 0.035]);
  }
  kit.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim.map((p) => new THREE.Vector3(...p))), 24, 0.021 * size, 7), color, { finish: 'smooth', shade: 0.2 });
  // Nieoświetlana czerń: wnętrze kaptura nie łapie blasku ognia.
  kit.add(ball(0.125 * size, 14), '#050405', { at: [0, 0.14, 0.02], scale: [0.95, 1.25, 1], finish: 'glow', power: 1 });
}

/** Dwa punkty żaru w głębi oczodołów. */
export function embers(kit: Kit, y: number, z: number, gap: number, color: string, r = 0.013): void {
  for (const s of [-1, 1]) kit.add(ball(r, 6), color, { at: [s * gap, y, z], finish: 'glow', power: 3.2 });
}

export function skull(kit: Kit, at: Vec3, s: number, color = BONE): void {
  const p = (x: number, y: number, z: number): Vec3 => [at[0] + x * s, at[1] + y * s, at[2] + z * s];
  kit.add(ball(0.115 * s, 16), color, { at: p(0, 0.17, -0.01), scale: [0.88, 1, 1.12], finish: 'smooth', shade: 0.4 });
  kit.add(box(0.135 * s, 0.09 * s, 0.09 * s), color, { at: p(0, 0.095, 0.075), finish: 'smooth', shade: 0.4 });
  kit.add(box(0.12 * s, 0.045 * s, 0.1 * s), color, { at: p(0, 0.022, 0.06), rot: [0.16, 0, 0], shade: 0.4 });
  for (const side of [-1, 1]) {
    kit.add(ball(0.036 * s, 10), '#070606', { at: p(side * 0.046, 0.155, 0.095), scale: [1.05, 1, 0.8], finish: 'smooth', shade: 0 });
    kit.add(ball(0.03 * s, 8), color, { at: p(side * 0.078, 0.112, 0.07), scale: [0.8, 0.6, 1.3], finish: 'smooth' });
    kit.add(box(0.07 * s, 0.018 * s, 0.03 * s), color, { at: p(side * 0.045, 0.197, 0.11), rot: [0, 0, side * 0.28] });
  }
  kit.add(cone(0.016 * s, 0.045 * s, 3), '#070606', { at: p(0, 0.112, 0.12), shade: 0 });
  for (let i = -3; i <= 3; i++) kit.add(box(0.013 * s, 0.03 * s, 0.012 * s), '#b5ab90', { at: p(i * 0.0175, 0.052, 0.118 - Math.abs(i) * 0.004), shade: 0.5 });
}

interface LimbStyle {
  upper: string;
  lower: string;
  hand: string;
  finish?: Finish;
  /** Mnożnik grubości. */
  bulk?: number;
  /** Płytowa osłona łokcia lub kolana. */
  cop?: string;
}

export function arm(kit: Kit, length: number, style: LimbStyle): void {
  const { bulk = 1, finish = 'smooth' } = style;
  const [u, l] = [length * 0.47, length * 0.43];
  kit.add(cyl(0.062 * bulk, 0.05 * bulk, u, 12), style.upper, { at: [0, -u / 2, 0], finish, shade: 0.35 });
  kit.add(ball(0.052 * bulk, 10), style.upper, { at: [0, -u, 0], finish });
  kit.add(cyl(0.054 * bulk, 0.038 * bulk, l, 12), style.lower, { at: [0, -u - l / 2, 0.012], rot: [-0.06, 0, 0], finish, shade: 0.35 });
  if (style.cop) {
    kit.add(ball(0.066 * bulk, 10), style.cop, { at: [0, -u, -0.008], scale: [1, 0.8, 1.1], finish: 'metal' });
    kit.add(cyl(0.066 * bulk, 0.047 * bulk, 0.09, 12), style.cop, { at: [0, -length * 0.86, 0.02], finish: 'metal' });
  }
  kit.add(box(0.07 * bulk, 0.095 * bulk, 0.06 * bulk), style.hand, { at: [0, -length * 0.97, 0.024], finish, shade: 0.3 });
}

export function leg(kit: Kit, length: number, style: LimbStyle): void {
  const { bulk = 1, finish = 'smooth' } = style;
  const [u, l] = [length * 0.48, length * 0.44];
  kit.add(cyl(0.098 * bulk, 0.066 * bulk, u, 12), style.upper, { at: [0, -u / 2, 0], finish, shade: 0.35 });
  kit.add(cyl(0.072 * bulk, 0.048 * bulk, l, 12), style.lower, { at: [0, -u - l / 2, -0.012], rot: [0.05, 0, 0], finish, shade: 0.35 });
  if (style.cop) {
    kit.add(ball(0.078 * bulk, 10), style.cop, { at: [0, -u, 0.018], scale: [1, 1.05, 1.05], finish: 'metal' });
    kit.add(cone(0.05 * bulk, 0.09, 4), style.cop, { at: [0, -u, 0.095 * bulk], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
  }
  kit.add(box(0.1 * bulk, 0.075, 0.25 * bulk), style.hand, { at: [0, -length + 0.037, 0.05], finish, shade: 0.4 });
  kit.add(cone(0.048 * bulk, 0.12, 5), style.hand, { at: [0, -length + 0.035, 0.22 * bulk], rot: [Math.PI / 2, 0, 0], finish });
}

/** Naramiennik z nachodzących na siebie płyt. */
export function pauldron(kit: Kit, s: number, at: Vec3, size: number, color: string, trim: string, spikes = 0): void {
  for (let i = 0; i < 3; i++) {
    const k = size * (1 - i * 0.1);
    kit.add(new THREE.SphereGeometry(0.15 * k, 16, 7, 0, 6.29, 0, 1.45), color, {
      at: [at[0] + s * i * 0.035, at[1] - i * 0.055, at[2]], rot: [0, 0, s * (-0.35 - i * 0.22)], scale: [1.08, 0.95, 1.1], finish: 'metal', shade: 0.4,
    });
  }
  kit.add(ring(0.152 * size, 0.012, 22), trim, { at: [at[0] + s * 0.01, at[1] + 0.012, at[2]], rot: [Math.PI / 2, s * 0.35, 0], scale: [1.08, 1.1, 1], finish: 'metal' });
  for (let i = 0; i < spikes; i++) {
    const a = (i - (spikes - 1) / 2) * 0.7;
    kit.add(horn([[0, 0, 0], [s * 0.05, 0.1, Math.sin(a) * 0.03], [s * 0.04, 0.24, Math.sin(a) * 0.06]], 0.03 * size), color, {
      at: [at[0] + s * 0.05, at[1] + 0.1 * size, at[2] + Math.sin(a) * 0.12 * size], finish: 'metal',
    });
  }
}

/** Obosieczna klinga wzdłuż +Z, osadzona w dłoni. */
export function sword(kit: Kit, handY: number, length: number, blade: string, hilt: string, width = 0.05): void {
  kit.add(cyl(0.017, 0.017, 0.2, 7), LEATHER, { at: [0, handY, -0.03], rot: [Math.PI / 2, 0, 0] });
  kit.add(ball(0.032, 8), hilt, { at: [0, handY, -0.15], finish: 'metal' });
  kit.add(plate([[-0.16, 0.025], [-0.05, 0.012], [0.05, 0.012], [0.16, 0.025], [0.15, -0.012], [0, -0.025], [-0.15, -0.012]], 0.035), hilt, { at: [0, handY, 0.08], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
  kit.add(plate([[-width, 0], [width, 0], [width * 0.72, length * 0.82], [0, length], [-width * 0.72, length * 0.82]], 0.014), blade, { at: [0, handY, 0.09], rot: [Math.PI / 2, 0, 0], finish: 'metal', shade: 0.1 });
  kit.add(plate([[-width * 0.22, 0], [width * 0.22, 0], [0, length * 0.7]], 0.022), DARK_IRON, { at: [0, handY, 0.09], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
}

/** Postrzępiony pas materiału, np. tabard lub przepaska. Górna krawędź w y=0. Gęsta siatka, bo ma się miękko układać na nogach. */
export function rag(width: number, length: number, seed = 0): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 10, 9);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) * 2;
    const v = 0.5 - position.getY(i);
    const torn = Math.abs(Math.sin(u * 7 + seed * 7) * 0.6 + Math.sin(u * 17 + seed * 3.1) * 0.4) * 0.2;
    const fold = (Math.sin(u * 5.2 + seed) * 0.65 + Math.sin(u * 9.1 + seed * 2) * 0.35) * width * 0.055 * (0.2 + v);
    position.setXYZ(i, (u * width * (1 + v * 0.1)) / 2, -v * length * (1 - torn * v ** 3), fold);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Nietoperze skrzydło: poszarpana błona na długich, kościstych palcach. */
export function wing(kit: Kit, s: number, span: number, membrane: string, bone: string): void {
  const p = (x: number, y: number): [number, number] => [x * s * span, y * span];
  const outline = [
    p(0, 0.02), p(0.2, 0.3), p(0.4, 0.56), p(0.72, 0.6), p(1, 0.42), p(0.9, 0.3), p(0.93, 0.08), p(0.8, 0.12), p(0.76, -0.16), p(0.63, -0.02),
    p(0.52, -0.36), p(0.42, -0.12), p(0.26, -0.34), p(0.2, -0.1), p(0.03, -0.22),
  ];
  if (s < 0) outline.reverse();
  kit.add(plate(outline, 0.012), membrane, { finish: 'smooth', tex: 'skin', shade: 0.6, jitter: 0 });
  const wrist: Vec3 = [0.4 * s * span, 0.56 * span, 0];
  kit.add(tube([[0, 0, 0], [0.22 * s * span, 0.34 * span, 0.03], wrist], 0.034, 8), bone, { finish: 'smooth', tex: 'leather' });
  for (const [x, y] of [[1, 0.42], [0.93, 0.08], [0.76, -0.16], [0.52, -0.36], [0.26, -0.34]] as const) {
    kit.add(horn([wrist, [((0.4 + x) / 2) * s * span, ((0.6 + y) / 2) * span + 0.05, 0.03], [x * s * span, y * span, 0]], 0.024), bone, { finish: 'smooth', tex: 'leather' });
  }
  kit.add(horn([wrist, [wrist[0] + s * 0.02, wrist[1] + 0.1, 0.03], [wrist[0] - s * 0.03, wrist[1] + 0.2, 0.06]], 0.024), BONE, { finish: 'smooth' });
}

/** Pierzaste skrzydło: lotki rozchodzą się z nadgarstka, nad nimi krótsze pokrywy. */
export function featherWing(kit: Kit, s: number, span: number, color: string, tip: string): void {
  const wrist: Vec3 = [s * 0.34 * span, 0.4 * span, 0];
  const feather = (from: Vec3, angle: number, length: number, width: number, tone: string, z: number) => {
    const outline: [number, number][] = [[-width * 0.4, 0], [width * 0.4, 0], [width, length * 0.55], [width * 0.7, length * 0.88], [0, length], [-width * 0.8, length * 0.8], [-width, length * 0.5]];
    kit.add(plate(outline, 0.01), tone, { at: [from[0], from[1], z], rot: [0, s * 0.05, -s * angle], finish: 'smooth', tex: 'fur', shade: 0.25, jitter: 0.14 });
  };
  for (let i = 0; i < 10; i++) {
    const k = i / 9;
    feather([wrist[0] - s * k * 0.03, wrist[1], 0], 0.62 + k * 2.15, span * (0.82 - k * 0.2 - (1 - k) ** 3 * 0.1), 0.055 * span, i % 3 ? color : tip, -0.03 + i * 0.004);
  }
  for (let i = 0; i < 7; i++) {
    const k = i / 6;
    const from: Vec3 = [wrist[0] * (1 - k * 0.92), wrist[1] * (1 - k * 0.86), 0];
    feather(from, 2.86 + k * 0.1, span * (0.62 - k * 0.22), 0.055 * span, i % 2 ? color : tip, 0.012 + i * 0.003);
    feather(from, 2.7 + k * 0.2, span * (0.33 - k * 0.1), 0.05 * span, color, 0.034 + i * 0.002);
  }
  for (let i = 0; i < 6; i++) feather(wrist, 0.75 + i * 0.38, span * 0.36, 0.045 * span, color, 0.03 + i * 0.002);
  kit.add(tube([[0, 0, 0.03], [wrist[0] * 0.45, wrist[1] * 0.72, 0.06], [wrist[0], wrist[1], 0.05]], 0.032 * span, 10), color, { finish: 'smooth' });
}
