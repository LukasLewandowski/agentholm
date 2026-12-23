import * as THREE from 'three';
import { Kit, type Vec3, ball, box, cone, cyl, gable, horn, lathe, masonry, plate, ring, rock, spire } from '../kit.ts';
import { rng } from '../noise.ts';
import { BOARD, LAKE, SIGNPOST, block, polar } from '../layout.ts';
import { addLamp } from '../render/frame.ts';
import { heightAt, isTrodden } from './terrain.ts';
import { type Spot, instances } from './trees.ts';

/** Głazy, nagrobki, grzyby, powalone pnie i ruiny na obrzeżach obozu. */
export function createProps(): THREE.Group {
  const random = rng(44);
  const stone = new Kit(6);
  stone.add(rock(0.62, 1), '#55555a', { at: [0, 0.16, 0], scale: [1.25, 0.8, 0.95], rot: [0.2, 0, 0.1], shade: 0.6, tex: 'stone' });
  stone.add(rock(0.36), '#4b4b50', { at: [0.74, 0.08, 0.25], shade: 0.6, tex: 'stone' });
  stone.add(rock(0.17), '#4b4b50', { at: [0.5, 0.04, 0.62], shade: 0.6, tex: 'stone' });

  const grave = new Kit(9);
  grave.add(plate([[-0.34, 0], [0.34, 0], [0.34, 0.75], [0.22, 0.98], [0, 1.08], [-0.22, 0.98], [-0.34, 0.75]], 0.17), '#686a6d', { rot: [-0.09, 0, 0.06], shade: 0.5, tex: 'stone' });
  grave.add(box(0.96, 0.14, 0.44), '#505154', { at: [0, 0.03, 0], tex: 'stone' });
  grave.add(box(0.07, 0.42, 0.05), '#2c2c2e', { at: [-0.02, 0.62, 0.08], rot: [-0.09, 0, 0.06], tex: 'stone' });
  grave.add(box(0.26, 0.07, 0.05), '#2c2c2e', { at: [-0.02, 0.7, 0.075], rot: [-0.09, 0, 0.06], tex: 'stone' });
  // Znicz pod nagrobkiem.
  grave.add(cyl(0.05, 0.045, 0.1, 9), '#5a1d14', { at: [0.27, 0.13, 0.3], finish: 'smooth' });
  grave.add(ball(0.022, 6), '#ff9a3c', { at: [0.27, 0.21, 0.3], scale: [0.8, 1.7, 0.8], finish: 'glow', power: 3 });

  const cross = new Kit(10);
  cross.add(box(0.17, 1.5, 0.14), '#5a5c60', { at: [0, 0.7, 0], rot: [0.08, 0, -0.1], shade: 0.5, tex: 'stone' });
  cross.add(box(0.75, 0.16, 0.13), '#5a5c60', { at: [0.05, 1.05, 0.05], rot: [0.08, 0, -0.1], tex: 'stone' });
  cross.add(rock(0.36), '#45464b', { at: [0, 0.05, 0], scale: [1.3, 0.6, 1.1], tex: 'stone' });

  const skull = new Kit(12);
  skull.add(ball(0.1, 12), '#8a816c', { at: [0, 0.1, 0], scale: [0.9, 0.95, 1.1], finish: 'smooth', tex: 'bone' });
  skull.add(box(0.1, 0.06, 0.09), '#7c735e', { at: [0, 0.02, 0.09], tex: 'bone' });
  for (const s of [-1, 1]) skull.add(ball(0.035, 6), '#0c0a09', { at: [s * 0.05, 0.1, 0.12], finish: 'smooth', shade: 0 });
  skull.add(cyl(0.022, 0.03, 0.5, 8), '#7c735e', { at: [0.25, 0.03, -0.05], rot: [0, 0.6, Math.PI / 2], tex: 'bone' });
  skull.add(cyl(0.02, 0.026, 0.4, 8), '#7c735e', { at: [0.2, 0.05, 0.1], rot: [0, -0.7, Math.PI / 2], tex: 'bone' });

  // Świecące grzyby rosną w cieniu lasu i przy portalu.
  const shroom = new Kit(14);
  for (const [x, z, h, r] of [[0, 0, 0.34, 0.13], [0.2, 0.08, 0.22, 0.09], [-0.14, 0.14, 0.17, 0.075], [0.06, -0.19, 0.13, 0.06]] as const) {
    shroom.add(cyl(r * 0.2, r * 0.32, h, 8), '#9fb0a6', { at: [x, h / 2, z], rot: [z, 0, -x], finish: 'smooth', tex: 'skin' });
    shroom.add(lathe([[0.001, r * 0.85], [r * 0.6, r * 0.62], [r, r * 0.08], [r * 0.9, 0]], 12), '#2c6f74', { at: [x, h, z], rot: [z, 0, -x], finish: 'smooth', tex: 'skin' });
    shroom.add(cyl(r * 0.86, r * 0.3, r * 0.14, 12), '#46e0c8', { at: [x, h - r * 0.03, z], rot: [z, 0, -x], finish: 'glow', power: 1.5 });
  }

  const log = new Kit(16);
  log.add(cyl(0.24, 0.31, 2.7, 11), '#4a3b2f', { at: [0, 0.24, 0], rot: [0, 0, Math.PI / 2 - 0.05], tex: 'bark' });
  for (const s of [-1, 1]) log.add(cyl(0.2, 0.2, 0.02, 11), '#8a6d4c', { at: [s * 1.355, 0.24 + s * 0.068, 0], rot: [0, 0, Math.PI / 2 - 0.05], tex: 'wood', shade: 0 });
  log.add(horn([[0.4, 0.35, 0.1], [0.55, 0.75, 0.3], [0.5, 1.05, 0.5]], 0.07), '#4a3b2f', { tex: 'bark' });

  const scatter = (count: number, min: number, max: number, scale: [number, number], keep: (p: THREE.Vector3) => boolean = () => true) => {
    const spots: Spot[] = [];
    for (let tries = 0; tries < count * 60 && spots.length < count; tries++) {
      const p = polar(min + Math.sqrt(random()) * (max - min), random() * Math.PI * 2);
      if (isTrodden(p.x, p.z) || p.distanceTo(LAKE.center) < LAKE.radius * 1.05 || !keep(p)) continue;
      p.y = heightAt(p.x, p.z);
      spots.push({ p, s: scale[0] + random() * (scale[1] - scale[0]), r: random() * 6.28, tint: new THREE.Color().setScalar(0.75 + random() * 0.45) });
    }
    return spots;
  };
  // Cmentarz leży między tawerną a wieżą i na skraju za kuźnią.
  const yard = (p: THREE.Vector3) => Math.min(p.distanceTo(polar(16, -2.2)), p.distanceTo(polar(18, -0.95)), p.distanceTo(polar(19, 1.57))) < 4.2;
  const graves = scatter(17, 9, 24, [0.8, 1.15], yard);
  const crosses = scatter(12, 9, 24, [0.8, 1.2], yard);
  const tombs = [...graves, ...crosses];
  for (const spot of tombs) spot.r = (random() - 0.5) * 0.7 + 0.15;
  spread(tombs.map((spot) => spot.p), 1.9);
  for (const { p, s } of tombs) {
    p.y = heightAt(p.x, p.z);
    block(p, s * 0.3);
  }
  const damp = (p: THREE.Vector3) => Math.min(p.distanceTo(LAKE.center) - LAKE.radius, p.distanceTo(polar(15, 0.94)) - 5, Math.max(20 - p.length(), 0)) < 3.4;

  const group = new THREE.Group();
  group.add(
    instances(stone.build(), scatter(95, 9, 36, [0.35, 1.7])),
    instances(grave.build(), graves),
    instances(cross.build(), crosses),
    instances(skull.build(), scatter(22, 8, 24, [0.9, 1.3])),
    instances(shroom.build(), scatter(74, 9, 33, [0.7, 1.7], damp), false),
    instances(log.build(), scatter(9, 21, 33, [0.8, 1.3])),
    createRuins(),
    createCitadel(),
  );
  return group;
}

/** Rozsuwa punkty, żeby między każdymi dwoma dało się przejść. */
function spread(points: THREE.Vector3[], apart: number): void {
  const push = new THREE.Vector3();
  for (let pass = 0; pass < 40; pass++) {
    for (const [i, a] of points.entries()) {
      for (const b of points.slice(i + 1)) {
        push.subVectors(a, b).setY(0);
        const gap = apart - push.length();
        if (gap <= 0) continue;
        push.setLength(gap / 2);
        a.add(push);
        b.sub(push);
      }
    }
  }
}

/** Złamane kolumny i zerwany łuk dawnej świątyni. */
function createRuins(): THREE.Group {
  const kit = new Kit(15);
  const color = '#63646a';
  const column = (at: Vec3, height: number, lean: number) => {
    kit.add(box(1, 0.3, 1), '#515258', { at: [at[0], 0.15, at[2]], tex: 'stone' });
    const drums = Math.ceil(height / 0.7);
    for (let i = 0; i < drums; i++) {
      kit.add(cyl(0.34, 0.36, 0.68, 14), color, { at: [at[0] + lean * i * 0.05, 0.64 + i * 0.7, at[2]], rot: [0, i, lean * 0.05], shade: 0.3, tex: 'stone' });
    }
  };
  for (const [angle, radius, height] of [[1.35, 20.5, 1.1], [1.62, 21.6, 1.5], [1.85, 20.8, 1.4], [0.25, 21, 3.4], [0.08, 22, 1.9]] as const) {
    const p = polar(radius, angle);
    column([p.x, 0, p.z], height, kit.random() - 0.5);
  }
  for (let i = 0; i < 9; i++) {
    const p = polar(19.5 + kit.random() * 3, 1.3 + kit.random() * 0.7);
    kit.add(i % 3 ? rock(0.3 + kit.random() * 0.25) : cyl(0.34, 0.34, 0.9, 14), color, { at: [p.x, 0.2, p.z], rot: [i, i * 2, Math.PI / 2], tex: 'stone' });
  }
  return kit.build();
}

/** Zamek na skale w oddali. Widać go z niska: w rozmowie, na ekranie startowym i w trybie zdjęć. */
function createCitadel(): THREE.Group {
  const kit = new Kit(19);
  const [stone, dark, roof] = ['#3f434d', '#2f323b', '#232b3a'];
  const tower = (x: number, z: number, base: number, r: number, height: number, cap: number) => {
    const shell = new Kit(Math.round(x * 7 + z * 13 + 400));
    masonry(shell, { y: base, height, r0: r * 1.08, r1: r * 0.92, stones: 12, course: 1.25, color: stone, depth: 0.7 });
    shell.add(cyl(r * 1.2, r * 0.95, 0.9, 12), dark, { at: [0, base + height + 0.3, 0], tex: 'stone' });
    spire(shell, { y: base + height + 0.7, r: r * 1.24, height: cap, rows: 7, color: roof, seg: 12 });
    for (let i = 0; i < 5; i++) {
      const a = 1.2 + (i % 3) * 0.55;
      shell.add(box(0.34, 1.1, 0.12), '#ffae54', { at: [Math.cos(a) * r * 1.04, base + 3 + i * height * 0.17, Math.sin(a) * r * 1.04], rot: [0, Math.PI / 2 - a, 0], finish: 'glow', power: 1.7 });
    }
    const mesh = shell.build();
    mesh.position.set(x, 0, z);
    group.add(mesh);
  };
  const group = new THREE.Group();
  // Skalny cokół, na którym stoi.
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const r = i % 2 ? 9 : 5;
    kit.add(rock(5.4 + kit.random() * 2.4), '#33363f', { at: [Math.cos(a) * r, 3 + kit.random() * 4, Math.sin(a) * r * 0.75], scale: [0.9, 1.6, 0.9], rot: [0, i, 0.1], tex: 'stone', shade: 0.6 });
  }
  kit.add(box(13, 7, 7), stone, { at: [0, 15.5, 0], tex: 'brick' });
  gable(kit, { at: [0, 19, 0], width: 14, depth: 8.6, height: 5.4, rows: 9, cols: 16, color: roof });
  for (let i = -2; i <= 2; i++) kit.add(box(0.5, 1.9, 0.1), '#ffb25c', { at: [i * 2.1, 16, 3.53], finish: 'glow', power: 1.9 });
  for (let i = 0; i < 15; i++) kit.add(box(0.8, 0.9, 0.7), dark, { at: [-9.4 + i * 1.34, 13.6, 5.2], tex: 'stone' });
  kit.add(box(19.6, 4.6, 0.9), stone, { at: [0, 11, 5.2], tex: 'brick' });
  group.add(kit.build());
  tower(-7.6, 1.2, 10, 2, 14.5, 8.5);
  tower(7.4, 0.6, 10, 2.2, 12, 8);
  tower(1.6, -3.6, 12, 2.7, 19, 11.5);
  tower(-3.4, -4, 12, 1.5, 15, 7.5);
  tower(10.6, 4.6, 7, 1.4, 8.6, 5);
  tower(-10.4, 4.8, 7, 1.5, 8, 5);
  group.position.copy(polar(74, -1.28)).setY(8);
  group.rotation.y = 0.16;
  group.traverse((o) => { o.castShadow = false; });
  return group;
}

/** Drewniany płot i drogowskaz przy drodze, żeby skraj obozu miał ludzką rękę. */
export function createFences(): THREE.Group {
  const kit = new Kit(23);
  const wood = '#4a3a2c';
  const rail = (from: THREE.Vector3, to: THREE.Vector3) => {
    const along = to.clone().sub(from);
    const [length, turn] = [along.length(), Math.atan2(-along.z, along.x)];
    const count = Math.max(1, Math.round(length / 1.5));
    for (let i = 0; i <= count; i++) {
      const p = from.clone().addScaledVector(along, i / count);
      kit.add(cyl(0.055, 0.075, 1.05 + kit.random() * 0.2, 7), wood, { at: [p.x, 0.5, p.z], rot: [(kit.random() - 0.5) * 0.16, 0, (kit.random() - 0.5) * 0.16], tex: 'bark' });
    }
    for (const y of [0.42, 0.78]) {
      const mid = from.clone().add(to).multiplyScalar(0.5);
      kit.add(box(length + 0.2, 0.09, 0.055), wood, { at: [mid.x, y + (kit.random() - 0.5) * 0.08, mid.z], rot: [0, turn, (kit.random() - 0.5) * 0.05], tex: 'wood' });
    }
  };
  for (const [from, to, r] of [[0.34, 0.6, 18.9], [1.24, 1.5, 18.6], [1.62, 1.86, 18.6], [2.56, 2.72, 18.7], [-0.72, -0.5, 19.2], [-2.7, -2.5, 19]] as const) {
    rail(polar(r, from), polar(r, (from + to) / 2));
    rail(polar(r, (from + to) / 2), polar(r, to));
  }
  const at = SIGNPOST;
  kit.add(cyl(0.07, 0.1, 2.3, 8), wood, { at: [at.x, 1.15, at.z], tex: 'bark' });
  for (const [y, turn, tone] of [[1.95, 0.95, '#6b5136'], [1.6, 2.2, '#5d4630'], [1.25, -0.4, '#6b5136']] as const) {
    kit.add(plate([[-0.1, -0.13], [0.72, -0.13], [0.9, 0], [0.72, 0.13], [-0.1, 0.13]], 0.05), tone, { at: [at.x, y, at.z], rot: [0, turn, 0.03], tex: 'wood' });
  }
  kit.add(cone(0.12, 0.16, 7), '#2d2620', { at: [at.x, 2.36, at.z], tex: 'wood' });
  addLamp(polar(74, -1.28).setY(24), '#ff9a44', 60, 26);
  return kit.build();
}

/** Tablica wypraw: daszek, deski i kartki z lakową pieczęcią. */
export function createBoard(): THREE.Group {
  const kit = new Kit(27);
  const [wood, dark, iron] = ['#5a4430', '#33271d', '#47474c'];
  for (const s of [-1, 1]) {
    kit.add(cyl(0.085, 0.12, 2.75, 8), dark, { at: [s * 1.08, 1.37, 0], rot: [0, 0, s * 0.02], tex: 'bark' });
    kit.add(rock(0.24), '#4b4b50', { at: [s * 1.08, 0.05, 0.05], scale: [1.3, 0.6, 1.1], tex: 'stone' });
    kit.add(box(0.07, 0.07, 0.62), dark, { at: [s * 1.08, 2.34, 0.18], rot: [-0.72, 0, 0], tex: 'wood' });
  }
  for (let i = 0; i < 5; i++) kit.add(box(2.06, 0.285, 0.07), wood, { at: [0, 0.98 + i * 0.3, 0], rot: [0, 0, (kit.random() - 0.5) * 0.025], tex: 'wood', jitter: 0.2 });
  for (const y of [0.8, 2.36]) kit.add(box(2.2, 0.09, 0.15), dark, { at: [0, y, 0.01], tex: 'wood' });
  gable(kit, { at: [0, 2.5, 0.04], width: 2.9, depth: 1.25, height: 0.6, rows: 4, cols: 13, color: '#2f2926' });
  const notes: [x: number, y: number, w: number, h: number, tilt: number][] = [
    [-0.7, 1.86, 0.42, 0.55, 0.06], [-0.17, 1.92, 0.36, 0.45, -0.05], [0.34, 1.8, 0.45, 0.62, 0.03], [0.8, 1.94, 0.31, 0.4, -0.09],
    [-0.74, 1.2, 0.36, 0.45, -0.07], [-0.2, 1.24, 0.47, 0.56, 0.04], [0.36, 1.12, 0.35, 0.41, 0.09], [0.78, 1.3, 0.34, 0.47, -0.03],
  ];
  for (const [i, [x, y, w, h, tilt]] of notes.entries()) {
    kit.add(box(w, h, 0.014), i % 3 ? '#d3c39b' : '#c2ae82', { at: [x, y, 0.05], rot: [-0.05, 0, tilt], finish: 'smooth', tex: 'skin', shade: 0.25 });
    for (let k = 0; k < 4; k++) kit.add(box(w * (k === 3 ? 0.42 : 0.72), 0.017, 0.004), '#54432f', { at: [x - (k === 3 ? w * 0.14 : 0), y + h * (0.27 - k * 0.15), 0.064 + (0.27 - k * 0.15) * -0.02], rot: [-0.05, 0, tilt], finish: 'smooth', shade: 0 });
    if (i % 2 === 0) kit.add(cyl(0.036, 0.04, 0.02, 10), '#8e1f18', { at: [x + w * 0.28, y - h * 0.34, 0.075], rot: [Math.PI / 2, 0, 0], finish: 'smooth' });
    else kit.add(ball(0.016, 6), iron, { at: [x, y + h * 0.42, 0.07], finish: 'metal' });
  }
  // Sztylet, którym ktoś przybił najpilniejsze zlecenie.
  kit.add(box(0.035, 0.035, 0.2), '#3a2116', { at: [0.36, 2.03, 0.28], rot: [-0.25, 0, 0], tex: 'leather' });
  kit.add(box(0.15, 0.03, 0.03), iron, { at: [0.36, 2.01, 0.18], finish: 'metal' });
  kit.add(cone(0.024, 0.2, 4), '#8d9096', { at: [0.36, 1.985, 0.09], rot: [-Math.PI / 2 - 0.25, 0, 0], finish: 'metal' });
  // Latarnia na haku.
  kit.add(horn([[1.08, 2.2, 0.05], [1.35, 2.34, 0.05], [1.52, 2.2, 0.05]], 0.035), iron, { finish: 'metal' });
  kit.add(ring(0.05, 0.012, 10), iron, { at: [1.5, 2.14, 0.05], finish: 'metal' });
  for (const y of [2.06, 1.76]) kit.add(box(0.22, 0.04, 0.22), iron, { at: [1.5, y, 0.05], finish: 'metal' });
  kit.add(cone(0.15, 0.12, 4), iron, { at: [1.5, 2.12, 0.05], rot: [0, Math.PI / 4, 0], finish: 'metal' });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) kit.add(box(0.022, 0.28, 0.022), iron, { at: [1.5 + x * 0.09, 1.91, 0.05 + z * 0.09], finish: 'metal' });
  kit.add(box(0.13, 0.22, 0.13), '#ffb04e', { at: [1.5, 1.9, 0.05], finish: 'glow', power: 2.1 });
  const board = kit.build();
  board.position.copy(BOARD.at);
  board.rotation.y = BOARD.turn;
  board.updateMatrixWorld();
  addLamp(board.localToWorld(new THREE.Vector3(1.35, 1.85, 0.5)), '#ffad55', 4.2, 6.5);
  return board;
}
