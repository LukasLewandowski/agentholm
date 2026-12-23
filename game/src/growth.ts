import * as THREE from 'three';
import type { LocationId } from '../../shared/protocol.ts';
import { createFire } from '../../src/world/fire.ts';
import { Kit, type Vec3, ball, box, cone, cyl, gem, horn, plate, ring, rock, sheet } from '../../src/world/kit.ts';
import { block, localTo } from '../../src/world/layout.ts';
import { anvil } from '../../src/world/places/forge.ts';
import { type Fx, rand, site, vec } from '../../src/world/places/place.ts';

const GOLD = '#b5842f';
const IRON = '#4b4b51';
const WOOD = '#3a2b1f';
const BONE = '#a2967a';
const CRIMSON = '#6d1a18';
const RUNE = '#3fc48e';
const MAGIC = '#4f9fdc';
/** Tyle trwa wyrastanie nowego stopnia z ziemi. */
const RISE = 0.7;

type Move = (t: number) => void;
/** Jeden stopień rozbudowy. `add` przyjmuje części, które się ruszają. */
type Work = (kit: Kit, add: (part: THREE.Object3D, move?: Move) => void) => void;

/** Co przybywa w każdym miejscu. Nazwy tych rzeczy są w `WORKS` w rpg.ts. */
const BUILDS: Record<LocationId, [Work, Work, Work]> = {
  tavern: [
    (kit) => {
      for (const s of [-1, 1]) flag(kit, [s * 3.25, 4.6, 0.05], 0.95, 2.1, CRIMSON);
      const colors = [CRIMSON, '#8a6a2a', '#28405e', '#8f8463'];
      const rope = (u: number): Vec3 => [-4 + u * 8, 4.75 - Math.sin(u * Math.PI) * 1.05, 0.22];
      for (let i = 0; i < 17; i++) {
        const [x, y, z] = rope((i + 0.5) / 17);
        kit.add(plate([[-0.17, 0], [0.17, 0], [0, -0.42]], 0.02), colors[i % 4]!, { at: [x, y, z], rot: [kit.random() * 0.2, 0, Math.cos(((i + 0.5) / 17) * Math.PI) * -0.3], finish: 'smooth', tex: 'cloth', shade: 0.3, sway: 0.05 });
      }
      kit.add(strand(rope), '#5e503a', { tex: 'cloth' });
    },
    (kit) => {
      skull(kit, [0, 3.65, 0.1], 0.95);
      for (const s of [-1, 1]) {
        kit.add(cyl(0.06, 0.1, 4.6, 8), WOOD, { at: [s * 5, 2.3, 1.7], rot: [0, 0, s * -0.03], tex: 'bark' });
        kit.add(cone(0.11, 0.24, 7), IRON, { at: [s * 4.93, 4.7, 1.7], finish: 'metal' });
      }
      const rope = (u: number): Vec3 => [-4.93 + u * 9.86, 4.5 - Math.sin(u * Math.PI) * 0.95, 1.7 + Math.sin(u * Math.PI) * 0.35];
      kit.add(strand(rope), '#5e503a', { tex: 'cloth' });
      for (let i = 1; i < 10; i++) {
        const [x, y, z] = rope(i / 10);
        const color = i % 3 === 1 ? '#ff7a34' : i % 3 ? '#ffc05e' : '#ff9a42';
        kit.add(ball(0.15, 10), color, { at: [x, y - 0.27, z], scale: [1, 1.25, 1], finish: 'glow', power: 1.35 });
        for (const h of [-0.07, -0.47]) kit.add(cyl(0.075, 0.075, 0.05, 8), WOOD, { at: [x, y + h, z] });
      }
    },
    (kit) => {
      kit.place(dragon(), [1.1, 9.05, -2.6], 0.55, 1.15);
      for (const s of [-1, 1]) for (const y of [2.6, 4.68]) kit.add(gem(0.16), GOLD, { at: [s * 3.95, y, -0.1], scale: [0.8, 1.3, 0.8], finish: 'metal' });
      kit.add(ring(0.62, 0.05, 28), GOLD, { at: [0, 6.05, -0.3], scale: [0.72, 1, 1], finish: 'metal' });
    },
  ],
  forge: [
    (kit) => {
      kit.place(armour('#7d8088', '#8c2a22'), [-5.1, 0, 2.5], 0.5);
      for (const [x, color] of [[-3.1, CRIMSON], [-2.15, '#28405e'], [2.15, '#3a4a2a'], [3.1, '#7a5a24']] as const) shield(kit, [x, 2.68, -0.4], 0.37, 0, color);
    },
    (kit) => {
      // Skrzyżowane młoty na dachu, nad paszczą pieca.
      shield(kit, [0, 5.15, -1.15], 0.82, 0, '#2a2628', false);
      for (const s of [-1, 1]) {
        kit.add(cyl(0.055, 0.065, 2.3, 8), WOOD, { at: [0, 5.15, -0.98 + s * 0.05], rot: [0, 0, s * 0.72], tex: 'wood' });
        kit.add(box(0.66, 0.36, 0.34), GOLD, { at: [-Math.sin(s * 0.72) * 1.05, 5.15 + Math.cos(0.72) * 1.05, -0.98 + s * 0.05], rot: [0, 0, s * 0.72], finish: 'metal' });
      }
      kit.add(box(0.12, 1.4, 0.12), WOOD, { at: [0, 4.5, -1.35], rot: [-0.3, 0, 0], tex: 'wood' });
      for (let row = 0; row < 3; row++) for (let i = 0; i < 3 - row; i++) {
        kit.add(box(0.24, 0.16, 0.66), row === 2 ? '#c8a04a' : '#8d9098', { at: [5.35 + (i - (2 - row) / 2) * 0.29, 0.2 + row * 0.17, 0.35], rot: [0, 0.04 * i, 0], finish: 'metal' });
      }
      kit.add(box(1.1, 0.1, 0.8), WOOD, { at: [5.35, 0.06, 0.35], tex: 'wood' });
    },
    (kit) => {
      for (const s of [-1, 1]) {
        anvil(kit, s * 2.05, 2.3, GOLD, 0.03);
        kit.add(ring(0.62, 0.03, 32), '#ff8a34', { at: [s * 2.05, 0.05, 2.3], rot: [Math.PI / 2, 0, 0], finish: 'glow', power: 1.8 });
        for (let i = 0; i < 6; i++) kit.add(box(0.05, 0.02, 0.17), '#ff8a34', { at: [s * 2.05 + Math.sin(i * 1.047) * 0.75, 0.05, 2.3 + Math.cos(i * 1.047) * 0.75], rot: [0, i * 1.047 + 0.5, 0], finish: 'glow', power: 1.8 });
        // Złote grzebienie na okapie.
        kit.add(horn([[s * 3.9, 3.1, -0.5], [s * 4.35, 3.5, -0.35], [s * 4.3, 4.15, -0.3]], 0.13), GOLD, { finish: 'metal' });
      }
    },
  ],
  arena: [
    (kit) => {
      const colors = [CRIMSON, '#28405e', '#7a5a24', '#3a4a2a'];
      for (const [i, a] of [0.6, 1.4, 1.75, 2.1, -0.6, -0.95, -1.5, -1.85].entries()) shield(kit, [Math.sin(a) * 4.62, 1.22, Math.cos(a) * 4.62], 0.44, a + Math.PI, colors[i % 4]!);
    },
    (kit) => {
      for (const s of [-1, 1]) {
        kit.add(cyl(0.13, 0.2, 5.3, 8), WOOD, { at: [s * 2.8, 2.65, 4.9], rot: [0, 0, s * 0.03], tex: 'bark' });
        kit.add(horn([[s * 2.72, 5.2, 4.9], [s * 3.3, 5.7, 4.9], [s * 3.2, 6.5, 4.9]], 0.15), BONE, { finish: 'smooth', tex: 'bone' });
        for (const [y, turn] of [[4.95, 0.4], [4.8, -0.3]] as const) kit.add(ring(0.19, 0.045, 12), '#6d5c42', { at: [s * 2.76, y, 4.9], rot: [Math.PI / 2, turn, 0], tex: 'cloth' });
        flag(kit, [s * 1.55, 5, 4.92], 0.75, 1.55, CRIMSON);
      }
      kit.add(cyl(0.12, 0.12, 6.4, 8), WOOD, { at: [0, 5.12, 4.9], rot: [0, 0, Math.PI / 2], tex: 'bark' });
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) kit.add(ring(0.06, 0.018, 8), IRON, { at: [s * 0.3, 5 - i * 0.1, 4.95], rot: [0, (i % 2) * 1.57, 0], finish: 'metal' });
      skull(kit, [0, 4.45, 4.95], 1.15);
    },
    (kit) => {
      const a = 0.98;
      kit.place(champion(), [Math.sin(a) * 5.1, 0, Math.cos(a) * 5.1], a + Math.PI);
    },
  ],
  portal: [
    (kit) => {
      for (const [x, z, h] of [[5.1, -0.7, 1.5], [-5.1, -0.7, 1.3], [4.6, -3.2, 1.1], [-4.6, -3.2, 1.6], [0, -5.6, 1.4]] as const) {
        kit.add(cyl(0.17, 0.36, h, 5), '#34373a', { at: [x, h / 2, z], rot: [0.06, x, x * -0.015], shade: 0.5, tex: 'stone' });
        kit.add(rock(0.3), '#2c2f31', { at: [x + 0.25, 0.08, z + 0.2], tex: 'stone' });
        for (const [dy, w, tilt] of [[0.62, 0.32, 0], [0.7, 0.2, 0.8], [0.5, 0.18, -0.7]] as const) kit.add(box(0.045, w, 0.03), RUNE, { at: [x, h * dy, z + 0.3 - dy * 0.08], rot: [-0.13, 0, tilt], finish: 'glow', power: 1.9 });
      }
    },
    (_kit, add) => {
      const crown = new Kit(231);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const [x, z] = [Math.cos(a) * 1.75, Math.sin(a) * 1.75];
        crown.add(gem(0.2 + (i % 2) * 0.08), i % 2 ? RUNE : '#56d8c8', { at: [x, (i % 3) * 0.16, z], scale: [0.62, 1.9, 0.62], rot: [Math.sin(a) * 0.25, 0, Math.cos(a) * -0.25], finish: 'glow', power: 1.35 });
      }
      const mesh = crown.build();
      add(mesh, (t) => { mesh.position.set(0, 6.35 + Math.sin(t * 0.8) * 0.12, -1.7); mesh.rotation.y = t * 0.35; });
    },
    (kit, add) => {
      for (const [r, tube] of [[4.15, 0.03], [4.7, 0.022]] as const) kit.add(ring(r, tube, 72), RUNE, { at: [0, 0.05, -1.7], rot: [Math.PI / 2, 0, 0], finish: 'glow', power: 1.15 });
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        kit.add(box(0.05, 0.02, 0.2 + (i % 3) * 0.1), RUNE, { at: [Math.sin(a) * 4.42, 0.05, -1.7 + Math.cos(a) * 4.42], rot: [0, a + (i % 4) * 0.55, 0], finish: 'glow', power: 1.15 });
      }
      for (const s of [-1, 1]) {
        kit.add(cyl(0.2, 0.36, 1.2, 6), '#34373a', { at: [s * 2.75, 0.6, 0.45], tex: 'stone', shade: 0.4 });
        kit.add(cyl(0.44, 0.2, 0.32, 9), IRON, { at: [s * 2.75, 1.34, 0.45], finish: 'metal' });
        add(createFire(vec(s * 2.75, 1.38, 0.45), 0.95, 1.4, '#22c985'));
      }
    },
  ],
  library: [
    (_kit, add) => {
      for (const phase of [0, 1]) {
        const candles = new Kit(240 + phase);
        for (let i = 0; i < 7; i++) {
          const a = ((i + phase / 2) / 7) * Math.PI * 2;
          const r = 2.75 + candles.random() * 0.7;
          const [x, y, z] = [Math.cos(a) * r, candles.random() * 0.9, Math.sin(a) * r];
          candles.add(cyl(0.05, 0.055, 0.3, 8), '#b3a888', { at: [x, y, z], finish: 'smooth', tex: 'bone' });
          candles.add(ball(0.045, 7), '#ffb45c', { at: [x, y + 0.22, z], scale: [0.8, 1.9, 0.8], finish: 'glow', power: 3 });
        }
        const mesh = candles.build();
        add(mesh, (t) => { mesh.position.set(0, 2.45 + Math.sin(t * 0.7 + phase * 2.4) * 0.14, 2.6); mesh.rotation.y = Math.sin(t * 0.1) * 0.25 * (phase ? 1 : -1); });
      }
    },
    (_kit, add) => {
      const shelf = new Kit(242);
      const covers = ['#5a1f1a', '#22395a', '#2c4a2a', '#5e4424', '#3f2a52'];
      for (const [i, color] of covers.entries()) {
        const a = (i / covers.length) * Math.PI * 2;
        const book = new Kit(243 + i);
        // Otwarta księga: dwie okładki i kartki rozłożone jak skrzydła.
        for (const s of [-1, 1]) {
          book.add(box(0.36, 0.03, 0.5), color, { at: [s * 0.18, 0.05, 0], rot: [0, 0, s * 0.3], tex: 'leather' });
          book.add(box(0.33, 0.05, 0.45), '#b8ab87', { at: [s * 0.17, 0.09, 0], rot: [0, 0, s * 0.3], finish: 'smooth', tex: 'skin' });
          for (let k = 0; k < 4; k++) book.add(box(0.2, 0.004, 0.025), MAGIC, { at: [s * 0.18, 0.125, -0.13 + k * 0.085], rot: [0, 0, s * 0.3], finish: 'glow', power: 1.3 });
        }
        shelf.place(book, [Math.cos(a) * 1.75, (i % 2) * 0.35, Math.sin(a) * 1.75], -a - Math.PI / 2, 1.15);
      }
      const mesh = shelf.build();
      add(mesh, (t) => { mesh.position.set(0, 2.75 + Math.sin(t * 0.9) * 0.1, 2.6); mesh.rotation.y = -t * 0.28; });
    },
    (kit, add) => {
      for (const [i, r] of [1.02, 1.2].entries()) {
        const orbit = new Kit(250 + i);
        orbit.add(ring(r, 0.04, 44), GOLD, { finish: 'metal' }).add(ring(r, 0.03, 44), GOLD, { rot: [0, Math.PI / 2, 0], finish: 'metal' });
        for (let k = 0; k < 12; k++) orbit.add(box(0.03, 0.12, 0.09), GOLD, { at: [Math.cos(k * 0.524) * r, Math.sin(k * 0.524) * r, 0], rot: [0, 0, k * 0.524], finish: 'metal' });
        orbit.add(ball(0.13, 12), i ? '#ffb45c' : '#d65a8c', { at: [r, 0, 0], finish: 'glow', power: 1.5 });
        const mesh = orbit.build();
        add(mesh, (t) => { mesh.position.set(0, 1.98, 2.6); mesh.rotation.set(0.5 + i * 0.7, t * (i ? -0.32 : 0.45), 0.3 - i * 0.5); });
      }
      for (let i = 0; i < 4; i++) kit.add(gem(0.13), GOLD, { at: [Math.cos(i * 1.571 + 0.785) * 1.12, 0.32, 2.6 + Math.sin(i * 1.571 + 0.785) * 1.12], scale: [0.7, 1.6, 0.7], finish: 'metal' });
    },
  ],
};

/** Obóz rośnie razem z ukończoną pracą: w każdym miejscu przybywa rzeczy, które na nią wskazują. */
export class Growth {
  readonly root = new THREE.Group();
  private sites = new Map<LocationId, { group: THREE.Group; stage: number }>();
  private moves: Move[] = [];
  private rising: { group: THREE.Group; age: number }[] = [];
  private fx: Fx;

  constructor(fx: Fx) {
    this.fx = fx;
  }

  /** Rozbudowuje obóz do podanych stopni. Zwraca miejsca, które właśnie urosły. */
  set(stages: Record<LocationId, number>): LocationId[] {
    const grown: LocationId[] = [];
    for (const [id, stage] of Object.entries(stages) as [LocationId, number][]) {
      let place = this.sites.get(id);
      if (!place) this.sites.set(id, (place = { group: site(id), stage: 0 }));
      this.root.add(place.group);
      if (stage <= place.stage) continue;
      const kit = new Kit(200 + place.stage);
      const group = new THREE.Group();
      for (const work of BUILDS[id].slice(place.stage, stage)) work(kit, (part, move) => {
        group.add(part);
        if (move) this.moves.push(move);
      });
      group.add(kit.build());
      place.group.add(group);
      if (id === 'forge' && place.stage === 0) block(localTo('forge', -5.1, 2.5), 0.35);
      if (id === 'tavern' && place.stage < 2 && stage > 1) for (const s of [-1, 1]) block(localTo('tavern', s * 5, 1.7), 0.12);
      place.stage = stage;
      grown.push(id);
      this.rising.push({ group, age: 0 });
    }
    return grown;
  }

  /** Iskry i kurz w miejscu, które właśnie urosło. */
  celebrate(id: LocationId): void {
    for (let i = 0; i < 110; i++) {
      const at = localTo(id, rand(-4, 4), rand(-1.5, 4)).setY(rand(0.1, 2.5));
      this.fx.glow.emit({ position: at, velocity: vec(rand(-0.6, 0.6), rand(1.5, 5), rand(-0.6, 0.6)), color: i % 5 ? '#ffc05a' : '#fff2cf', size: rand(0.05, 0.13), life: rand(0.9, 2.2), sway: 0.6, power: 3.6 });
      if (i % 4 === 0) this.fx.smoke.emit({ position: at.clone().setY(0.2), velocity: vec(rand(-1.4, 1.4), rand(0.2, 0.8), rand(-1.4, 1.4)), color: '#5d4e3a', size: 0.7, grow: 3, life: 1.5, alpha: 0.32 });
    }
  }

  update(dt: number, t: number): void {
    for (const move of this.moves) move(t);
    for (const item of [...this.rising]) {
      item.age += dt;
      const k = Math.min(item.age / RISE, 1);
      // Lekko przestrzela i wraca, jak coś wbitego w ziemię.
      item.group.scale.y = k < 1 ? 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2 : 1;
      if (k === 1) this.rising.splice(this.rising.indexOf(item), 1);
    }
  }
}

/** Sznur po krzywej `at(0..1)`. */
function strand(at: (u: number) => Vec3): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => new THREE.Vector3(...at(i / 12))));
  return new THREE.TubeGeometry(curve, 24, 0.018, 5);
}

/** Chorągiew ze złotym mieczem, wisząca od `at` w dół, przodem do +Z. */
function flag(kit: Kit, [x, y, z]: Vec3, w: number, h: number, color: string): void {
  kit.add(sheet(8, 9, (u, v) => {
    const aside = Math.abs(u * 2 - 1);
    return [x + (u - 0.5) * w, y - v * h * (0.8 + 0.3 * aside), z + Math.sin(v * 5 + u * 2.4) * 0.045 * v];
  }), color, { finish: 'smooth', tex: 'cloth', shade: 0.45 });
  kit.add(cyl(0.045, 0.045, w + 0.22, 8), GOLD, { at: [x, y + 0.02, z], rot: [0, 0, Math.PI / 2], finish: 'metal' });
  const k = h * 0.42;
  for (const side of [-1, 1]) {
    const front = z + side * 0.075;
    kit.add(plate([[-0.045, 0], [0.045, 0], [0.04, -k * 0.86], [0, -k], [-0.04, -k * 0.86]], 0.02), GOLD, { at: [x, y - h * 0.27, front], finish: 'metal' });
    kit.add(box(w * 0.42, 0.055, 0.03), GOLD, { at: [x, y - h * 0.27, front], finish: 'metal' });
    kit.add(gem(0.07), GOLD, { at: [x, y - h * 0.15, front], scale: [0.8, 1.5, 0.5], finish: 'metal' });
  }
}

/** Okrągła tarcza zwrócona w stronę `turn`. */
function shield(kit: Kit, [x, y, z]: Vec3, r: number, turn: number, color: string, marked = true): void {
  const out = (d: number): Vec3 => [x + Math.sin(turn) * d, y, z + Math.cos(turn) * d];
  kit.add(cyl(r, r, 0.07, 22), color, { at: [x, y, z], rot: [Math.PI / 2, 0, -turn], tex: 'wood' });
  kit.add(ring(r, 0.045, 26), IRON, { at: out(0.02), rot: [0, turn, 0], finish: 'metal' });
  if (!marked) return;
  for (const tilt of [0.785, -0.785]) kit.add(box(r * 1.8, 0.075, 0.03), '#9a8a5c', { at: out(0.045), rot: [0, turn, tilt], tex: 'wood' });
  kit.add(ball(r * 0.26, 12), IRON, { at: out(0.05), finish: 'metal' });
}

/** Rogata czaszka smoka, pyskiem do +Z. */
function skull(kit: Kit, [x, y, z]: Vec3, s: number): void {
  const at = (a: number, b: number, c: number): Vec3 => [x + a * s, y + b * s, z + c * s];
  kit.add(ball(0.32 * s, 16), BONE, { at: at(0, 0.12, 0), scale: [1, 0.85, 1.05], finish: 'smooth', tex: 'bone', shade: 0.4 });
  kit.add(box(0.36 * s, 0.2 * s, 0.62 * s), BONE, { at: at(0, 0, 0.42), rot: [0.16, 0, 0], tex: 'bone' });
  kit.add(box(0.28 * s, 0.09 * s, 0.56 * s), '#8a7f66', { at: at(0, -0.24, 0.34), rot: [0.42, 0, 0], tex: 'bone' });
  for (const m of [-1, 1]) {
    kit.add(ball(0.1 * s, 10), '#0b0908', { at: at(m * 0.18, 0.13, 0.26), finish: 'smooth', shade: 0 });
    kit.add(ball(0.036 * s, 7), '#ff6a24', { at: at(m * 0.19, 0.13, 0.345), finish: 'glow', power: 3 });
    kit.add(horn([at(m * 0.2, 0.26, -0.05), at(m * 0.72, 0.52, -0.16), at(m * 1.08, 1.02, -0.02)], 0.115 * s), '#7d7360', { finish: 'smooth', tex: 'bone' });
    kit.add(horn([at(m * 0.26, 0.04, -0.1), at(m * 0.52, -0.02, -0.14), at(m * 0.66, 0.18, -0.08)], 0.07 * s), '#7d7360', { finish: 'smooth', tex: 'bone' });
    for (let i = 0; i < 4; i++) kit.add(cone(0.028 * s, 0.13 * s, 5), BONE, { at: at(m * 0.15, -0.13 - i * 0.012, 0.3 + i * 0.12), rot: [Math.PI, 0, 0], tex: 'bone' });
  }
}

/** Zbroja na drewnianym stojaku, z tarczą opartą o nogę. */
function armour(steel: string, plume: string): Kit {
  const kit = new Kit(260);
  kit.add(cyl(0.05, 0.06, 1.5, 8), WOOD, { at: [0, 0.75, 0], tex: 'wood' }).add(cyl(0.4, 0.46, 0.09, 10), WOOD, { at: [0, 0.05, 0], tex: 'wood' });
  kit.add(new THREE.SphereGeometry(0.33, 16, 10, 0, 6.29, 0.5, 1.75), steel, { at: [0, 1.32, 0], scale: [1.05, 1.15, 0.78], finish: 'metal' });
  kit.add(box(0.05, 0.5, 0.06), GOLD, { at: [0, 1.36, 0.245], rot: [0.05, 0, 0], finish: 'metal' });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) kit.add(new THREE.SphereGeometry(0.2 - i * 0.025, 12, 6, 0, 6.29, 0, 1.5), steel, { at: [s * (0.38 + i * 0.05), 1.58 - i * 0.11, 0], rot: [0, 0, s * (-0.35 - i * 0.12)], finish: 'metal' });
    kit.add(plate([[-0.17, 0], [0.17, 0], [0.13, -0.42], [0, -0.5], [-0.13, -0.42]], 0.04), steel, { at: [s * 0.17, 0.95, 0.12], rot: [-0.1, 0, s * 0.1], finish: 'metal' });
  }
  kit.add(new THREE.SphereGeometry(0.19, 14, 9, 0, 6.29, 0, 1.9), steel, { at: [0, 1.95, 0], scale: [0.95, 1.12, 1.05], finish: 'metal' });
  kit.add(box(0.24, 0.035, 0.05), '#0b0908', { at: [0, 1.95, 0.18], shade: 0 }).add(box(0.03, 0.2, 0.05), '#0b0908', { at: [0, 1.88, 0.185], shade: 0 });
  kit.add(horn([[0, 2.14, 0.05], [0, 2.42, -0.06], [0, 2.3, -0.34], [0, 2, -0.42]], 0.085), plume, { finish: 'smooth', tex: 'fur' });
  shield(kit, [0.5, 0.42, 0.3], 0.4, 0.35, '#28405e');
  return kit;
}

/** Złoty smok z rozłożonymi skrzydłami. Stoi na kalenicy karczmy. */
function dragon(): Kit {
  const kit = new Kit(270);
  const metal = { finish: 'metal', shade: 0.3 } as const;
  kit.add(horn([[0, 0.72, 0.1], [0, 0.5, -0.45], [0.12, 0.28, -0.95], [-0.1, 0.45, -1.45], [0.05, 0.85, -1.7]], 0.2, 16, 9), GOLD, metal);
  kit.add(ball(0.27, 14), GOLD, { at: [0, 0.68, 0.08], scale: [0.9, 1.1, 1.25], ...metal });
  // Szyja jest cienka u góry, bo `horn` zwęża się ku końcowi, a głowa zakrywa koniec.
  kit.add(horn([[0, 0.8, 0.22], [0, 1.15, 0.42], [0, 1.5, 0.3], [0, 1.72, 0.52]], 0.19, 14, 9), GOLD, metal);
  kit.add(box(0.2, 0.17, 0.26), GOLD, { at: [0, 1.7, 0.55], rot: [0.15, 0, 0], ...metal }).add(box(0.13, 0.1, 0.26), GOLD, { at: [0, 1.67, 0.76], rot: [0.2, 0, 0], ...metal });
  for (const s of [-1, 1]) {
    kit.add(horn([[s * 0.07, 1.78, 0.5], [s * 0.15, 1.95, 0.32], [s * 0.13, 2.1, 0.12]], 0.045), GOLD, metal);
    kit.add(horn([[s * 0.16, 0.6, 0.15], [s * 0.3, 0.3, 0.22], [s * 0.22, 0, 0.3]], 0.1), GOLD, metal);
    kit.add(ball(0.03, 6), '#ff8a34', { at: [s * 0.1, 1.74, 0.64], finish: 'glow', power: 3 });
    // Skrzydło: cztery palce i błona między nimi.
    const root: Vec3 = [s * 0.14, 0.95, 0];
    const tips: Vec3[] = [[s * 1.15, 2.25, -0.25], [s * 1.75, 1.65, -0.4], [s * 1.7, 0.95, -0.5], [s * 1.15, 0.5, -0.5]];
    for (const tip of tips) kit.add(horn([root, [(root[0] + tip[0]) / 2, (root[1] + tip[1]) / 2 + 0.14, (root[2] + tip[2]) / 2], tip], 0.05, 8, 6), GOLD, metal);
    for (let i = 0; i < 3; i++) {
      const [a, b] = [tips[i]!, tips[i + 1]!];
      kit.add(sheet(5, 5, (u, v) => {
        const edge = [0, 1, 2].map((k) => a[k]! + (b[k]! - a[k]!) * u);
        const reach = v * (1 - 0.2 * Math.sin(u * Math.PI));
        return [root[0] + (edge[0]! - root[0]) * reach, root[1] + (edge[1]! - root[1]) * reach, root[2] + (edge[2]! - root[2]) * reach - 0.02];
      }), '#8f641f', metal);
    }
  }
  return kit;
}

/** Złoty posąg mistrza areny z uniesionym mieczem. */
function champion(): Kit {
  const kit = new Kit(280);
  const metal = { finish: 'metal', shade: 0.3 } as const;
  for (const [y, size, h] of [[0.2, 1.35, 0.4], [0.95, 1, 1.15], [1.6, 1.2, 0.2]] as const) kit.add(box(size, h, size), '#55504a', { at: [0, y, 0], tex: 'stone' });
  kit.add(box(0.62, 0.3, 0.04), GOLD, { at: [0, 1, 0.52], ...metal });
  const y = 1.7;
  for (const s of [-1, 1]) {
    kit.add(cyl(0.14, 0.11, 0.85, 9), GOLD, { at: [s * 0.18, y + 0.45, s * 0.07], rot: [s * -0.1, 0, s * 0.08], ...metal }).add(box(0.2, 0.12, 0.34), GOLD, { at: [s * 0.22, y + 0.06, s * 0.1 + 0.06], ...metal });
    kit.add(new THREE.SphereGeometry(0.21, 12, 7, 0, 6.29, 0, 1.6), GOLD, { at: [s * 0.4, y + 1.6, 0], rot: [0, 0, s * -0.4], ...metal });
  }
  kit.add(cyl(0.34, 0.25, 0.8, 12), GOLD, { at: [0, y + 1.25, 0], scale: [1, 1, 0.78], ...metal }).add(cyl(0.27, 0.38, 0.4, 12), GOLD, { at: [0, y + 0.78, 0], scale: [1, 1, 0.85], ...metal });
  kit.add(new THREE.SphereGeometry(0.21, 14, 9), GOLD, { at: [0, y + 1.98, 0.02], scale: [0.92, 1.1, 1], ...metal }).add(box(0.26, 0.04, 0.06), '#1b120a', { at: [0, y + 1.98, 0.21], shade: 0 });
  kit.add(horn([[0, y + 2.18, 0.08], [0, y + 2.46, -0.05], [0, y + 2.28, -0.36]], 0.08), GOLD, metal);
  // Prawa ręka z mieczem w górze, lewa z tarczą.
  kit.add(cyl(0.085, 0.1, 0.55, 8), GOLD, { at: [-0.56, y + 1.82, 0.05], rot: [0, 0, 0.55], ...metal }).add(cyl(0.075, 0.085, 0.5, 8), GOLD, { at: [-0.72, y + 2.26, 0.05], rot: [0, 0, 0.08], ...metal });
  kit.add(plate([[-0.075, 0], [0.075, 0], [0.06, 1.3], [0, 1.5], [-0.06, 1.3]], 0.05), '#d8b45c', { at: [-0.74, y + 2.62, 0.05], rot: [0, 0, 0.1], ...metal }).add(box(0.46, 0.07, 0.1), GOLD, { at: [-0.74, y + 2.6, 0.05], rot: [0, 0, 0.1], ...metal });
  kit.add(cyl(0.09, 0.08, 0.6, 8), GOLD, { at: [0.5, y + 1.28, 0.12], rot: [-0.35, 0, 0.3], ...metal });
  shield(kit, [0.62, y + 1.05, 0.34], 0.42, 0.3, GOLD, false);
  // Peleryna.
  kit.add(sheet(6, 8, (u, v) => [(u - 0.5) * (0.62 + v * 0.55), y + 1.62 - v * 1.5, -0.2 - v * 0.24 + Math.sin(u * 9) * 0.05 * v]), '#94691f', metal);
  return kit;
}
