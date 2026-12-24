import * as THREE from 'three';
import type { UnitSpecies } from '../../../shared/protocol.ts';
import { type Kit, type Vec3, ball, box, cone, cyl, horn, lathe, plate, ring, rock, tube } from '../kit.ts';
import { BONE, DARK_IRON, IRON, LEATHER, TARNISH, arm, cloak, drape, embers, hood, leg, pauldron, rag, skull, sword, wing } from './anatomy.ts';
import { Rig } from './rig.ts';

function eye(cloth: string): Rig {
  const rig = new Rig(11, { height: 1.75, scale: 1.25, hover: 0.55, lunges: true, stiff: true, hip: 0.8 });
  const flesh = '#33211f';
  const pale = '#4d3530';
  rig.skins = { [flesh]: 'skin', [pale]: 'skin', '#8a7450': 'skin' };
  rig.part('body', [0, 0, 0], (k) => {
    k.add(ball(0.5, 28), flesh, { at: [0, 0.8, 0], finish: 'smooth', shade: 0.5 });
    // Guzy i kolce na grzbiecie.
    for (let i = 0; i < 46; i++) {
      const y = 1 - (i / 45) * 1.75;
      const a = i * 2.4;
      const r = Math.sqrt(Math.max(1 - y * y, 0));
      const n = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      if (n.z > 0.35 && Math.abs(n.y) < 0.75) continue;
      const base = n.clone().multiplyScalar(0.47);
      const tip = n.clone().multiplyScalar(0.62 + k.random() * 0.12);
      k.add(horn([[base.x, 0.8 + base.y, base.z], [(base.x + tip.x) / 2, 0.83 + (base.y + tip.y) / 2, (base.z + tip.z) / 2], [tip.x, 0.86 + tip.y, tip.z]], 0.045), i % 3 ? pale : BONE, { finish: 'smooth' });
    }
    // Przekrwione oko w ciężkich powiekach.
    k.add(ball(0.29, 24), '#8a7450', { at: [0, 0.9, 0.29], finish: 'smooth', shade: 0.5 });
    k.add(new THREE.SphereGeometry(0.292, 22, 10, 0, 6.29, 0, 0.62), '#c25a12', { at: [0, 0.9, 0.292], rot: [Math.PI / 2, 0, 0], finish: 'glow', power: 0.85 });
    k.add(new THREE.SphereGeometry(0.295, 22, 8, 0, 6.29, 0, 0.36), '#f0a030', { at: [0, 0.9, 0.293], rot: [Math.PI / 2, 0, 0], finish: 'glow', power: 1.1 });
    k.add(ball(0.1, 14), '#040303', { at: [0, 0.9, 0.555], scale: [0.24, 1.25, 0.34], finish: 'smooth', shade: 0 });
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7;
      k.add(horn([[Math.cos(a) * 0.27, 0.9 + Math.sin(a) * 0.27, 0.39], [Math.cos(a + 0.15) * 0.22, 0.9 + Math.sin(a + 0.15) * 0.22, 0.485], [Math.cos(a) * 0.17, 0.9 + Math.sin(a) * 0.17, 0.53]], 0.009), '#6e1a10', { finish: 'smooth' });
    }
    k.add(new THREE.SphereGeometry(0.335, 24, 8, 0, 6.29, 0, 1.12), flesh, { at: [0, 0.91, 0.27], rot: [0.42, 0, 0], finish: 'smooth', shade: 0.2 });
    k.add(new THREE.SphereGeometry(0.33, 24, 6, 0, 6.29, 0, 0.85), flesh, { at: [0, 0.88, 0.27], rot: [Math.PI - 0.42, 0, 0], finish: 'smooth', shade: 0.2 });
    // Paszcza.
    k.add(new THREE.SphereGeometry(0.3, 18, 8), '#0a0504', { at: [0, 0.52, 0.24], scale: [1.05, 0.34, 0.75], finish: 'smooth', shade: 0 });
    for (let i = -5; i <= 5; i++) {
      const x = i * 0.052;
      const z = 0.45 - Math.abs(i) * 0.012 - x * x * 0.5;
      k.add(cone(0.021, 0.13 - Math.abs(i % 2) * 0.035, 5), BONE, { at: [x, 0.565, z], rot: [Math.PI + 0.2, 0, 0], finish: 'smooth' });
      k.add(cone(0.019, 0.11 - Math.abs((i + 1) % 2) * 0.03, 5), BONE, { at: [x + 0.024, 0.465, z - 0.012], rot: [-0.15, 0, 0], finish: 'smooth' });
    }
  });
  // Czułki zakończone żarzącymi się źrenicami rozglądają się osobno od wielkiego oka.
  rig.part('head', [0, 1.1, -0.12], (k) => {
    for (let i = 0; i < 9; i++) {
      const a = -1.35 + (i / 8) * 2.7;
      const h = 0.36 + Math.cos(a) * 0.3 + (i % 2) * 0.1;
      const tip: Vec3 = [Math.sin(a) * 0.8, 0.06 + h * 0.8, -0.08 + (i % 3) * 0.16];
      k.add(tube([[Math.sin(a) * 0.36, 0, 0], [Math.sin(a) * 0.66, 0.08 + h * 0.2, -0.14], [Math.sin(a) * 0.62, 0.06 + h * 0.55, -0.08], tip], 0.028, 12), pale, { finish: 'smooth' });
      k.add(ball(0.05, 10), flesh, { at: tip, finish: 'smooth' });
      k.add(ball(0.024, 8), '#ff5a1a', { at: [tip[0], tip[1], tip[2] + 0.036], finish: 'glow', power: 2.4 });
    }
  });
  rig.part('body', [0, 0, 0], (k) => {
    // Kajdany w barwie sesji.
    k.add(ring(0.51, 0.03, 34), DARK_IRON, { at: [0, 0.8, -0.14], finish: 'metal' });
    for (const s of [-1, 1]) k.add(rag(0.2, 0.75, s + 2), cloth, { finish: 'smooth', at: [s * 0.46, 0.84, -0.16], rot: [0.1, s * 0.6, s * 0.12], shade: 0.6 });
  });
  rig.trailing([0, 0.36, -0.04], [[0, 0.05, 0], [0, -0.2, 0], [0, -0.42, 0], [0, -0.62, 0], [0, -0.82, 0]], (k) => {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * 0.2, Math.sin(a) * 0.17];
      k.add(horn([[x, 0.05, z], [x * 1.7, -0.22, z * 1.5], [x * 1.1, -0.5, z * 1.9], [x * 1.9, -0.8 + (i % 3) * 0.14, z * 1.3]], 0.05), i % 2 ? flesh : pale, { finish: 'smooth', shade: 0.4 });
    }
  });
  return rig;
}

function golem(cloth: string): Rig {
  const rig = new Rig(12, { height: 2.15, scale: 1.3, arm: 1, boulders: true, twoFisted: true, heavy: true, rest: { body: [0.08, 0, 0], armL: [-0.16, 0, 0.12], armR: [-0.16, 0, -0.12] } });
  const stone = '#48464a';
  const dark = '#343338';
  const core = '#ff6a1c';
  rig.skins = { '#2f3620': 'fur' };
  const boulders = (k: Kit, list: [number, number, number, number][]) => list.forEach(([x, y, z, r], i) =>
    k.add(rock(r, i % 2), i % 3 ? stone : dark, { at: [x, y, z], rot: [i * 1.3, i * 0.7, i], scale: [1.08, 0.92, 1], jitter: 0.12 }));
  for (const s of [-1, 1]) {
    rig.part(s > 0 ? 'legL' : 'legR', [s * 0.26, 0.78, 0], (k) => {
      boulders(k, [[0, -0.1, 0, 0.2], [s * 0.02, -0.3, 0.03, 0.17], [0, -0.5, 0, 0.19]]);
      k.add(box(0.36, 0.18, 0.46), dark, { at: [0, -0.68, 0.05], rot: [0, s * 0.12, 0] });
    });
  }
  rig.part('body', [0, 0, 0], (k) => {
    boulders(k, [
      [0, 0.86, 0, 0.27], [-0.17, 1, 0.05, 0.22], [0.18, 1.02, 0.03, 0.23], [0, 1.22, -0.04, 0.34], [-0.3, 1.38, 0.05, 0.3], [0.31, 1.37, 0.05, 0.3],
      [0, 1.5, -0.14, 0.33], [-0.52, 1.58, -0.02, 0.29], [0.53, 1.6, -0.02, 0.3], [-0.24, 1.62, -0.14, 0.27], [0.25, 1.64, -0.14, 0.26], [0, 1.4, 0.2, 0.2],
    ]);
    // Żar w szczelinach.
    for (const [x, y, z, r, l] of [[0.02, 1.27, 0.31, 0.5, 0.26], [-0.13, 1.2, 0.29, -0.8, 0.2], [0.15, 1.17, 0.28, 1.1, 0.18], [0.05, 1.08, 0.27, -0.3, 0.16], [-0.42, 1.36, 0.27, 0.9, 0.18], [0.45, 1.34, 0.27, -0.9, 0.18]] as const) {
      k.add(box(0.024, l, 0.05), core, { at: [x, y, z], rot: [0, 0, r], finish: 'glow', power: 1.9 });
    }
    // Wbite włócznie i resztki sztandaru.
    k.add(cyl(0.016, 0.016, 1.1, 5), '#2c2119', { at: [-0.42, 1.95, -0.22], rot: [-0.45, 0, 0.35] });
    k.add(cyl(0.016, 0.016, 0.85, 5), '#2c2119', { at: [0.2, 1.95, -0.32], rot: [-0.7, 0, -0.2] });
    k.add(rag(0.42, 0.72, 2), cloth, { finish: 'smooth', at: [0, 0.92, 0.26], rot: [-0.05, 0, 0], shade: 0.6 });
    for (let i = 0; i < 13; i++) k.add(ring(0.042, 0.012, 8), IRON, { at: [-0.34 + i * 0.056, 0.96 - Math.sin((i / 12) * Math.PI) * 0.05, 0.27], rot: [0, (i % 2) * 1.5, 0], finish: 'metal' });
    for (let i = 0; i < 7; i++) k.add(ball(0.12, 8), '#2f3620', { at: [(i - 3) * 0.17, 1.8 - Math.abs(i - 3) * 0.02, -0.12], scale: [1.2, 0.35, 1.1], finish: 'smooth' });
  });
  rig.part('head', [0, 1.6, 0.2], (k) => {
    boulders(k, [[0, 0.1, 0, 0.165], [0, 0.2, -0.04, 0.13]]);
    k.add(box(0.27, 0.06, 0.12), dark, { at: [0, 0.155, 0.12], rot: [0.2, 0, 0.04] });
    k.add(box(0.2, 0.1, 0.12), stone, { at: [0, 0.0, 0.1] });
    embers(k, 0.105, 0.155, 0.06, core, 0.022);
  });
  for (const s of [-1, 1]) {
    rig.part(s > 0 ? 'armL' : 'armR', [s * 0.62, 1.52, 0], (k) => {
      boulders(k, [[s * 0.04, -0.16, 0, 0.21], [s * 0.05, -0.38, 0.02, 0.18], [s * 0.03, -0.62, 0.03, 0.24], [0, -0.86, 0.05, 0.27], [s * 0.12, -1, 0.12, 0.14], [-s * 0.1, -1, 0.14, 0.13]]);
      k.add(box(0.026, 0.2, 0.05), core, { at: [s * 0.03, -0.72, 0.27], rot: [0, 0, 0.6], finish: 'glow', power: 1.7 });
      k.add(ring(0.21, 0.035, 18), DARK_IRON, { at: [s * 0.04, -0.49, 0.02], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
    });
  }
  return rig;
}

/** Wiwerna: długa szyja, kolczasty grzbiet, skrzydła zamiast przednich łap. */
function dragon(cloth: string): Rig {
  const rig = new Rig(13, { height: 2.05, scale: 1.3, hover: 0.35, lunges: true, hip: 0.8, flap: [6.5, 0.42], rest: { wingL: [0.1, 0.3, 0.12], wingR: [0.1, -0.3, -0.12] } });
  const scale = '#28322c';
  const belly = '#594c37';
  rig.skins = { [scale]: 'scales', [belly]: 'leather', '#14181a': 'bone' };
  const spine: Vec3[] = [[0, 0.72, -0.42], [0, 0.95, -0.12], [0, 1.18, 0.1], [0, 1.46, 0.08], [0, 1.66, 0.18]];
  rig.part('body', [0, 0, 0], (k) => {
    k.add(ball(0.26, 20), scale, { at: [0, 0.86, -0.14], scale: [0.95, 0.95, 1.5], rot: [-0.55, 0, 0], finish: 'smooth', shade: 0.5 });
    k.add(ball(0.21, 18), belly, { at: [0, 0.86, -0.02], scale: [0.85, 1.25, 0.85], rot: [-0.4, 0, 0], finish: 'smooth', shade: 0.5 });
    k.add(tube([[0, 0.95, 0], [0, 1.2, 0.12], [0, 1.44, 0.09], [0, 1.64, 0.15]], 0.095, 14), scale, { finish: 'smooth' });
    for (let i = 0; i < 9; i++) k.add(box(0.13 - i * 0.005, 0.035, 0.05), belly, { at: [0, 0.98 + i * 0.07, 0.115 + Math.sin(i * 0.42) * 0.1], rot: [0.4 - i * 0.05, 0, 0], shade: 0.5 });
    // Kolce od karku po ogon.
    const curve = new THREE.CatmullRomCurve3(spine.map((v) => new THREE.Vector3(...v)));
    for (let i = 0; i < 15; i++) {
      const p = curve.getPoint(i / 14);
      k.add(plate([[-0.03, 0], [0.04, 0], [-0.05, 0.13 + Math.sin(i * 0.4) * 0.05]], 0.012), '#14181a', { at: [0, p.y + 0.06, p.z - 0.1], rot: [-0.9 + i * 0.03, Math.PI / 2, 0] });
    }
    for (const s of [-1, 1]) {
      k.add(horn([[s * 0.13, 0.78, -0.2], [s * 0.2, 0.55, -0.02], [s * 0.17, 0.33, -0.18]], 0.12), scale, { finish: 'smooth' });
      k.add(cyl(0.032, 0.028, 0.25, 8), scale, { at: [s * 0.17, 0.22, -0.13], rot: [-0.35, 0, 0], finish: 'smooth' });
      for (const o of [-0.045, 0, 0.045]) k.add(horn([[s * 0.17 + o * 0.4, 0.11, -0.09], [s * 0.17 + o, 0.08, 0.01], [s * 0.17 + o * 1.3, 0, 0.05]], 0.022), BONE, { finish: 'smooth' });
    }
    // Obroża z łańcuchem i strzępem chorągwi.
    k.add(ring(0.108, 0.024, 20), DARK_IRON, { at: [0, 1.3, 0.115], rot: [Math.PI / 2 - 0.1, 0, 0], finish: 'metal' });
    for (let i = 0; i < 6; i++) k.add(cone(0.016, 0.07, 4), IRON, { at: [Math.cos(i * 1.05) * 0.14, 1.3, 0.115 + Math.sin(i * 1.05) * 0.14], rot: [Math.sin(i * 1.05) * 1.5, 0, -Math.cos(i * 1.05) * 1.5], finish: 'metal' });
    k.add(rag(0.26, 0.66, 3), cloth, { finish: 'smooth', at: [0, 1.27, 0.235], rot: [-0.2, 0, 0], shade: 0.6 });
  });
  rig.part('head', [0, 1.66, 0.16], (k) => {
    k.add(ball(0.105, 14), scale, { at: [0, 0.03, 0.03], scale: [0.95, 0.85, 1.2], finish: 'smooth', shade: 0.3 });
    // Klinowaty pysk z rozwartą szczęką.
    k.add(cyl(0.035, 0.088, 0.3, 8), scale, { at: [0, 0.022, 0.2], rot: [Math.PI / 2 + 0.08, 0, 0], scale: [1, 1, 0.66], finish: 'smooth' });
    k.add(cyl(0.024, 0.07, 0.27, 8), belly, { at: [0, -0.075, 0.16], rot: [Math.PI / 2 + 0.38, 0, 0], scale: [1, 1, 0.5], finish: 'smooth' });
    k.add(box(0.07, 0.03, 0.2), '#3f0d08', { at: [0, -0.03, 0.17], rot: [0.2, 0, 0], shade: 0 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) k.add(cone(0.01, 0.05 - i * 0.004, 4), BONE, { at: [s * (0.032 + i * 0.008), -0.018, 0.33 - i * 0.05], rot: [Math.PI, 0, 0] });
      k.add(box(0.03, 0.022, 0.12), '#1a211d', { at: [s * 0.055, 0.092, 0.1], rot: [0.12, s * -0.2, s * 0.5] });
      k.add(horn([[s * 0.06, 0.08, -0.03], [s * 0.12, 0.17, -0.18], [s * 0.1, 0.17, -0.4]], 0.036), BONE, { finish: 'smooth', shade: 0.3 });
      k.add(horn([[s * 0.09, 0.03, -0.04], [s * 0.17, 0.04, -0.14], [s * 0.18, 0.0, -0.26]], 0.024), BONE, { finish: 'smooth', shade: 0.3 });
      k.add(horn([[s * 0.075, -0.05, 0.02], [s * 0.12, -0.09, -0.06], [s * 0.12, -0.1, -0.15]], 0.02), '#14181a', { finish: 'smooth' });
    }
    embers(k, 0.062, 0.125, 0.066, '#ffb224', 0.014);
  });
  for (const s of [-1, 1]) rig.part(s > 0 ? 'wingL' : 'wingR', [s * 0.13, 1.06, -0.2], (k) => wing(k, s, 1.65, '#3a1d18', scale));
  rig.trailing([0, 0.72, -0.42], [[0, 0.04, 0.12], [0.02, -0.1, -0.12], [-0.02, -0.26, -0.45], [-0.11, -0.34, -0.8], [0.12, -0.17, -1.24]], (k) => {
    k.add(horn([[0, 0.04, 0.12], [0.04, -0.2, -0.28], [-0.12, -0.36, -0.72], [0.1, -0.24, -1.15]], 0.15), scale, { finish: 'smooth' });
    const ridge = new THREE.CatmullRomCurve3([[0, 0.04, 0.12], [0.04, -0.2, -0.28], [-0.12, -0.36, -0.72], [0.1, -0.24, -1.15]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    for (let i = 0; i < 6; i++) {
      const p = ridge.getPointAt(0.2 + i * 0.12);
      k.add(plate([[-0.025, 0], [0.03, 0], [-0.04, 0.1]], 0.012), '#14181a', { at: [p.x, p.y + 0.11 - i * 0.015, p.z], rot: [-0.9, Math.PI / 2, 0] });
    }
    k.add(horn([[0.1, -0.24, -1.08], [0.13, -0.17, -1.24], [0.12, -0.04, -1.36]], 0.045), BONE, { finish: 'smooth' });
  });
  return rig;
}

function imp(cloth: string): Rig {
  const rig = new Rig(14, { height: 1.95, scale: 1.32, hover: 0.25, thrust: true, carry: -0.35, march: -0.15, hip: 0.84, rest: { body: [0.24, 0, 0], armL: [-0.55, 0, 0.32], armR: [-0.6, 0, -0.28], wingL: [0, 0.42, 0.1], wingR: [0, -0.42, -0.1] } });
  const stone = '#3c3f45';
  const dark = '#2a2c31';
  rig.skins = { [stone]: 'stone', [dark]: 'stone', '#17181b': 'stone' };
  rig.part('body', [0, 0, 0], (k) => {
    k.add(lathe([[0.02, 0.78], [0.13, 0.8], [0.12, 0.92], [0.18, 1.12], [0.23, 1.3], [0.18, 1.42], [0.02, 1.46]], 18), stone, { scale: [1.15, 1, 0.78], finish: 'smooth', shade: 0.4 });
    for (let i = 0; i < 4; i++) k.add(ring(0.165 + i * 0.012, 0.011, 18, Math.PI), dark, { at: [0, 1 + i * 0.085, 0.02], rot: [Math.PI / 2, 0, 0], scale: [1.15, 0.8, 1], finish: 'smooth' });
    for (let i = 0; i < 6; i++) k.add(cone(0.026, 0.12, 4), dark, { at: [0, 0.92 + i * 0.09, -0.16 - Math.sin(i * 0.6) * 0.035], rot: [-1.2, 0, 0] });
    for (const s of [-1, 1]) {
      // Podkurczone, szponiaste nogi.
      k.add(horn([[s * 0.08, 0.84, 0], [s * 0.17, 0.68, 0.24], [s * 0.13, 0.52, 0.22]], 0.088), stone, { finish: 'smooth' });
      k.add(cyl(0.042, 0.03, 0.34, 8), dark, { at: [s * 0.13, 0.38, 0.11], rot: [0.62, 0, 0], finish: 'smooth' });
      for (const o of [-0.04, 0, 0.04]) k.add(horn([[s * 0.13 + o * 0.4, 0.23, 0], [s * 0.13 + o, 0.17, 0.09], [s * 0.13 + o * 1.3, 0.08, 0.12]], 0.02), '#17181b', { finish: 'smooth' });
    }
    k.add(ring(0.14, 0.024, 20), DARK_IRON, { at: [0, 0.84, 0], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
    k.add(rag(0.17, 0.5, 2), cloth, { finish: 'smooth', at: [0, 0.83, 0.12], rot: [-0.25, 0, 0], shade: 0.6 });
    k.add(rag(0.2, 0.44, 5), cloth, { finish: 'smooth', at: [0, 0.83, -0.12], rot: [0.15, 0, 0], shade: 0.6 });
    k.add(ring(0.12, 0.022, 18), DARK_IRON, { at: [0, 1.42, 0.03], rot: [Math.PI / 2 + 0.2, 0, 0], finish: 'metal' });
  });
  rig.part('head', [0, 1.42, 0.08], (k) => {
    k.add(ball(0.105, 14), stone, { at: [0, 0.08, 0], scale: [0.92, 1, 1.12], finish: 'smooth', shade: 0.3 });
    k.add(cyl(0.042, 0.072, 0.12, 8), stone, { at: [0, 0.035, 0.12], rot: [Math.PI / 2 + 0.15, 0, 0], finish: 'smooth' });
    k.add(box(0.075, 0.022, 0.09), '#0b0808', { at: [0, -0.005, 0.12], shade: 0 });
    k.add(box(0.08, 0.026, 0.1), dark, { at: [0, -0.04, 0.1], rot: [0.25, 0, 0] });
    for (const s of [-1, 1]) {
      k.add(box(0.08, 0.026, 0.05), dark, { at: [s * 0.05, 0.112, 0.095], rot: [0.2, 0, s * 0.45] });
      k.add(horn([[s * 0.055, 0.14, 0], [s * 0.14, 0.28, -0.06], [s * 0.12, 0.44, -0.2]], 0.034), '#17181b', { finish: 'smooth' });
      k.add(plate([[0, -0.02], [s * 0.2, 0.09], [s * 0.05, 0.05]], 0.012), stone, { at: [s * 0.09, 0.08, -0.03] });
      for (const [x, h] of [[0.03, 0.05], [0.014, 0.03]] as const) k.add(cone(0.008, h, 4), BONE, { at: [s * x, 0.005, 0.172], rot: [Math.PI, 0, 0] });
    }
    embers(k, 0.086, 0.108, 0.043, '#ff4f16', 0.012);
  });
  const limb = { upper: stone, lower: dark, hand: '#17181b', bulk: 1.05 };
  const claws = (k: Kit) => { for (const o of [-0.022, 0, 0.022]) k.add(horn([[o, -0.7, 0.03], [o * 1.6, -0.78, 0.06], [o * 1.8, -0.84, 0.03]], 0.013), '#17181b', { finish: 'smooth' }); };
  rig.part('armL', [0.23, 1.33, 0], (k) => { arm(k, 0.7, limb); claws(k); });
  rig.part('armR', [-0.23, 1.33, 0], (k) => arm(k, 0.7, limb));
  rig.hold('R', (k) => {
    k.add(cyl(0.015, 0.018, 1.6, 7), '#1d1613', { at: [0, -0.68, 0.32], rot: [Math.PI / 2, 0, 0] });
    for (const x of [-0.1, 0, 0.1]) k.add(plate([[-0.016, 0], [0.016, 0], [0.024, x ? 0.16 : 0.22], [0, x ? 0.28 : 0.4], [-0.024, x ? 0.16 : 0.22]], 0.012), IRON, { at: [x, -0.68, 1.12], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
    k.add(box(0.23, 0.026, 0.03), DARK_IRON, { at: [0, -0.68, 1.12], finish: 'metal' });
  });
  for (const s of [-1, 1]) rig.part(s > 0 ? 'wingL' : 'wingR', [s * 0.1, 1.28, -0.15], (k) => wing(k, s, 1.35, '#25262b', dark));
  rig.trailing([0, 0.84, -0.1], [[0, 0, 0], [0.02, -0.17, -0.16], [0.07, -0.27, -0.38], [0.13, -0.28, -0.6], [0.04, -0.1, -0.82]], (k) => {
    k.add(horn([[0, 0, 0], [0.02, -0.22, -0.24], [0.14, -0.3, -0.56], [0.04, -0.1, -0.82]], 0.045), dark, { finish: 'smooth' });
    k.add(plate([[0, 0.12], [0.05, 0], [0, 0.02], [-0.05, 0]], 0.012), '#17181b', { at: [0.04, -0.1, -0.82], rot: [-0.7, 0, 0] });
  });
  return rig;
}

function treant(cloth: string): Rig {
  const rig = new Rig(15, { height: 2.65, scale: 1.3, arm: 1, twoFisted: true, heavy: true, rest: { body: [0.05, 0, 0], armL: [-0.2, 0, 0.22], armR: [-0.25, 0, -0.22] } });
  const bark = '#33291f';
  const pale = '#453829';
  rig.skins = { [bark]: 'bark', [pale]: 'bark', '#2b3320': 'fur', '#3a3f24': 'fur' };
  for (const s of [-1, 1]) {
    rig.part(s > 0 ? 'legL' : 'legR', [s * 0.17, 0.75, 0], (k) => {
      for (let i = 0; i < 4; i++) {
        const a = i * 1.57;
        k.add(tube([[Math.cos(a) * 0.07, 0.05, Math.sin(a) * 0.07], [Math.cos(a + 0.8) * 0.085, -0.32, Math.sin(a + 0.8) * 0.085], [Math.cos(a + 1.5) * 0.09, -0.66, Math.sin(a + 1.5) * 0.09]], 0.07, 10), i % 2 ? bark : pale, { jitter: 0.12 });
      }
      for (let i = 0; i < 6; i++) k.add(horn([[0, -0.62, 0], [Math.cos(i * 1.05) * 0.18, -0.68, Math.sin(i * 1.05) * 0.18], [Math.cos(i * 1.05 + 0.3) * 0.36, -0.75, Math.sin(i * 1.05 + 0.3) * 0.36]], 0.055), bark);
    });
  }
  rig.part('body', [0, 0, 0], (k) => {
    // Tułów spleciony z korzeni.
    k.add(cyl(0.2, 0.2, 1, 9), '#14100c', { at: [0, 1.25, 0], shade: 0 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = 0.2;
      k.add(tube([[Math.cos(a) * r * 1.1, 0.7, Math.sin(a) * r], [Math.cos(a + 0.45) * r * 0.95, 1.1, Math.sin(a + 0.45) * r * 0.9], [Math.cos(a + 0.8) * r * 1.35, 1.5, Math.sin(a + 0.8) * r * 1.1], [Math.cos(a + 1.1) * r * 0.8, 1.86, Math.sin(a + 1.1) * r * 0.75]], 0.082, 14), i % 2 ? bark : pale, { jitter: 0.14 });
    }
    for (let i = 0; i < 7; i++) k.add(horn([[Math.sin(i * 2.1) * 0.22, 1.02 + i * 0.09, -0.17], [Math.sin(i * 2.1) * 0.3, 1.12 + i * 0.1, -0.32], [Math.sin(i * 2.1) * 0.24, 1.3 + i * 0.1, -0.46]], 0.032), bark);
    k.add(ring(0.27, 0.03, 24), LEATHER, { at: [0, 0.94, 0], rot: [Math.PI / 2 + 0.08, 0, 0], finish: 'smooth' });
    k.add(rag(0.24, 0.62, 3), cloth, { finish: 'smooth', at: [0.05, 0.94, 0.26], rot: [-0.06, 0, 0], shade: 0.6 });
    skull(k, [-0.17, 0.86, 0.24], 0.55);
    skull(k, [0.22, 0.83, 0.2], 0.48);
    for (let i = 0; i < 8; i++) k.add(ball(0.08, 8), '#2b3320', { at: [Math.cos(i * 1.7) * 0.25, 1.05 + i * 0.1, Math.sin(i * 1.7) * 0.22], scale: [1, 1.5, 0.5], rot: [0, -i * 1.7 + 1.57, 0], finish: 'smooth' });
  });
  rig.part('head', [0, 1.84, 0.05], (k) => {
    k.add(cyl(0.12, 0.17, 0.34, 8), bark, { at: [0, 0.12, 0], jitter: 0.16 });
    // Wydrążona twarz: czarne oczodoły i pęknięcie ust.
    for (const s of [-1, 1]) {
      k.add(ball(0.045, 10), '#050403', { at: [s * 0.062, 0.15, 0.125], scale: [1, 1.35, 0.6], finish: 'smooth', shade: 0 });
      k.add(horn([[s * 0.01, 0.17, 0.16], [s * 0.08, 0.225, 0.15], [s * 0.17, 0.3, 0.06]], 0.032), pale);
    }
    embers(k, 0.142, 0.15, 0.062, '#c9e03a', 0.015);
    k.add(plate([[-0.075, 0.01], [-0.03, 0.035], [0, 0.01], [0.04, 0.035], [0.08, 0], [0.03, -0.055], [0, -0.03], [-0.04, -0.06]], 0.03), '#050403', { at: [0, 0.03, 0.155], shade: 0 });
    for (let i = 0; i < 7; i++) k.add(horn([[(i - 3) * 0.028, -0.02, 0.14], [(i - 3) * 0.034, -0.16, 0.17], [(i - 3) * 0.026, -0.32 + Math.abs(i - 3) * 0.05, 0.14]], 0.02), '#3a3f24', { finish: 'smooth' });
    // Korona nagich gałęzi jak poroże.
    for (const s of [-1, 1]) {
      const main: Vec3[] = [[s * 0.07, 0.24, 0], [s * 0.26, 0.5, -0.02], [s * 0.36, 0.82, 0.04], [s * 0.62, 1.08, 0]];
      k.add(horn(main, 0.055), bark);
      for (const [from, to] of [[main[1]!, [s * 0.56, 0.62, 0.14]], [main[1]!, [s * 0.14, 0.86, -0.12]], [main[2]!, [s * 0.24, 1.16, 0.12]], [main[2]!, [s * 0.66, 0.86, -0.16]]] as [Vec3, Vec3][]) {
        k.add(horn([from, [(from[0] + to[0]) / 2 + s * 0.03, (from[1] + to[1]) / 2 - 0.03, (from[2] + to[2]) / 2], to], 0.03), bark);
      }
    }
    k.add(horn([[0, 0.26, -0.03], [0.04, 0.54, -0.1], [-0.05, 0.86, -0.08]], 0.045), bark);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      k.add(plate([[0, 0], [0.028, 0.035], [0, 0.09], [-0.028, 0.035]], 0.004), i % 3 ? '#4a3a1c' : '#5c2413', { at: [Math.cos(a) * (0.2 + k.random() * 0.36), 0.62 + k.random() * 0.45, Math.sin(a) * 0.14], rot: [i, i * 2, i * 3], shade: 0 });
    }
  });
  for (const s of [-1, 1]) {
    rig.part(s > 0 ? 'armL' : 'armR', [s * 0.27, 1.62, 0], (k) => {
      for (const o of [-1, 1]) k.add(tube([[0, 0.03, o * 0.03], [s * 0.13, -0.3, o * 0.05], [s * 0.1, -0.62, -o * 0.04], [s * 0.05, -0.98, o * 0.03]], 0.058, 14), o > 0 ? bark : pale, { jitter: 0.12 });
      for (let i = 0; i < 4; i++) k.add(horn([[s * 0.05, -0.95, 0.02], [s * 0.05 + (i - 1.5) * 0.07, -1.12, 0.06], [s * 0.05 + (i - 1.5) * 0.09, -1.34, 0.02 + (i % 2) * 0.08]], 0.032), bark);
      k.add(horn([[s * 0.13, -0.28, 0], [s * 0.27, -0.2, -0.04], [s * 0.36, 0.02, -0.06]], 0.034), bark);
    });
  }
  return rig;
}

function skeleton(cloth: string): Rig {
  const rig = new Rig(16, { height: 1.95, scale: 1.45, carry: 0.25, march: -0.9, rest: { body: [0.07, 0, 0], armL: [-0.55, 0, 0.14], armR: [-0.35, 0, -0.16] } });
  const bones = { upper: BONE, lower: BONE, hand: BONE, bulk: 0.52 };
  for (const s of [-1, 1]) {
    rig.part(s > 0 ? 'legL' : 'legR', [s * 0.09, 0.94, 0], (k) => {
      leg(k, 0.94, { ...bones, bulk: 0.5 });
      if (s > 0) k.add(cyl(0.062, 0.048, 0.3, 10), '#4a3626', { at: [0, -0.66, 0], finish: 'metal' });
      k.add(ball(0.045, 8), BONE, { at: [0, -0.45, 0.01], finish: 'smooth' });
    });
  }
  rig.part('body', [0, 0, 0], (k) => {
    k.add(ball(0.12, 12), BONE, { at: [0, 0.97, 0], scale: [1.2, 0.55, 0.8], finish: 'smooth' });
    for (let i = 0; i < 8; i++) k.add(ball(0.03, 8), BONE, { at: [0, 1.02 + i * 0.066, -0.025], finish: 'smooth' });
    [0.105, 0.13, 0.145, 0.15, 0.14, 0.115].forEach((r, i) => k.add(ring(r, 0.012, 20), BONE, { at: [0, 1.13 + i * 0.062, 0.01], rot: [Math.PI / 2 + 0.2, 0, 0], scale: [1.08, 0.76, 1], finish: 'smooth' }));
    k.add(box(0.032, 0.26, 0.018), BONE, { at: [0, 1.34, 0.118], rot: [-0.08, 0, 0], finish: 'smooth' });
    for (const s of [-1, 1]) k.add(horn([[0, 1.48, 0.06], [s * 0.1, 1.51, 0.05], [s * 0.21, 1.49, 0]], 0.022), BONE, { finish: 'smooth' });
    // Przeżarta rdzą zbroja na jednym boku.
    k.add(new THREE.SphereGeometry(0.19, 16, 10, 0.4, 1.9, 0.75, 1.35), '#4a3626', { at: [0, 1.32, 0.005], scale: [1.02, 1.15, 0.86], finish: 'metal', shade: 0.5 });
    pauldron(k, 1, [0.215, 1.5, 0], 0.95, '#4a3626', DARK_IRON, 1);
    k.add(ring(0.13, 0.024, 20), LEATHER, { at: [0, 0.99, 0], rot: [Math.PI / 2, 0, 0], scale: [1.1, 0.85, 1], finish: 'smooth' });
    k.add(rag(0.2, 0.56, 1), cloth, { finish: 'smooth', at: [0, 0.98, 0.115], rot: [-0.06, 0, 0], shade: 0.6 });
  });
  rig.part('head', [0, 1.55, 0.02], (k) => {
    skull(k, [0, 0, 0], 1);
    embers(k, 0.156, 0.108, 0.046, '#5fb4e8', 0.012);
    k.add(new THREE.SphereGeometry(0.125, 18, 8, 0, 6.29, 0, 1.4), '#4a3626', { at: [0, 0.19, -0.012], scale: [0.95, 1.08, 1.12], finish: 'metal', shade: 0.4 });
    k.add(ring(0.124, 0.012, 22), DARK_IRON, { at: [0, 0.212, -0.012], rot: [Math.PI / 2, 0, 0], scale: [0.95, 1.12, 1], finish: 'metal' });
    k.add(cone(0.02, 0.13, 5), DARK_IRON, { at: [0, 0.37, -0.01], finish: 'metal' });
    k.add(plate([[-0.012, 0.1], [0.012, 0.1], [0.012, -0.03], [-0.012, -0.03]], 0.014), DARK_IRON, { at: [0, 0.13, 0.13], finish: 'metal' });
  });
  rig.part('armL', [0.215, 1.47, 0], (k) => arm(k, 0.7, bones));
  rig.hold('L', (k) => {
    // Okrągła tarcza: deski, żelazna obręcz, umbo.
    const tilt = 0.5;
    for (let i = -2; i <= 2; i++) k.add(box(0.108, Math.sqrt(0.074 - (i * 0.108) ** 2) * 2, 0.025), i % 2 ? cloth : '#3a2a1d', { at: [0.05 + i * 0.108, -0.48, 0.1], rot: [tilt, 0, 0], jitter: 0.12 });
    k.add(ring(0.275, 0.019, 28), IRON, { at: [0.05, -0.48, 0.1], rot: [tilt, 0, 0], finish: 'metal' });
    k.add(ball(0.07, 12), IRON, { at: [0.05, -0.475, 0.125], scale: [1, 1, 0.75], finish: 'metal' });
  });
  rig.part('armR', [-0.215, 1.47, 0], (k) => arm(k, 0.7, bones));
  rig.hold('R', (k) => {
    sword(k, -0.68, 0.98, '#6b5a48', TARNISH, 0.036);
  });
  cloak(rig, 1.47, cloth, { width: 0.42, length: 1.05, tatter: 0.5 });
  return rig;
}

/** Cerber: trójgłowy ogar z żarem pod skórą. */
function hound(cloth: string): Rig {
  const rig = new Rig(17, { height: 1.5, scale: 1.45, lunges: true });
  const hide = '#211a1a';
  const flesh = '#35211e';
  const core = '#ff5a14';
  rig.skins = { [hide]: 'fur', [flesh]: 'skin' };
  const limb = (k: Kit, s: number, hind: boolean) => {
    // Udo, staw i podudzie zachodzą na siebie, żeby noga nie pękała w zgięciu.
    const [kneeY, kneeZ] = hind ? [-0.36, 0.08] : [-0.36, -0.04];
    const [hockY, hockZ] = hind ? [-0.55, -0.1] : [-0.56, 0.0];
    k.add(ball(hind ? 0.17 : 0.15, 14), hide, { at: [s * 0.01, -0.06, 0], scale: [0.8, 1.35, 1.05], finish: 'smooth' });
    k.add(tube([[0, -0.1, 0], [0, -0.24, kneeZ * 0.8], [0, kneeY, kneeZ]], 0.085, 10), hide, { finish: 'smooth' });
    k.add(ball(0.088, 10), hide, { at: [0, kneeY, kneeZ], finish: 'smooth' });
    k.add(tube([[0, kneeY, kneeZ], [0, hockY, hockZ], [0, -0.68, hind ? -0.04 : 0.02], [0, -0.78, 0.03]], 0.052, 12), flesh, { finish: 'smooth' });
    k.add(ball(0.058, 8), flesh, { at: [0, hockY, hockZ], finish: 'smooth' });
    k.add(ball(0.075, 10), hide, { at: [0, -0.77, 0.05], scale: [1, 0.55, 1.35], finish: 'smooth' });
    for (const o of [-0.04, 0, 0.04]) k.add(horn([[o, -0.76, 0.12], [o * 1.3, -0.77, 0.18], [o * 1.4, -0.82, 0.21]], 0.017), BONE, { finish: 'smooth' });
  };
  rig.part('legL', [0.2, 0.82, 0.32], (k) => limb(k, 1, false));
  rig.part('legR', [-0.2, 0.82, 0.32], (k) => limb(k, -1, false));
  rig.part('hindL', [0.17, 0.82, -0.5], (k) => limb(k, 1, true));
  rig.part('hindR', [-0.17, 0.82, -0.5], (k) => limb(k, -1, true));
  rig.part('body', [0, 0, 0], (k) => {
    k.add(ball(0.3, 20), hide, { at: [0, 0.92, 0.26], scale: [0.95, 1.08, 1.15], finish: 'smooth', shade: 0.5 });
    k.add(ball(0.235, 18), hide, { at: [0, 0.9, -0.46], scale: [0.95, 1, 1.1], finish: 'smooth', shade: 0.5 });
    k.add(tube([[0, 0.94, 0.3], [0, 0.98, -0.1], [0, 0.92, -0.5]], 0.2, 12), flesh, { finish: 'smooth', shade: 0.5 });
    // Żebra wystające spod skóry i żar między nimi.
    for (let i = 0; i < 5; i++) {
      const z = 0.08 - i * 0.095;
      k.add(ring(0.215 - i * 0.004, 0.018, 20), hide, { at: [0, 0.94, z], scale: [0.95, 1.08, 1], finish: 'smooth' });
      if (i) for (const s of [-1, 1]) k.add(box(0.012, 0.15, 0.022), core, { at: [s * 0.196, 0.92, z + 0.047], rot: [0, 0, s * 0.12], finish: 'glow', power: 1.7 });
    }
    // Grzebień kolców.
    for (let i = 0; i < 11; i++) k.add(horn([[0, 1.1, 0.34 - i * 0.09], [0, 1.24, 0.28 - i * 0.09], [0, 1.32 - Math.abs(i - 3) * 0.02, 0.17 - i * 0.09]], 0.03), '#0f0d0e', { finish: 'smooth' });
    k.add(rag(0.3, 0.5, 4), cloth, { finish: 'smooth', at: [0, 0.86, 0.6], rot: [-0.12, 0, 0], shade: 0.6 });
  });
  rig.part('head', [0, 1.06, 0.4], (k) => {
    for (const s of [-1, 0, 1]) {
      const [x, y, z, turn] = [s * 0.36, s ? 0.14 : 0.3, s ? 0.36 : 0.44, s * 0.42];
      const at = (px: number, py: number, pz: number): Vec3 => [x + px * Math.cos(turn) + pz * Math.sin(turn), y + py, z - px * Math.sin(turn) + pz * Math.cos(turn)];
      k.add(tube([[s * 0.1, -0.06, -0.02], [s * 0.26, s ? 0.04 : 0.12, 0.16], at(0, -0.02, -0.04)], 0.115, 10), hide, { finish: 'smooth' });
      k.add(ring(0.128, 0.024, 18), DARK_IRON, { at: [s * 0.23, s ? 0.03 : 0.11, 0.14], rot: [0.5, turn * 1.6, 0], finish: 'metal' });
      k.add(ball(0.115, 14), hide, { at: at(0, 0.03, 0.02), scale: [0.95, 0.9, 1.15], rot: [0, turn, 0], finish: 'smooth', shade: 0.3 });
      k.add(cyl(0.045, 0.08, 0.21, 8), hide, { at: at(0, 0.02, 0.18), rot: [Math.PI / 2 + 0.06, 0, -turn], finish: 'smooth' });
      k.add(box(0.075, 0.03, 0.19), flesh, { at: at(0, -0.08, 0.15), rot: [0.34, turn, 0], shade: 0.3 });
      k.add(ball(0.045, 8), core, { at: at(0, -0.03, 0.12), scale: [0.9, 0.55, 1.3], finish: 'glow', power: 2 });
      for (const e of [-1, 1]) {
        for (let i = 0; i < 4; i++) k.add(cone(0.01, 0.055 - i * 0.006, 4), BONE, { at: at(e * (0.034 + i * 0.006), -0.022, 0.265 - i * 0.045), rot: [Math.PI, 0, 0] });
        k.add(cone(0.01, 0.05, 4), BONE, { at: at(e * 0.028, -0.09, 0.235) });
        k.add(ball(0.014, 6), '#ffb02a', { at: at(e * 0.056, 0.07, 0.115), finish: 'glow', power: 3 });
        k.add(plate([[-0.04, 0], [0.04, 0], [e * 0.03, 0.17]], 0.014), hide, { at: at(e * 0.07, 0.1, -0.03), rot: [-0.45, turn, -e * 0.25] });
      }
    }
  });
  rig.trailing([0, 0.95, -0.66], [[0, 0, 0.06], [0.01, 0.03, -0.18], [-0.05, 0.14, -0.4], [-0.05, 0.33, -0.57], [0.05, 0.6, -0.6]], (k) => {
    k.add(horn([[0, 0, 0.06], [0.02, 0.05, -0.26], [-0.1, 0.24, -0.5], [0.04, 0.46, -0.62]], 0.065), hide, { finish: 'smooth' });
    k.add(horn([[0.03, 0.44, -0.61], [0.07, 0.54, -0.62], [0.05, 0.66, -0.55]], 0.03), core, { finish: 'glow', power: 1.8 });
  });
  return rig;
}

/** Upiór: pusty kaptur, strzępy całunu i latarnia z duszą. */
function wraith(cloth: string): Rig {
  const rig = new Rig(18, { height: 2.05, scale: 1.4, hover: 0.32, arm: 0.78, rest: { body: [0.12, 0, 0], armL: [-1.05, 0, 0.2], armR: [-0.8, 0, -0.26] } });
  const shroud = '#2c3536';
  const soul = '#7cc9e8';
  rig.part('body', [0, 0, 0], (k) => {
    k.add(drape([[0.3, 0.08], [0.27, 0.4], [0.21, 0.8], [0.18, 1.12], [0.24, 1.38], [0.12, 1.54]], { folds: 9, depth: 0.2, tatter: 0.62 }), shroud, { finish: 'smooth', shade: 0.7 });
    k.add(drape([[0.36, 0.42], [0.3, 0.72], [0.23, 1.06], [0.26, 1.36], [0.13, 1.55]], { folds: 6, depth: 0.22, tatter: 0.55, seed: 7 }), '#1d2526', { finish: 'smooth', shade: 0.6 });
    k.add(rag(0.16, 0.95, 5), cloth, { finish: 'smooth', at: [0, 1.4, 0.25], rot: [-0.04, 0, 0], shade: 0.6 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 15) * Math.PI - Math.PI / 2;
      k.add(ring(0.032, 0.009, 8), IRON, { at: [Math.sin(a) * 0.255, 1.22 - Math.cos(a) * 0.22, Math.cos(a) * 0.235 + 0.02], rot: [0, a + (i % 2) * 1.5, 0], finish: 'metal' });
    }
    // Pasma całunu odrywające się od sylwetki.
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7;
      k.add(horn([[Math.sin(a) * 0.24, 0.42, Math.cos(a) * 0.2], [Math.sin(a + 0.3) * 0.33, 0.1, Math.cos(a + 0.3) * 0.28 - 0.08], [Math.sin(a + 0.5) * 0.26, -0.18 - (i % 3) * 0.08, Math.cos(a) * 0.2 - 0.24]], 0.04), shroud, { finish: 'smooth' });
    }
  });
  rig.part('head', [0, 1.52, 0.05], (k) => {
    hood(k, shroud, 1.12);
    embers(k, 0.165, 0.158, 0.045, soul, 0.018);
  });
  for (const s of [-1, 1]) {
    rig.part(s > 0 ? 'armL' : 'armR', [s * 0.22, 1.42, 0.02], (k) => {
      arm(k, 0.78, { upper: '#6e7771', lower: '#6e7771', hand: '#6e7771', bulk: 0.55 });
      k.add(drape([[0.14, -0.62], [0.1, -0.4], [0.075, -0.18], [0.06, 0.02]], { folds: 5, depth: 0.2, tatter: 0.34, squash: 1.1, seed: s + 3 }), shroud, { finish: 'smooth', shade: 0.6 });
      for (let i = 0; i < 4; i++) k.add(horn([[(i - 1.5) * 0.018, -0.78, 0.03], [(i - 1.5) * 0.034, -0.9, 0.06], [(i - 1.5) * 0.03, -1.0, 0.0]], 0.011), '#8b928a', { finish: 'smooth' });
    });
    if (s > 0) rig.hold('L', (k) => {
      // Latarnia: oś w dół względem świata, bo ręka jest wyciągnięta do przodu.
      const hang: [number, number, number] = [1.0, 0, 0];
      const p = (d: number): Vec3 => [0, -0.84 - d * 0.5, 0.06 - d * 0.87];
      for (let i = 0; i < 3; i++) k.add(ring(0.024, 0.007, 8), IRON, { at: p(0.03 + i * 0.045), rot: [1, (i % 2) * 1.57, 0], finish: 'metal' });
      k.add(cone(0.1, 0.1, 6), DARK_IRON, { at: p(0.2), rot: hang, finish: 'metal' });
      k.add(ball(0.06, 10), soul, { at: p(0.33), scale: [1, 1, 1.3], finish: 'glow', power: 2.4 });
      for (let i = 0; i < 6; i++) {
        const c = p(0.33);
        k.add(cyl(0.008, 0.008, 0.2, 5), DARK_IRON, { at: [c[0] + Math.cos(i * 1.05) * 0.083, c[1] + Math.sin(i * 1.05) * 0.083 * 0.87, c[2] - Math.sin(i * 1.05) * 0.083 * 0.5], rot: hang, finish: 'metal' });
      }
      k.add(cyl(0.085, 0.1, 0.03, 6), DARK_IRON, { at: p(0.44), rot: hang, finish: 'metal' });
    });
  }
  return rig;
}

export const UNIT_BUILDERS: Record<UnitSpecies, (cloth: string) => Rig> = { eye, golem, dragon, imp, treant, skeleton, hound, wraith };
