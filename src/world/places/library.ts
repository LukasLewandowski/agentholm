import * as THREE from 'three';
import { Kit, ball, box, cone, cyl, gem, horn, masonry, plate, ring, spire } from '../kit.ts';
import { addLamp } from '../render/frame.ts';
import { type Fx, type Place, litWindow, rand, site, slotsAt, vec } from './place.ts';

const STONE = '#4f5056';
const DARK_STONE = '#3b3c42';
const ROOF = '#26344a';
const IRON = '#55565c';
const MAGIC = '#3f8fd0';

/** Wieża Maga: wyszukiwanie i czytanie. Agenci odprawiają rytuał przy krysztale wiedzy. */
export function createLibrary(fx: Fx): Place {
  const group = site('library');
  const kit = new Kit(11);
  const tower = new Kit(12);

  masonry(tower, { y: 0, height: 1.35, r0: 2.75, r1: 2.45, stones: 22, course: 0.45, color: DARK_STONE });
  masonry(tower, { y: 1.35, height: 6.75, r0: 2.1, r1: 1.62, stones: 20, course: 0.45, color: STONE });
  // Przypory zwężające się ku górze.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    for (const [y, h, out, d] of [[1.3, 2.6, 2.35, 0.9], [3.4, 1.8, 2.12, 0.62], [4.9, 1.4, 1.95, 0.4]] as const) {
      tower.add(box(0.46, h, d), DARK_STONE, { at: [Math.sin(a) * out, y, Math.cos(a) * out], rot: [0, a, 0], shade: 0.35 });
      tower.add(box(0.5, 0.2, d * 1.15), '#303137', { at: [Math.sin(a) * out, y + h / 2, Math.cos(a) * out], rot: [0.35, a, 0] });
    }
  }
  // Wysunięte piętro na kamiennych szponach.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    tower.add(horn([[0, 7.1, 0], [Math.sin(a) * 0.25, 7.5, Math.cos(a) * 0.25], [Math.sin(a) * 0.72, 8.05, Math.cos(a) * 0.72]], 0.24), DARK_STONE, { at: [Math.sin(a) * 1.55, 0, Math.cos(a) * 1.55] });
  }
  tower.add(cyl(2.42, 2.3, 0.24, 20), '#45464c', { at: [0, 8.15, 0] });
  masonry(tower, { y: 8.25, height: 1.8, r0: 2.1, r1: 2.1, stones: 19, course: 0.45, color: STONE });
  tower.add(cyl(2.5, 2.3, 0.2, 20), '#303137', { at: [0, 10.1, 0] });
  spire(tower, { y: 10.15, r: 2.62, height: 7.4, rows: 17, color: ROOF, seg: 22 });
  // Pinakle wokół iglicy.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    const [x, z] = [Math.sin(a) * 2.32, Math.cos(a) * 2.32];
    tower.add(cyl(0.2, 0.26, 1.25, 6), DARK_STONE, { at: [x, 10.3, z] });
    spire(tower, { y: 10.9, r: 0.34, height: 1.7, rows: 5, color: ROOF, seg: 6, at: [x, 0, z] });
  }
  tower.add(cyl(0.03, 0.07, 1.4, 6), IRON, { at: [0, 18, 0], finish: 'metal' });
  tower.add(ring(0.24, 0.03, 16), IRON, { at: [0, 18.1, 0], finish: 'metal' });
  tower.add(gem(0.17), MAGIC, { at: [0, 18.1, 0], scale: [0.7, 1.4, 0.7], finish: 'glow', power: 3 });
  for (const a of [-1, -0.1, 0.8, 2.3, -2.3]) litWindow(tower, [Math.sin(a) * 2.1, 9.15, Math.cos(a) * 2.1], a, 0.3, 1.05, '#4c86b8');
  for (const [a, y] of [[0.05, 6.2], [-0.95, 4.1], [1.1, 3.3]] as const) litWindow(tower, [Math.sin(a) * 1.86, y, Math.cos(a) * 1.86], a, 0.24, 0.95);
  // Ostrołukowe wrota.
  tower.add(plate([[-0.95, 0], [0.95, 0], [0.95, 1.7], [0.6, 2.45], [0, 3], [-0.6, 2.45], [-0.95, 1.7]], 0.5), DARK_STONE, { at: [0, 0.4, 2.2] });
  tower.add(plate([[-0.62, 0], [0.62, 0], [0.62, 1.55], [0.36, 2.1], [0, 2.45], [-0.36, 2.1], [-0.62, 1.55]], 0.1), '#211812', { at: [0, 0.45, 2.46] });
  for (const y of [1, 1.9]) tower.add(box(1.16, 0.09, 0.05), IRON, { at: [0, y, 2.53], finish: 'metal' });
  for (let i = 0; i < 4; i++) tower.add(box(2.5 - i * 0.26, 0.16, 0.42), '#45464c', { at: [0, 0.08 + i * 0.13, 3.5 - i * 0.3] });
  const main = tower.build();
  main.position.set(0, 0, -2.6);

  // Boczna wieżyczka.
  const side = new Kit(13);
  side.add(horn([[0, 6, 0], [0, 4.4, 0], [-0.7, 2.9, -0.3]], 0.72), DARK_STONE);
  masonry(side, { y: 5.4, height: 2.7, r0: 0.74, r1: 0.78, stones: 11, course: 0.38, color: STONE, depth: 0.28 });
  spire(side, { y: 8.05, r: 1.02, height: 3.7, rows: 10, color: ROOF, seg: 13 });
  side.add(cyl(0.02, 0.04, 0.6, 5), IRON, { at: [0, 11.9, 0], finish: 'metal' });
  litWindow(side, [0.5, 6.8, 0.52], Math.PI / 4, 0.2, 0.75);
  const turret = side.build();
  turret.position.set(1.75, 0, 0.95);
  main.add(turret);

  // Żelazne kandelabry, pulpit i sterty zniszczonych ksiąg.
  for (const [x, z] of [[-3.1, 0.6], [3.1, 0.6], [-3.4, 4.6], [3.4, 4.6]] as const) {
    kit.add(cyl(0.035, 0.05, 1.7, 6), IRON, { at: [x, 0.85, z], finish: 'metal' });
    for (let i = 0; i < 3; i++) kit.add(horn([[0, 0.02, 0], [Math.cos(i * 2.1) * 0.2, 0.05, Math.sin(i * 2.1) * 0.2], [Math.cos(i * 2.1) * 0.34, -0.02, Math.sin(i * 2.1) * 0.34]], 0.04), IRON, { at: [x, 0.02, z], finish: 'metal' });
    for (const o of [-0.24, 0, 0.24]) {
      kit.add(cyl(0.05, 0.06, 0.28, 7), '#8d8468', { at: [x + o, 1.78 + (o ? 0 : 0.14), z], finish: 'smooth' });
      kit.add(ball(0.045, 6), '#ffa548', { at: [x + o, 2 + (o ? 0 : 0.14), z], scale: [0.8, 1.7, 0.8], finish: 'glow', power: 2.6 });
    }
    kit.add(box(0.6, 0.04, 0.05), IRON, { at: [x, 1.63, z], finish: 'metal' });
  }
  const leather = ['#3a1d18', '#1f2b3d', '#24301f', '#3d3020', '#2c2133'];
  for (const [x, z, n] of [[-2.7, -0.2, 6], [2.5, -0.1, 4], [-3.9, 2.5, 3]] as const) {
    for (let i = 0; i < n; i++) {
      const rot: [number, number, number] = [0, kit.random() * 1.6, 0];
      kit.add(box(0.56, 0.14, 0.42), leather[i % 5]!, { at: [x + kit.random() * 0.08, 0.08 + i * 0.145, z], rot });
      kit.add(box(0.52, 0.09, 0.43), '#8b8064', { at: [x + 0.02, 0.08 + i * 0.145, z + 0.01], rot });
    }
  }
  // Postument i krąg runiczny.
  kit.add(cyl(1.12, 1.25, 0.18, 8), DARK_STONE, { at: [0, 0.09, 2.6] });
  kit.add(cyl(0.34, 0.62, 0.7, 8), STONE, { at: [0, 0.5, 2.6] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78;
    kit.add(horn([[Math.sin(a) * 0.32, 0.75, Math.cos(a) * 0.32], [Math.sin(a) * 0.62, 1.15, Math.cos(a) * 0.62], [Math.sin(a) * 0.36, 1.8, Math.cos(a) * 0.36]], 0.1), IRON, { at: [0, 0, 2.6], finish: 'metal' });
  }
  kit.add(ring(2.55, 0.028, 60), MAGIC, { at: [0, 0.05, 2.6], rot: [Math.PI / 2, 0, 0], finish: 'glow', power: 1 });
  kit.add(ring(1.5, 0.02, 48), MAGIC, { at: [0, 0.05, 2.6], rot: [Math.PI / 2, 0, 0], finish: 'glow', power: 1 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    kit.add(box(0.045, 0.02, 0.26 + (i % 3) * 0.14), MAGIC, { at: [Math.sin(a) * 2, 0.05, 2.6 + Math.cos(a) * 2], rot: [0, a + (i % 4) * 0.5, 0], finish: 'glow', power: 1 });
  }
  group.add(main, kit.build());

  const crystalKit = new Kit(14);
  crystalKit.add(gem(0.4), MAGIC, { scale: [0.62, 1.9, 0.62], finish: 'glow', power: 1.5 });
  crystalKit.add(cone(0.14, 0.7, 5), MAGIC, { at: [0.24, -0.2, 0.05], rot: [0, 0, -0.35], finish: 'glow', power: 1.1 });
  crystalKit.add(cone(0.11, 0.55, 5), MAGIC, { at: [-0.22, -0.25, -0.05], rot: [0, 0, 0.4], finish: 'glow', power: 1 });
  const crystal = crystalKit.build();
  const crystalMesh = crystal.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  const crystalMaterial = (crystalMesh.material = crystalMesh.material.clone());
  crystal.position.set(0, 1.95, 2.6);
  group.add(crystal);

  const light = new THREE.PointLight(MAGIC, 20, 14, 1.7);
  light.position.set(0, 2.4, 3.1);
  group.add(light);
  addLamp(group.localToWorld(vec(-3.1, 2.2, 0.6)), '#ffa548', 3.4, 6);
  addLamp(group.localToWorld(vec(3.1, 2.2, 0.6)), '#ffa548', 3.4, 6);

  const slots = slotsAt(group, [
    [-1.95, 1.75, 0, 2.6], [1.95, 1.75, 0, 2.6], [-2.05, 3.8, 0, 2.6], [2.05, 3.8, 0, 2.6], [0, 5.1, 0, 2.6], [-3.5, 2.6, 0, 2.6], [3.5, 2.7, 0, 2.6],
  ]);
  const origin = group.localToWorld(vec(0, 1.95, 2.6));
  let power = 0;
  let due = 0;

  return {
    group,
    light,
    slots,
    update(dt, t, busy) {
      power = THREE.MathUtils.damp(power, Math.min(busy, 3), 2.5, dt);
      crystal.rotation.y += dt * (0.25 + power * 0.7);
      crystal.position.y = 1.95 + Math.sin(t * 0.9) * 0.07;
      crystalMaterial.color.setScalar(0.7 + power * 0.55 + Math.sin(t * 2.1) * 0.1);
      light.intensity = 15 + power * 20 + Math.sin(t * 2.1) * 2;
      due += dt * (2 + power * 16);
      while (due > 1) {
        due--;
        const a = Math.random() * 6.28;
        const r = rand(0.6, 2.6);
        fx.glow.emit({
          position: origin.clone().add(vec(Math.cos(a) * r, -1.85, Math.sin(a) * r)),
          velocity: vec(-Math.cos(a) * r * 0.3, rand(0.5, 1.2), -Math.sin(a) * r * 0.3),
          color: MAGIC, size: rand(0.06, 0.14), life: rand(1.2, 2.4), power: 2.2,
        });
      }
    },
    strike(slot) {
      // Smugi mocy płyną od postaci do kryształu.
      const from = slots[slot % slots.length]!.position;
      for (let i = 0; i < 12; i++) {
        const start = from.clone().add(vec(rand(-0.2, 0.2), rand(1.5, 2.1), rand(-0.2, 0.2)));
        fx.glow.emit({ position: start, velocity: origin.clone().sub(start).multiplyScalar(rand(0.7, 1.2)), color: '#7cc0ee', size: rand(0.1, 0.22), life: 0.95, power: 2 });
      }
    },
  };
}
