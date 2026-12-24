import * as THREE from 'three';
import type { HeroSpecies } from '../../../shared/protocol.ts';
import { type Kit, ball, box, cone, cyl, gem, horn, lathe, plate, ring, tube } from '../kit.ts';
import { BONE, DARK_IRON, IRON, LEATHER, SKIN, TARNISH, arm, cloak, drape, embers, featherWing, hood, leg, pauldron, rag, skull, sword, wing } from './anatomy.ts';
import { Rig } from './rig.ts';

function mage(cloth: string): Rig {
  const rig = new Rig(1, { height: 2.05, scale: 1.52, staff: true, rest: { armL: [-0.35, 0, 0.16], armR: [-0.55, 0, -0.14] } });
  const robe = '#23242c';
  rig.skins = { '#a29d92': 'fur', '#87837a': 'fur' };
  rig.part('body', [0, 0, 0], (k) => {
    k.add(drape([[0.4, 0.01], [0.36, 0.25], [0.29, 0.6], [0.2, 0.96], [0.185, 1.08], [0.225, 1.3], [0.225, 1.44], [0.1, 1.56], [0.06, 1.6]], { folds: 10, depth: 0.12 }), robe, { finish: 'smooth', shade: 0.7 });
    // Wierzchnia szata rozcięta z przodu, stuła w barwie sesji.
    k.add(new THREE.CylinderGeometry(0.235, 0.41, 1.02, 30, 5, true, 0.42, Math.PI * 2 - 0.84), '#17171c', { at: [0, 0.6, -0.01], scale: [1, 1, 0.86], finish: 'smooth', shade: 0.6 });
    for (const s of [-1, 1]) k.add(rag(0.1, 1.2, s), cloth, { finish: 'smooth', at: [s * 0.085, 1.42, 0.2], rot: [-0.13, 0, s * 0.03], shade: 0.5 });
    k.add(ring(0.195, 0.022, 24), LEATHER, { at: [0, 1.03, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.86, 1], finish: 'smooth' });
    k.add(plate([[-0.04, 0.05], [0.04, 0.05], [0.05, 0], [0, -0.07], [-0.05, 0]], 0.02), TARNISH, { at: [0, 1.03, 0.185], finish: 'metal' });
    // Księga na łańcuchu, zwoje i sakwa u pasa.
    k.add(box(0.13, 0.18, 0.055), '#3a1a14', { at: [0.23, 0.83, 0.1], rot: [0, 0.9, 0.08] });
    k.add(box(0.12, 0.165, 0.062), '#7d735a', { at: [0.235, 0.83, 0.1], rot: [0, 0.9, 0.08] });
    for (const o of [0, 0.045]) k.add(cyl(0.02, 0.02, 0.2, 8), '#8a7d60', { at: [-0.22 - o, 0.9, 0.08 - o], rot: [0.3, 0, 0.25], finish: 'smooth' });
    // Mantla na barkach.
    k.add(drape([[0.31, 1.27], [0.29, 1.38], [0.2, 1.52], [0.09, 1.59]], { folds: 9, depth: 0.08, tatter: 0.05, squash: 0.78, seed: 4 }), cloth, { finish: 'smooth', shade: 0.55 });
    k.add(ring(0.12, 0.014, 20), TARNISH, { at: [0, 1.52, 0.05], rot: [1.25, 0, 0], finish: 'metal' });
    k.add(gem(0.03), '#3f8fd0', { at: [0, 1.45, 0.2], finish: 'glow', power: 1.8 });
  });
  rig.part('head', [0, 1.58, 0.02], (k) => {
    hood(k, '#1b1b21');
    k.add(ball(0.088, 14), SKIN, { at: [0, 0.13, 0.06], scale: [0.86, 1.15, 0.95], finish: 'smooth', shade: 0.6 });
    k.add(cone(0.018, 0.07, 5), SKIN, { at: [0, 0.125, 0.152], rot: [0.35, 0, 0], finish: 'smooth' });
    for (const s of [-1, 1]) {
      k.add(box(0.05, 0.014, 0.025), '#a29d92', { at: [s * 0.036, 0.167, 0.142], rot: [0, 0, s * 0.3] });
      k.add(horn([[s * 0.01, 0.078, 0.15], [s * 0.05, 0.05, 0.15], [s * 0.065, -0.1, 0.14]], 0.02), '#a29d92', { finish: 'smooth' });
    }
    embers(k, 0.142, 0.143, 0.036, '#8fc7f0', 0.009);
    // Siwa broda w kosmykach.
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 0.018;
      k.add(horn([[x, 0.06, 0.13], [x * 1.5, -0.12, 0.17], [x * 1.1 + Math.sin(i) * 0.015, -0.36 + Math.abs(i - 4) * 0.045, 0.16]], 0.028), i % 2 ? '#a29d92' : '#87837a', { finish: 'smooth', shade: 0.4 });
    }
  });
  const sleeve = (k: Kit) => {
    k.add(cyl(0.065, 0.06, 0.3, 12), robe, { at: [0, -0.14, 0], finish: 'smooth' });
    k.add(drape([[0.135, -0.66], [0.11, -0.52], [0.07, -0.3], [0.055, -0.2]], { folds: 5, depth: 0.12, tatter: 0.05, squash: 1.1 }), robe, { finish: 'smooth', shade: 0.5 });
    k.add(box(0.055, 0.1, 0.045), SKIN, { at: [0, -0.68, 0.02], finish: 'smooth' });
  };
  rig.part('armL', [0.21, 1.47, 0], sleeve);
  rig.part('armR', [-0.21, 1.47, 0], sleeve);
  rig.hold('R', (k) => {
    const tilt: [number, number, number] = [0.55, 0, 0];
    k.add(tube([[0, -1.62, -0.52], [0.015, -0.9, -0.12], [-0.01, -0.1, 0.36], [0, 0.42, 0.68]], 0.02, 14), '#2b1f16', { finish: 'smooth' });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      k.add(horn([[0, 0, 0], [Math.cos(a) * 0.12, 0.12, Math.sin(a) * 0.12], [Math.cos(a) * 0.05, 0.32, Math.sin(a) * 0.05]], 0.02), IRON, { at: [0, 0.42, 0.68], rot: tilt, finish: 'metal' });
    }
    k.add(gem(0.07), '#3f8fd0', { at: [0, 0.54, 0.755], rot: tilt, scale: [0.75, 1.7, 0.75], finish: 'glow', power: 2.4 });
  });
  cloak(rig, 1.5, cloth, { width: 0.5, length: 1.47 });
  return rig;
}

function smith(cloth: string): Rig {
  const rig = new Rig(2, { height: 1.55, scale: 1.55, arm: 0.58, close: true, carry: -0.55, march: -1.15, heavy: true, rest: { armL: [-0.2, 0, 0.22], armR: [-0.4, 0, -0.2] } });
  const beard = '#4a2415';
  rig.skins = { [beard]: 'fur', '#5d3019': 'fur', '#8f5f4b': 'skin' };
  for (const s of [-1, 1]) rig.part(s > 0 ? 'legL' : 'legR', [s * 0.14, 0.53, 0], (k) => leg(k, 0.53, { upper: LEATHER, lower: DARK_IRON, hand: DARK_IRON, bulk: 1.35, cop: IRON }));
  rig.part('body', [0, 0, 0], (k) => {
    k.add(lathe([[0.02, 0.44], [0.25, 0.46], [0.27, 0.62], [0.3, 0.84], [0.29, 1.02], [0.17, 1.14], [0.02, 1.16]], 22), '#3a332e', { scale: [1.05, 1, 0.8], finish: 'smooth', shade: 0.6 });
    // Fartuch kowalski nabity ćwiekami.
    k.add(new THREE.CylinderGeometry(0.29, 0.31, 0.5, 18, 1, true, -0.85, 1.7), LEATHER, { at: [0, 0.82, 0.012], scale: [1.06, 1, 0.84], finish: 'smooth', shade: 0.5 });
    k.add(rag(0.42, 0.42, 2), LEATHER, { finish: 'smooth', at: [0, 0.6, 0.265], rot: [-0.05, 0, 0], shade: 0.6 });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.add(ball(0.014, 6), IRON, { at: [s * (0.17 + i * 0.006), 0.62 + i * 0.11, 0.232 - i * 0.004], finish: 'metal' });
    k.add(ring(0.285, 0.035, 26), '#1c130e', { at: [0, 0.6, 0], rot: [Math.PI / 2, 0, 0], scale: [1.05, 0.84, 1], finish: 'smooth' });
    k.add(box(0.13, 0.11, 0.03), IRON, { at: [0, 0.6, 0.262], finish: 'metal' });
    k.add(rag(0.16, 0.44, 5), cloth, { finish: 'smooth', at: [0.2, 0.58, 0.19], rot: [0, 0.7, 0], shade: 0.5 });
    for (const o of [0, 0.035]) k.add(box(0.018, 0.36, 0.018), IRON, { at: [-0.26 - o, 0.46, 0.12], rot: [0.1, 0, 0.1 - o * 4], finish: 'metal' });
    for (const s of [-1, 1]) pauldron(k, s, [s * 0.31, 1.08, 0], 1.12, DARK_IRON, TARNISH);
    k.add(drape([[0.29, 1.0], [0.22, 1.12], [0.12, 1.17]], { folds: 13, depth: 0.1, tatter: 0.04 }), '#30271f', { finish: 'smooth' });
  });
  rig.part('head', [0, 1.12, 0.05], (k) => {
    k.add(ball(0.13, 16), SKIN, { at: [0, 0.12, 0], scale: [1, 1.05, 1], finish: 'smooth', shade: 0.5 });
    k.add(ball(0.036, 10), '#8f5f4b', { at: [0, 0.095, 0.135], scale: [1, 0.9, 1.1], finish: 'smooth' });
    // Hełm z nosalem, policzkami i grzebieniem.
    k.add(new THREE.SphereGeometry(0.15, 18, 9, 0, 6.29, 0, 1.52), IRON, { at: [0, 0.145, -0.005], scale: [1, 1.12, 1.05], finish: 'metal', shade: 0.4 });
    k.add(ring(0.152, 0.018, 24), TARNISH, { at: [0, 0.15, -0.005], rot: [Math.PI / 2, 0, 0], scale: [1, 1.05, 1], finish: 'metal' });
    k.add(box(0.03, 0.14, 0.025), TARNISH, { at: [0, 0.12, 0.158], finish: 'metal' });
    k.add(plate([[-0.16, 0], [0.16, 0], [0.12, 0.1], [0, 0.145], [-0.12, 0.1]], 0.02), TARNISH, { at: [0, 0.2, 0], rot: [0, Math.PI / 2, 0], finish: 'metal' });
    for (const s of [-1, 1]) {
      k.add(plate([[0, 0.05], [0.09, 0.05], [0.06, -0.12], [0.01, -0.08]], 0.018), IRON, { at: [s * 0.142, 0.1, 0.1], rot: [0, (s * Math.PI) / 2 - s * 0.1, 0], finish: 'metal' });
      k.add(box(0.07, 0.022, 0.035), beard, { at: [s * 0.062, 0.137, 0.132], rot: [0, 0, s * 0.25] });
    }
    embers(k, 0.112, 0.128, 0.05, '#d9a45a', 0.008);
    // Gęsta broda ze splotów, spięta żelazem.
    for (let i = 0; i < 13; i++) {
      const x = (i - 6) * 0.028;
      k.add(horn([[x * 0.9, 0.06, 0.12 - Math.abs(x) * 0.35], [x * 1.25, -0.14, 0.2 - Math.abs(x) * 0.4], [x * 0.75, -0.42 + Math.abs(i - 6) * 0.035, 0.2]], 0.045), i % 3 ? beard : '#5d3019', { finish: 'smooth', shade: 0.45 });
    }
    for (const x of [-0.07, 0, 0.07]) k.add(cyl(0.026, 0.026, 0.045, 9), IRON, { at: [x, -0.26 - (x ? 0 : 0.05), 0.21], finish: 'metal' });
  });
  const limb = { upper: SKIN, lower: LEATHER, hand: SKIN, bulk: 1.55, cop: DARK_IRON };
  rig.part('armL', [0.33, 1.05, 0], (k) => arm(k, 0.58, limb));
  rig.part('armR', [-0.33, 1.05, 0], (k) => arm(k, 0.58, limb));
  rig.hold('R', (k) => {
    k.add(cyl(0.022, 0.026, 0.95, 8), '#2b1d14', { at: [0, -0.565, 0.3], rot: [Math.PI / 2, 0, 0] });
    k.add(box(0.15, 0.3, 0.16), IRON, { at: [0, -0.565, 0.74], finish: 'metal', shade: 0.4 });
    for (const y of [-0.155, 0.155]) k.add(box(0.18, 0.05, 0.19), DARK_IRON, { at: [0, -0.565 + y, 0.74], finish: 'metal' });
    k.add(box(0.17, 0.05, 0.03), TARNISH, { at: [0, -0.565, 0.66], finish: 'metal' });
    k.add(cone(0.05, 0.13, 4), DARK_IRON, { at: [0, -0.565, 0.88], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
  });
  cloak(rig, 1.1, cloth, { width: 0.62, length: 0.98, z: -0.13 });
  return rig;
}

function knight(cloth: string): Rig {
  const rig = new Rig(3, { height: 2.08, scale: 1.52, carry: 0.3, march: -1.2, rest: { armL: [-0.42, 0, 0.14], armR: [-0.3, 0, -0.14] } });
  const steel = '#6d727d';
  for (const s of [-1, 1]) rig.part(s > 0 ? 'legL' : 'legR', [s * 0.11, 0.98, 0], (k) => leg(k, 0.98, { upper: DARK_IRON, lower: steel, hand: DARK_IRON, finish: 'metal', bulk: 1.12, cop: steel }));
  rig.part('body', [0, 0, 0], (k) => {
    k.add(lathe([[0.02, 0.92], [0.18, 0.94], [0.155, 1.08], [0.2, 1.24], [0.225, 1.38], [0.19, 1.5], [0.08, 1.58], [0.02, 1.59]], 22), steel, { scale: [1.05, 1, 0.78], finish: 'metal', shade: 0.4 });
    k.add(plate([[-0.02, 0.24], [0.02, 0.24], [0.035, 0], [0, -0.1], [-0.035, 0]], 0.03), steel, { at: [0, 1.22, 0.165], finish: 'metal' });
    // Fartuch kolczy i płytowe biodrówki.
    k.add(drape([[0.25, 0.66], [0.22, 0.82], [0.17, 1]], { folds: 16, depth: 0.05, tatter: 0.03 }), '#3a3b40', { finish: 'metal', shade: 0.5 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      k.add(plate([[-0.085, 0.05], [0.085, 0.05], [0.095, -0.06], [0, -0.09], [-0.095, -0.06]], 0.02), steel, { at: [s * (0.17 + i * 0.012), 0.95 - i * 0.075, 0.08], rot: [-0.1, s * 0.9, 0], finish: 'metal' });
    }
    k.add(rag(0.24, 0.86, 3), cloth, { finish: 'smooth', at: [0, 1.0, 0.185], rot: [-0.05, 0, 0], shade: 0.6 });
    k.add(ring(0.18, 0.024, 24), LEATHER, { at: [0, 1.01, 0], rot: [Math.PI / 2, 0, 0], scale: [1.05, 0.86, 1], finish: 'smooth' });
    k.add(box(0.07, 0.06, 0.03), TARNISH, { at: [0, 1.01, 0.165], finish: 'metal' });
    for (const s of [-1, 1]) pauldron(k, s, [s * 0.235, 1.47, 0], 1.12, steel, TARNISH, s > 0 ? 0 : 2);
    k.add(cyl(0.1, 0.13, 0.1, 16), steel, { at: [0, 1.57, 0], finish: 'metal' });
  });
  rig.part('head', [0, 1.6, 0.01], (k) => {
    // Zamknięty hełm garnczkowy z wąską szczeliną.
    k.add(lathe([[0.1, 0], [0.112, 0.03], [0.118, 0.14], [0.112, 0.22], [0.07, 0.31], [0.001, 0.345]], 20), steel, { scale: [0.92, 1, 1.1], finish: 'metal', shade: 0.45 });
    k.add(plate([[-0.012, 0.32], [0.012, 0.32], [0.02, 0], [-0.02, 0]], 0.03), TARNISH, { at: [0, 0, 0.122], finish: 'metal' });
    k.add(box(0.19, 0.03, 0.04), TARNISH, { at: [0, 0.175, 0.108], finish: 'metal' });
    k.add(box(0.165, 0.016, 0.046), '#050506', { at: [0, 0.175, 0.111], shade: 0 });
    embers(k, 0.175, 0.132, 0.04, '#e8b060', 0.007);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) k.add(box(0.026, 0.008, 0.01), '#050506', { at: [s * 0.05, 0.05 + i * 0.028, 0.118], shade: 0 });
      // Kute skrzydła na skroniach.
      for (let i = 0; i < 3; i++) k.add(plate([[0, 0], [-0.05, 0.03], [-0.19 + i * 0.04, 0.26 - i * 0.06], [-0.06, 0.12 - i * 0.02]], 0.012), DARK_IRON, { at: [s * (0.112 + i * 0.008), 0.18 - i * 0.03, 0.0], rot: [0, Math.PI / 2 + s * 0.25, 0], finish: 'metal' });
    }
  });
  const limb = { upper: DARK_IRON, lower: steel, hand: DARK_IRON, finish: 'metal' as const, bulk: 1.15, cop: steel };
  rig.part('armR', [-0.25, 1.45, 0], (k) => arm(k, 0.7, limb));
  rig.hold('R', (k) => {
    sword(k, -0.68, 1.2, '#a3aab6', TARNISH, 0.045);
  });
  rig.part('armL', [0.25, 1.45, 0], (k) => arm(k, 0.7, limb));
  rig.hold('L', (k) => {
    const outline = (s: number): [number, number][] => [[-0.21, 0.3], [0, 0.35], [0.21, 0.3], [0.21, -0.06], [0.13, -0.32], [0, -0.48], [-0.13, -0.32], [-0.21, -0.06]].map(([x, y]) => [x! * s, y! * s]);
    const at: [number, number, number] = [0.07, -0.5, 0.1];
    const rot: [number, number, number] = [0.4, 0.62, 0];
    k.add(plate(outline(1.1), 0.03), DARK_IRON, { at, rot, finish: 'metal' });
    k.add(plate(outline(0.98), 0.055), cloth, { at, rot, shade: 0.5 });
    k.add(plate([[-0.022, 0.26], [0.022, 0.26], [0.022, -0.3], [0, -0.4], [-0.022, -0.3]], 0.075), IRON, { at, rot, finish: 'metal' });
    k.add(box(0.28, 0.042, 0.075), IRON, { at: [0.07, -0.44, 0.13], rot, finish: 'metal' });
  });
  cloak(rig, 1.5, cloth, { width: 0.58, length: 1.4, z: -0.16 });
  return rig;
}

function minotaur(cloth: string): Rig {
  const rig = new Rig(4, { height: 2.12, scale: 1.62, arm: 0.86, carry: -0.35, march: -1, heavy: true, rest: { body: [0.14, 0, 0], armL: [-0.3, 0, 0.26], armR: [-0.5, 0, -0.24] } });
  const fur = '#35251c';
  const hide = '#4c3527';
  rig.skins = { [fur]: 'fur', [hide]: 'skin', '#2a1c16': 'skin', '#7a6d55': 'bone' };
  for (const s of [-1, 1]) {
    rig.part(s > 0 ? 'legL' : 'legR', [s * 0.18, 0.9, 0], (k) => {
      k.add(horn([[0, 0.05, 0], [s * 0.03, -0.22, 0.1], [0, -0.44, 0.08]], 0.175), fur, { finish: 'smooth' });
      k.add(cyl(0.085, 0.06, 0.32, 10), fur, { at: [0, -0.52, 0], rot: [0.55, 0, 0], finish: 'smooth' });
      k.add(cyl(0.058, 0.066, 0.26, 10), hide, { at: [0, -0.73, -0.06], rot: [-0.18, 0, 0], finish: 'smooth' });
      for (let i = 0; i < 6; i++) k.add(cone(0.035, 0.16, 5), fur, { at: [Math.cos(i) * 0.065, -0.76, -0.05 + Math.sin(i) * 0.065], rot: [Math.PI, 0, 0], finish: 'smooth' });
      for (const t of [-1, 1]) k.add(cone(0.055, 0.16, 5), '#111012', { at: [t * 0.034, -0.85, 0.0], rot: [0.35, 0, 0] });
    });
  }
  rig.part('body', [0, 0, 0], (k) => {
    k.add(lathe([[0.02, 0.8], [0.22, 0.84], [0.2, 1], [0.27, 1.2], [0.36, 1.42], [0.32, 1.6], [0.16, 1.72], [0.02, 1.74]], 22), hide, { scale: [1.12, 1, 0.76], finish: 'smooth', shade: 0.5 });
    for (const s of [-1, 1]) {
      k.add(ball(0.155, 14), hide, { at: [s * 0.14, 1.42, 0.17], scale: [1.05, 0.78, 0.55], finish: 'smooth', shade: 0.6 });
      for (let i = 0; i < 3; i++) k.add(ball(0.062, 10), hide, { at: [s * 0.062, 1.2 - i * 0.1, 0.17 - i * 0.012], scale: [1, 0.8, 0.5], finish: 'smooth', shade: 0.6 });
      k.add(ball(0.17, 14), hide, { at: [s * 0.42, 1.55, 0], scale: [1, 1.05, 1], finish: 'smooth' });
    }
    // Zmierzwiona grzywa na karku i barkach.
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 1.5 + Math.PI * 0.25;
      const r = 0.2 + k.random() * 0.12;
      k.add(horn([[Math.cos(a) * r, 1.68, -Math.sin(a) * r * 0.7 - 0.02], [Math.cos(a) * (r + 0.07), 1.56, -Math.sin(a) * r * 0.8 - 0.09], [Math.cos(a) * (r + 0.06), 1.36 - k.random() * 0.12, -Math.sin(a) * r * 0.85 - 0.1]], 0.055), i % 3 ? fur : '#271a13', { finish: 'smooth' });
    }
    // Żelazo, łańcuch i przepaska.
    pauldron(k, 1, [0.44, 1.64, 0], 1.5, DARK_IRON, TARNISH, 3);
    k.add(ring(0.36, 0.034, 32), LEATHER, { at: [0, 1.32, 0], rot: [1.2, 0.62, 0], scale: [1.05, 0.8, 1], finish: 'smooth' });
    k.add(ring(0.235, 0.05, 26), '#1a120d', { at: [0, 0.92, 0], rot: [Math.PI / 2, 0, 0], scale: [1.1, 0.82, 1], finish: 'smooth' });
    skull(k, [0, 0.86, 0.2], 0.62);
    for (let i = 0; i < 9; i++) k.add(ring(0.028, 0.008, 8), IRON, { at: [-0.2 + i * 0.05, 0.84 - Math.sin((i / 8) * Math.PI) * 0.09, 0.2], rot: [0, (i % 2) * 1.5, 0], finish: 'metal' });
    k.add(rag(0.3, 0.6, 1), cloth, { finish: 'smooth', at: [0, 0.86, 0.165], rot: [-0.05, 0, 0], shade: 0.6 });
    k.add(rag(0.36, 0.56, 4), cloth, { finish: 'smooth', at: [0, 0.88, -0.18], rot: [0.06, 0, 0], shade: 0.6 });
  });
  rig.part('head', [0, 1.62, 0.19], (k) => {
    k.add(ball(0.14, 16), fur, { at: [0, 0.07, 0.02], scale: [0.95, 1, 1.05], finish: 'smooth', shade: 0.3 });
    k.add(cyl(0.062, 0.11, 0.2, 12), hide, { at: [0, 0.015, 0.16], rot: [Math.PI / 2 + 0.28, 0, 0], finish: 'smooth' });
    k.add(ball(0.072, 12), '#2a1c16', { at: [0, -0.015, 0.25], scale: [1.05, 0.78, 0.7], finish: 'smooth' });
    k.add(box(0.09, 0.035, 0.14), hide, { at: [0, -0.065, 0.16], rot: [0.25, 0, 0], shade: 0.4 });
    for (const s of [-1, 1]) {
      k.add(ball(0.014, 6), '#050404', { at: [s * 0.033, -0.005, 0.295], finish: 'smooth', shade: 0 });
      k.add(box(0.085, 0.028, 0.055), fur, { at: [s * 0.07, 0.112, 0.125], rot: [0.3, 0, s * 0.42] });
      k.add(horn([[s * 0.09, 0.15, 0], [s * 0.3, 0.17, 0.02], [s * 0.45, 0.3, 0.14], [s * 0.4, 0.52, 0.3]], 0.062), '#7a6d55', { finish: 'smooth', shade: 0.2 });
      for (const [x, y] of [[0.16, 0.158], [0.21, 0.162]] as const) k.add(ring(0.056, 0.01, 12), DARK_IRON, { at: [s * x, y, 0.004], rot: [0, Math.PI / 2, 0], finish: 'metal' });
      k.add(plate([[0, 0], [s * 0.17, 0.03], [s * 0.12, -0.05]], 0.02), fur, { at: [s * 0.12, 0.08, -0.02] });
      k.add(horn([[s * 0.04, -0.06, 0.2], [s * 0.05, -0.03, 0.235], [s * 0.05, 0.02, 0.24]], 0.013), BONE, { finish: 'smooth' });
    }
    embers(k, 0.083, 0.133, 0.066, '#ff4a1a', 0.012);
    k.add(ring(0.032, 0.007, 14), IRON, { at: [0, -0.055, 0.29], finish: 'metal' });
  });
  const limb = { upper: hide, lower: fur, hand: hide, bulk: 2.05, cop: DARK_IRON };
  rig.part('armL', [0.44, 1.54, 0], (k) => arm(k, 0.86, limb));
  rig.part('armR', [-0.44, 1.54, 0], (k) => arm(k, 0.86, limb));
  rig.hold('R', (k) => {
    k.add(cyl(0.024, 0.03, 1.65, 8), '#21170f', { at: [0, -0.84, 0.3], rot: [Math.PI / 2, 0, 0] });
    for (const s of [-1, 1]) {
      // Wyszczerbione ostrza po obu stronach drzewca.
      const blade: [number, number][] = [[0, 0.09], [0.16, 0.16], [0.3, 0.33], [0.39, 0.18], [0.36, 0.09], [0.41, 0], [0.37, -0.13], [0.39, -0.2], [0.28, -0.32], [0.16, -0.15], [0, -0.09]];
      k.add(plate(blade.map(([x, y]) => [0, 0, x, y] as const).map(([, , x, y]) => [y, s * x]), 0.022), '#7f8590', { at: [0, -0.84, 0.92], rot: [0, -Math.PI / 2, 0], finish: 'metal', shade: 0.35 });
    }
    k.add(cyl(0.05, 0.05, 0.22, 8), DARK_IRON, { at: [0, -0.84, 0.92], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
    k.add(cone(0.035, 0.22, 5), IRON, { at: [0, -0.84, 1.2], rot: [Math.PI / 2, 0, 0], finish: 'metal' });
  });
  return rig;
}

function lich(cloth: string): Rig {
  const rig = new Rig(5, { height: 2.22, scale: 1.52, hover: 0.12, staff: true, arm: 0.72, rest: { body: [0.05, 0, 0], armL: [-0.6, 0, 0.2], armR: [-0.55, 0, -0.16] } });
  const robe = '#17191a';
  const soul = '#4fd08a';
  rig.skins = { '#5b5a55': 'fur' };
  rig.part('body', [0, 0, 0], (k) => {
    k.add(drape([[0.4, -0.02], [0.34, 0.24], [0.25, 0.6], [0.15, 1.0], [0.145, 1.1]], { folds: 12, depth: 0.16, tatter: 0.34 }), robe, { finish: 'smooth', shade: 0.6 });
    k.add(drape([[0.33, 0.1], [0.28, 0.4], [0.2, 0.8], [0.155, 1.06]], { folds: 7, depth: 0.2, tatter: 0.5, seed: 5 }), '#24282a', { finish: 'smooth', shade: 0.6 });
    // Kręgosłup i żebra pod rozdartą szatą.
    for (let i = 0; i < 6; i++) k.add(ball(0.03, 8), BONE, { at: [0, 1.06 + i * 0.075, -0.02], finish: 'smooth' });
    [0.115, 0.135, 0.145, 0.14, 0.12].forEach((r, i) => k.add(ring(r, 0.013, 20), BONE, { at: [0, 1.14 + i * 0.07, 0.01], rot: [Math.PI / 2 + 0.2, 0, 0], scale: [1.1, 0.78, 1], finish: 'smooth' }));
    k.add(gem(0.045), soul, { at: [0, 1.28, 0.02], scale: [1, 1.5, 1], finish: 'glow', power: 2.6 });
    k.add(rag(0.18, 0.95, 6), cloth, { finish: 'smooth', at: [0, 1.06, 0.14], rot: [-0.12, 0, 0], shade: 0.6 });
    k.add(ring(0.15, 0.022, 22), TARNISH, { at: [0, 1.06, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.85, 1], finish: 'metal' });
    skull(k, [0, 0.98, 0.12], 0.5);
    // Wysoki kolczasty kołnierz.
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + (i / 8 - 0.5) * 2.9;
      k.add(horn([[Math.sin(a) * 0.15, 1.46, Math.cos(a) * 0.12], [Math.sin(a) * 0.25, 1.62, Math.cos(a) * 0.2], [Math.sin(a) * 0.27, 1.86 - Math.abs(i - 4) * 0.035, Math.cos(a) * 0.2]], 0.034), DARK_IRON, { finish: 'metal' });
    }
    for (const s of [-1, 1]) pauldron(k, s, [s * 0.215, 1.48, 0], 0.98, DARK_IRON, TARNISH, 2);
  });
  rig.part('head', [0, 1.57, 0.03], (k) => {
    skull(k, [0, 0, 0], 1.02, '#8b8269');
    embers(k, 0.158, 0.112, 0.047, soul, 0.015);
    // Żelazna korona z nierównymi kolcami.
    k.add(cyl(0.108, 0.104, 0.045, 18), TARNISH, { at: [0, 0.235, -0.008], scale: [0.95, 1, 1.12], finish: 'metal' });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const h = i % 2 ? 0.13 : 0.23;
      k.add(cone(0.019, h, 4), TARNISH, { at: [Math.sin(a) * 0.1, 0.25 + h / 2, -0.008 + Math.cos(a) * 0.115], rot: [Math.cos(a) * 0.14, 0, -Math.sin(a) * 0.14], finish: 'metal' });
    }
    for (let i = 0; i < 8; i++) k.add(horn([[(i - 3.5) * 0.024, 0.2, -0.1], [(i - 3.5) * 0.035, 0.02, -0.15], [(i - 3.5) * 0.04, -0.2 - (i % 3) * 0.05, -0.13]], 0.014), '#5b5a55', { finish: 'smooth' });
  });
  const sleeve = (k: Kit) => {
    arm(k, 0.72, { upper: BONE, lower: BONE, hand: BONE, bulk: 0.55 });
    k.add(drape([[0.15, -0.6], [0.11, -0.4], [0.075, -0.2], [0.06, 0]], { folds: 5, depth: 0.16, tatter: 0.24, squash: 1.1 }), robe, { finish: 'smooth', shade: 0.5 });
    for (let i = 0; i < 4; i++) k.add(horn([[(i - 1.5) * 0.015, -0.72, 0.03], [(i - 1.5) * 0.026, -0.8, 0.05], [(i - 1.5) * 0.024, -0.86, 0.09]], 0.009), BONE, { finish: 'smooth' });
  };
  rig.part('armL', [0.2, 1.46, 0], (k) => {
    sleeve(k);
    k.add(ball(0.05, 10), soul, { at: [0, -0.93, 0.13], finish: 'glow', power: 2 });
    for (let i = 0; i < 3; i++) k.add(horn([[0, -0.95, 0.13], [Math.cos(i * 2.1) * 0.05, -0.86, 0.13 + Math.sin(i * 2.1) * 0.05], [Math.cos(i * 2.1 + 1) * 0.03, -0.72, 0.13 + Math.sin(i * 2.1 + 1) * 0.03]], 0.018), soul, { finish: 'glow', power: 1.1 });
  });
  rig.part('armR', [-0.2, 1.46, 0], sleeve);
  rig.hold('R', (k) => {
    k.add(tube([[0, -1.65, -0.52], [0.02, -0.95, -0.12], [-0.015, -0.1, 0.36], [0, 0.4, 0.66]], 0.018, 14), '#1e1815', { finish: 'smooth' });
    // Kosa z karbowanym ostrzem.
    k.add(plate([[-0.05, 0.04], [0.2, 0.15], [0.52, 0.12], [0.82, -0.12], [0.98, -0.42], [0.74, -0.14], [0.6, -0.06], [0.55, -0.1], [0.42, -0.02], [0.36, -0.06], [0.2, 0], [-0.05, -0.05]], 0.016), '#8b9498', { at: [0, 0.36, 0.63], rot: [0.55, -Math.PI / 2, 0], finish: 'metal', shade: 0.3 });
    skull(k, [0, 0.34, 0.64], 0.55);
  });
  cloak(rig, 1.48, cloth, { width: 0.5, length: 1.42, tatter: 0.42 });
  return rig;
}

/** Archanioł: złota maska, cztery przybrudzone skrzydła i płonący miecz. */
function archangel(cloth: string): Rig {
  const rig = new Rig(6, {
    height: 2.3, scale: 1.52, hover: 0.16, flap: [1.9, 0.13], arm: 0.72, carry: 0.3, march: -0.2,
    rest: { armL: [-0.5, 0, 0.2], armR: [-0.35, 0, -0.18], wingL: [0, 0.42, 0], wingR: [0, -0.42, 0] },
  });
  const plateColor = '#a39a82';
  const gold = '#a57f38';
  const linen = '#857a66';
  const holy = '#ffd58a';
  rig.part('body', [0, 0, 0], (k) => {
    k.add(drape([[0.34, 0.02], [0.3, 0.3], [0.23, 0.66], [0.16, 0.98]], { folds: 12, depth: 0.15, tatter: 0.14 }), linen, { finish: 'smooth', shade: 0.65 });
    k.add(lathe([[0.02, 0.92], [0.175, 0.95], [0.145, 1.08], [0.195, 1.25], [0.215, 1.39], [0.17, 1.5], [0.075, 1.58], [0.02, 1.59]], 22), plateColor, { scale: [1.05, 1, 0.76], finish: 'metal', shade: 0.35 });
    // Płonące serce w kutym słońcu na napierśniku.
    k.add(ring(0.062, 0.011, 20), gold, { at: [0, 1.35, 0.163], rot: [-0.12, 0, 0], finish: 'metal' });
    for (let i = 0; i < 10; i++) k.add(cone(0.011, 0.055, 4), gold, { at: [Math.sin(i * 0.628) * 0.09, 1.35 + Math.cos(i * 0.628) * 0.09, 0.158], rot: [0, 0, -i * 0.628], finish: 'metal' });
    k.add(gem(0.036), holy, { at: [0, 1.35, 0.172], finish: 'glow', power: 2 });
    for (const s of [-1, 1]) {
      pauldron(k, s, [s * 0.23, 1.48, 0], 1.1, plateColor, gold);
      for (let i = 0; i < 3; i++) k.add(plate([[-0.08, 0.05], [0.08, 0.05], [0.09, -0.08], [0, -0.13], [-0.09, -0.08]], 0.018), plateColor, { at: [s * (0.165 + i * 0.014), 0.93 - i * 0.085, 0.075], rot: [-0.1, s * 0.9, 0], finish: 'metal' });
    }
    k.add(ring(0.17, 0.022, 24), gold, { at: [0, 1.01, 0], rot: [Math.PI / 2, 0, 0], scale: [1.05, 0.86, 1], finish: 'metal' });
    k.add(rag(0.22, 0.92, 2), cloth, { finish: 'smooth', at: [0, 1.0, 0.185], rot: [-0.1, 0, 0], shade: 0.55 });
    k.add(cyl(0.085, 0.12, 0.1, 16), gold, { at: [0, 1.57, 0], finish: 'metal' });
  });
  rig.part('head', [0, 1.6, 0.01], (k) => {
    k.add(lathe([[0.08, 0], [0.1, 0.05], [0.108, 0.15], [0.098, 0.24], [0.055, 0.31], [0.001, 0.33]], 20), plateColor, { scale: [0.92, 1, 1.08], finish: 'metal', shade: 0.4 });
    // Beznamiętna maska: łuki brwi, nos, szczelina ust.
    k.add(plate([[-0.072, 0.21], [0, 0.235], [0.072, 0.21], [0.066, 0.08], [0.03, 0.012], [0, -0.006], [-0.03, 0.012], [-0.066, 0.08]], 0.03), gold, { at: [0, 0.01, 0.102], finish: 'metal', shade: 0.3 });
    k.add(cone(0.014, 0.085, 4), gold, { at: [0, 0.13, 0.126], finish: 'metal' });
    k.add(box(0.034, 0.006, 0.01), '#0a0806', { at: [0, 0.062, 0.12], shade: 0 });
    for (const s of [-1, 1]) {
      k.add(box(0.05, 0.02, 0.012), '#0a0806', { at: [s * 0.034, 0.158, 0.116], rot: [0, 0, -s * 0.14], shade: 0 });
      k.add(box(0.03, 0.009, 0.012), holy, { at: [s * 0.034, 0.158, 0.121], rot: [0, 0, -s * 0.14], finish: 'glow', power: 2.6 });
      k.add(plate([[0, 0], [0.05, 0.02], [0.2, 0.22], [0.06, 0.12]], 0.012), gold, { at: [s * 0.1, 0.16, 0], rot: [0, s > 0 ? 1.9 : 1.25, 0], finish: 'metal' });
    }
    // Pęknięta aureola z promieniami.
    k.add(ring(0.25, 0.01, 44, Math.PI * 1.86), holy, { at: [0, 0.2, -0.13], rot: [0, 0, 1.75], finish: 'glow', power: 1.7 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const long = i % 2 ? 0.1 : 0.19;
      k.add(cone(0.013, long, 4), gold, { at: [Math.sin(a) * (0.27 + long / 2), 0.2 + Math.cos(a) * (0.27 + long / 2), -0.135], rot: [0, 0, -a], finish: 'metal' });
    }
  });
  const limb = { upper: linen, lower: plateColor, hand: gold, finish: 'metal' as const, bulk: 1.08, cop: gold };
  rig.part('armL', [0.24, 1.45, 0], (k) => arm(k, 0.72, limb));
  rig.part('armR', [-0.24, 1.45, 0], (k) => arm(k, 0.72, limb));
  rig.hold('R', (k) => {
    sword(k, -0.7, 1.45, '#b9b19b', gold, 0.052);
    k.add(plate([[-0.016, 0.05], [0.016, 0.05], [0.012, 1.2], [0, 1.36], [-0.012, 1.2]], 0.03), '#ff9a3a', { at: [0, -0.7, 0.09], rot: [Math.PI / 2, 0, 0], finish: 'glow', power: 1.9 });
    // Języki ognia liżące ostrze.
    for (let i = 0; i < 12; i++) {
      const [s, z] = [i % 2 ? 1 : -1, 0.24 + i * 0.105];
      k.add(horn([[s * 0.03, -0.7, z], [s * 0.075, -0.69, z + 0.09], [s * 0.045, -0.68, z + 0.21]], 0.02), i % 3 ? '#ff7a22' : '#ffb04a', { finish: 'glow', power: 1.5 });
    }
  });
  for (const s of [-1, 1]) {
    rig.part(s > 0 ? 'wingL' : 'wingR', [s * 0.09, 1.36, -0.15], (k) => {
      featherWing(k, s, 1.5, '#a59b87', '#6b6255');
      // Druga, mniejsza para niżej.
      lowerWing(k, s, new THREE.Matrix4().makeRotationZ(-s * 0.75).setPosition(0, -0.16, -0.05));
    });
  }
  return rig;
}

/** Mniejsza para skrzydeł: te same pióra, obrócone i opuszczone. */
function lowerWing(kit: Kit, s: number, matrix: THREE.Matrix4): void {
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const from = new THREE.Vector3(s * 0.3 * (1 - t * 0.7), 0.26 * (1 - t), 0).applyMatrix4(matrix);
    const length = 0.86 - t * 0.34;
    kit.add(plate([[-0.025, 0], [0.025, 0], [0.065, length * 0.55], [0, length], [-0.065, length * 0.5]], 0.01), i % 2 ? '#8f8674' : '#5d5549', {
      at: [from.x, from.y, from.z + i * 0.004], rot: [0, 0, -s * (1.75 + t * 0.95)], finish: 'smooth', tex: 'fur', shade: 0.25, jitter: 0.14,
    });
  }
}

/** Demon: spękana, żarząca się skóra, baranie rogi i wielki tasak. */
function demon(cloth: string): Rig {
  const rig = new Rig(7, {
    height: 2.3, scale: 1.6, flap: [1.5, 0.09], arm: 0.88, carry: -0.15, march: -1, heavy: true,
    rest: { body: [0.12, 0, 0], armL: [-0.45, 0, 0.3], armR: [-0.4, 0, -0.26], wingL: [0, 0.5, 0.12], wingR: [0, -0.5, -0.12] },
  });
  const hide = '#3d1712';
  const dark = '#1c100f';
  const lava = '#ff5410';
  rig.skins = { [hide]: 'skin', [dark]: 'scales', '#171213': 'bone', '#0c0a0a': 'bone' };
  for (const s of [-1, 1]) {
    rig.part(s > 0 ? 'legL' : 'legR', [s * 0.17, 0.92, 0], (k) => {
      k.add(horn([[0, 0.05, 0], [s * 0.03, -0.22, 0.11], [0, -0.45, 0.08]], 0.165), dark, { finish: 'smooth' });
      k.add(cyl(0.08, 0.055, 0.33, 10), dark, { at: [0, -0.53, 0], rot: [0.55, 0, 0], finish: 'smooth' });
      k.add(cyl(0.055, 0.062, 0.27, 10), dark, { at: [0, -0.75, -0.06], rot: [-0.18, 0, 0], finish: 'smooth' });
      k.add(horn([[0, -0.38, -0.02], [0, -0.42, -0.14], [0, -0.34, -0.24]], 0.03), '#0c0a0a', { finish: 'smooth' });
      for (const t of [-1, 1]) k.add(cone(0.055, 0.17, 5), '#0c0a0a', { at: [t * 0.034, -0.86, 0], rot: [0.35, 0, 0] });
    });
  }
  rig.part('body', [0, 0, 0], (k) => {
    k.add(lathe([[0.02, 0.82], [0.2, 0.86], [0.18, 1.02], [0.25, 1.22], [0.33, 1.44], [0.29, 1.62], [0.14, 1.74], [0.02, 1.76]], 22), hide, { scale: [1.12, 1, 0.76], finish: 'smooth', shade: 0.55 });
    for (const s of [-1, 1]) {
      k.add(ball(0.145, 14), hide, { at: [s * 0.13, 1.45, 0.155], scale: [1.05, 0.78, 0.55], finish: 'smooth', shade: 0.6 });
      for (let i = 0; i < 3; i++) k.add(ball(0.056, 10), hide, { at: [s * 0.057, 1.23 - i * 0.095, 0.155 - i * 0.01], scale: [1, 0.8, 0.5], finish: 'smooth', shade: 0.6 });
      k.add(ball(0.155, 14), hide, { at: [s * 0.385, 1.58, 0], finish: 'smooth' });
      // Kolce wyrastające z barków.
      for (let i = 0; i < 4; i++) k.add(horn([[s * (0.3 + i * 0.05), 1.68, -0.05 + (i % 2) * 0.08], [s * (0.36 + i * 0.06), 1.82, -0.06], [s * (0.36 + i * 0.07), 1.98 - i * 0.05, -0.12]], 0.036), '#0c0a0a', { finish: 'smooth' });
    }
    // Lawa w pęknięciach skóry.
    for (const [x, y, z, r, l] of [[0, 1.42, 0.232, 0.1, 0.17], [-0.08, 1.33, 0.222, 0.95, 0.13], [0.08, 1.34, 0.222, -0.8, 0.12], [-0.2, 1.48, 0.225, -0.7, 0.13], [0.21, 1.46, 0.222, 0.8, 0.12], [0.01, 1.16, 0.186, 0.25, 0.14], [-0.11, 1.1, 0.165, -0.5, 0.1], [0.12, 1.2, 0.18, 0.5, 0.1]] as const) {
      k.add(box(0.012, l, 0.026), lava, { at: [x, y, z], rot: [0, 0, r], finish: 'glow', power: 1.8 });
    }
    for (const t of [-1, 1]) k.add(ring(0.35, 0.026, 32), DARK_IRON, { at: [0, 1.35, 0], rot: [1.2, t * 0.6, 0], scale: [1.05, 0.8, 1], finish: 'metal' });
    skull(k, [0, 1.27, 0.24], 0.5);
    k.add(ring(0.215, 0.045, 26), '#150c0a', { at: [0, 0.94, 0], rot: [Math.PI / 2, 0, 0], scale: [1.1, 0.82, 1], finish: 'smooth' });
    for (const x of [-0.13, 0, 0.13]) skull(k, [x, 0.87, 0.19 - Math.abs(x) * 0.2], 0.42);
    k.add(rag(0.28, 0.66, 3), cloth, { finish: 'smooth', at: [0, 0.88, 0.155], rot: [-0.05, 0, 0], shade: 0.6 });
    k.add(rag(0.34, 0.6, 6), cloth, { finish: 'smooth', at: [0, 0.9, -0.17], rot: [0.06, 0, 0], shade: 0.6 });
  });
  rig.part('head', [0, 1.7, 0.13], (k) => {
    k.add(ball(0.125, 16), hide, { at: [0, 0.09, 0], scale: [0.92, 1.08, 1.05], finish: 'smooth', shade: 0.4 });
    k.add(box(0.13, 0.08, 0.11), hide, { at: [0, 0.0, 0.07], rot: [0.12, 0, 0], shade: 0.4 });
    k.add(cone(0.026, 0.06, 4), dark, { at: [0, 0.075, 0.132], rot: [0.3, 0, 0] });
    // Rozżarzona paszcza z kłami.
    k.add(plate([[-0.055, 0.012], [0, 0.022], [0.055, 0.012], [0.036, -0.026], [-0.036, -0.026]], 0.02), lava, { at: [0, 0.012, 0.125], finish: 'glow', power: 2 });
    for (let i = -2; i <= 2; i++) {
      k.add(cone(0.01, 0.044, 4), BONE, { at: [i * 0.022, 0.016, 0.141], rot: [Math.PI, 0, 0] });
      if (i % 2) k.add(cone(0.011, 0.055, 4), BONE, { at: [i * 0.03, 0.002, 0.143] });
    }
    for (const s of [-1, 1]) {
      k.add(box(0.08, 0.028, 0.05), dark, { at: [s * 0.052, 0.137, 0.112], rot: [0.25, 0, s * 0.5] });
      k.add(horn([[s * 0.08, 0.16, 0], [s * 0.24, 0.27, -0.06], [s * 0.36, 0.2, 0.06], [s * 0.34, 0.02, 0.17], [s * 0.24, 0.0, 0.24]], 0.066), '#171213', { finish: 'smooth', shade: 0.2 });
      k.add(horn([[s * 0.045, 0.2, 0.05], [s * 0.08, 0.36, 0.04], [s * 0.05, 0.52, -0.04]], 0.034), '#171213', { finish: 'smooth' });
      k.add(plate([[0, -0.02], [s * 0.19, 0.06], [s * 0.05, 0.05]], 0.014), hide, { at: [s * 0.1, 0.07, -0.02] });
    }
    k.add(horn([[0, -0.03, 0.1], [0, -0.1, 0.13], [0, -0.2, 0.1]], 0.032), dark, { finish: 'smooth' });
    embers(k, 0.112, 0.125, 0.05, '#ffb02a', 0.015);
  });
  const limb = { upper: hide, lower: dark, hand: dark, bulk: 1.85, cop: DARK_IRON };
  const claws = (k: Kit) => { for (const o of [-0.045, 0, 0.045]) k.add(horn([[o, -0.88, 0.05], [o * 1.4, -0.98, 0.09], [o * 1.5, -1.05, 0.05]], 0.02), '#0c0a0a', { finish: 'smooth' }); };
  rig.part('armL', [0.4, 1.56, 0], (k) => {
    arm(k, 0.88, limb);
    claws(k);
    // Kula ognia w dłoni.
    k.add(ball(0.075, 12), '#ff8a26', { at: [0, -1.06, 0.16], finish: 'glow', power: 2 });
    for (let i = 0; i < 6; i++) k.add(horn([[Math.cos(i * 1.05) * 0.05, -1.07, 0.16 + Math.sin(i * 1.05) * 0.05], [Math.cos(i * 1.05 + 0.5) * 0.1, -0.95, 0.18 + Math.sin(i * 1.05 + 0.5) * 0.09], [Math.cos(i * 1.05 + 1) * 0.04, -0.8 + (i % 2) * 0.05, 0.22 + Math.sin(i * 1.05 + 1) * 0.04]], 0.03), lava, { finish: 'glow', power: 1.4 });
  });
  rig.part('armR', [-0.4, 1.56, 0], (k) => arm(k, 0.88, limb));
  rig.hold('R', (k) => {
    k.add(cyl(0.026, 0.03, 0.46, 8), '#1d130e', { at: [0, -0.86, 0.08], rot: [Math.PI / 2, 0, 0] });
    k.add(cone(0.04, 0.12, 5), DARK_IRON, { at: [0, -0.86, -0.2], rot: [-Math.PI / 2, 0, 0], finish: 'metal' });
    // Tasak z hakiem i zębatym grzbietem; ostrze w płaszczyźnie zamachu.
    const blade: [number, number][] = [[-0.09, 0], [0.05, 0], [0.09, 0.2], [0.05, 0.26], [0.11, 0.42], [0.06, 0.5], [0.12, 0.68], [0.07, 0.78], [0.15, 1.04], [0.02, 1.26], [-0.16, 1.32], [-0.24, 1.14], [-0.22, 0.72], [-0.16, 0.32]];
    k.add(plate(blade, 0.014), '#6d6a6c', { at: [0, -0.86, 0.3], rot: [Math.PI / 2, Math.PI / 2, 0], finish: 'metal', shade: 0.3 });
    k.add(box(0.05, 0.26, 0.05), DARK_IRON, { at: [0, -0.86, 0.3], finish: 'metal' });
    for (let i = 0; i < 4; i++) k.add(box(0.034, 0.012, 0.13), lava, { at: [0, -0.92 + (i % 2) * 0.05, 0.52 + i * 0.2], rot: [i % 2 ? 0.6 : -0.6, 0, 0], finish: 'glow', power: 1.7 });
  });
  for (const s of [-1, 1]) rig.part(s > 0 ? 'wingL' : 'wingR', [s * 0.14, 1.5, -0.2], (k) => wing(k, s, 1.7, '#2a100d', '#1c100f'));
  rig.trailing([0, 0.95, -0.16], [[0, 0.02, 0.05], [0.03, -0.17, -0.18], [-0.02, -0.33, -0.4], [-0.12, -0.49, -0.63], [0.08, -0.42, -0.95]], (k) => {
    k.add(horn([[0, 0.02, 0.05], [0.04, -0.25, -0.3], [-0.14, -0.5, -0.62], [0.08, -0.42, -0.95]], 0.075), hide, { finish: 'smooth' });
    k.add(plate([[0, 0.2], [0.075, 0.02], [0.02, 0.04], [0, 0], [-0.02, 0.04], [-0.075, 0.02]], 0.016), '#0c0a0a', { at: [0.08, -0.42, -0.95], rot: [-0.9, 0, 0] });
  });
  return rig;
}

export const HERO_BUILDERS: Record<HeroSpecies, (cloth: string) => Rig> = { mage, smith, knight, minotaur, lich, archangel, demon };
