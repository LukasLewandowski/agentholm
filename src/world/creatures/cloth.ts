import * as THREE from 'three';
import { frame } from '../render/frame.ts';

export interface Obstacle { at: THREE.Vector3; radius: number }

export interface StrandOptions {
  /** Punkty na wiersz: 1 to ogon albo macka, 3 to peleryna. */
  columns: number;
  /** Jak mocno wraca do swojego kształtu, 1/s². Tkanina prawie wcale, ogon wyraźnie. */
  stiffness: number;
  gravity: number;
  /** Opór powietrza, 1/s: im większy, tym wyżej unosi się peleryna w biegu. */
  drag: number;
  /** Jak mocno szarpie nią wiatr. */
  breeze: number;
}

/** Skok dalszy niż ten to przeniesienie w inne miejsce, a nie ruch. */
const JUMP = 3;
const STEP = 1 / 90;
const ROUNDS = 5;

/**
 * Tkanina i ogony: siatka punktów z masą, połączonych nitkami. Górny wiersz trzyma się ciała,
 * a reszta zostaje w tyle, opada, faluje na wietrze i odbija się od nóg.
 * Liczy się w układzie postaci, ale pamięta swój ruch względem świata.
 */
export class Strand {
  readonly bones: THREE.Bone[];
  readonly rest: readonly THREE.Vector3[];
  readonly columns: number;
  private goals: THREE.Vector3[];
  private now: THREE.Vector3[];
  private old: THREE.Vector3[];
  private links: [a: number, b: number, length: number, slack: boolean][] = [];
  private frames: THREE.Quaternion[];
  private options: StrandOptions;
  private seed: number;
  private debt = 0;
  private settled = false;

  /** `rest`: punkty w spoczynku, wierszami od góry. */
  constructor(rest: THREE.Vector3[], seed: number, options: StrandOptions) {
    this.rest = rest;
    this.columns = options.columns;
    this.options = options;
    this.seed = seed;
    [this.goals, this.now, this.old] = [0, 1, 2].map(() => rest.map((p) => p.clone())) as [THREE.Vector3[], THREE.Vector3[], THREE.Vector3[]];
    const { columns } = options;
    const link = (a: number, b: number, slack = false) => { if (b < rest.length) this.links.push([a, b, rest[a]!.distanceTo(rest[b]!), slack]); };
    rest.forEach((_, i) => {
      const column = i % columns;
      link(i, i + columns);
      if (column < columns - 1) {
        link(i, i + 1, true);
        link(i, i + columns + 1, true);
      }
      if (column > 0) link(i, i + columns - 1, true);
    });
    this.frames = rest.map((_, i) => this.orient(rest, i, new THREE.Quaternion()).invert());
    this.bones = rest.map((p) => {
      const bone = new THREE.Bone();
      bone.position.copy(p);
      return bone;
    });
  }

  /**
   * `anchor`: ruch kości, której trzyma się górny wiersz, względem spoczynku.
   * `carry`: gdzie w układzie postaci leży teraz to, co klatkę temu było w danym punkcie; null po przeniesieniu.
   */
  update(dt: number, t: number, anchor: THREE.Matrix4, carry: THREE.Matrix4 | null, facing: THREE.Quaternion, obstacles: readonly Obstacle[], floor: THREE.Plane, bend?: (goal: THREE.Vector3, row: number) => void): void {
    const { columns, stiffness, gravity, drag, breeze } = this.options;
    this.rest.forEach((p, i) => {
      const goal = this.goals[i]!.copy(p);
      bend?.(goal, Math.floor(i / columns));
      goal.applyMatrix4(anchor);
    });
    if (!carry || !this.settled) {
      this.now.forEach((p, i) => { p.copy(this.goals[i]!); this.old[i]!.copy(p); });
      this.settled = true;
    } else {
      for (const p of this.now) p.applyMatrix4(carry);
      for (const p of this.old) p.applyMatrix4(carry);
    }
    const wind = frame.wind.value;
    const gust = new THREE.Vector3();
    const down = new THREE.Vector3(0, -gravity, 0).applyQuaternion(facing);
    const pull = new THREE.Vector3();
    const from = this.now.slice(0, columns).map((p) => p.clone());
    this.debt = Math.min(this.debt + dt, 0.1);
    const steps = Math.floor(this.debt / STEP + 1e-6);
    this.debt -= steps * STEP;
    const keep = Math.exp(-drag * STEP);
    for (let s = 1; s <= steps; s++) {
      const at = t + s * STEP;
      for (let i = columns; i < this.now.length; i++) {
        const [now, old] = [this.now[i]!, this.old[i]!];
        const phase = this.seed + (i % columns) * 0.9 - Math.floor(i / columns) * 0.8;
        const power = breeze * wind.y * (0.55 + 0.45 * Math.sin(at * 2.3 + phase) + 0.35 * Math.sin(at * 5.1 + phase * 1.7));
        gust.set(wind.x * power, 0.25 * power * Math.sin(at * 3.7 + phase), wind.z * power).applyQuaternion(facing);
        pull.copy(this.goals[i]!).sub(now).multiplyScalar(stiffness).add(down).add(gust);
        const [x, y, z] = [now.x, now.y, now.z];
        now.set(x + (x - old.x) * keep + pull.x * STEP * STEP, y + (y - old.y) * keep + pull.y * STEP * STEP, z + (z - old.z) * keep + pull.z * STEP * STEP);
        old.set(x, y, z);
      }
      // Zaczepienie przesuwa się po trochu, bo skok o całą klatkę szarpałby tkaniną.
      for (let i = 0; i < columns; i++) this.now[i]!.lerpVectors(from[i]!, this.goals[i]!, s / steps);
      for (let round = 0; round < ROUNDS; round++) {
        for (const [a, b, length, slack] of this.links) this.hold(this.now[a]!, this.now[b]!, length, slack, a < columns, b < columns);
        for (const { at: center, radius } of obstacles) for (let i = columns; i < this.now.length; i++) push(this.now[i]!, center, radius);
        for (let i = columns; i < this.now.length; i++) {
          const depth = floor.distanceToPoint(this.now[i]!);
          if (depth < 0) this.now[i]!.addScaledVector(floor.normal, -depth);
        }
      }
    }
    if (!steps) for (let i = 0; i < columns; i++) this.now[i]!.copy(this.goals[i]!);
    this.bones.forEach((bone, i) => {
      bone.position.copy(this.now[i]!);
      this.orient(this.now, i, bone.quaternion).multiply(this.frames[i]!);
    });
  }

  /** Nitka nie rozciąga się wcale, a w poprzek tkanina może się marszczyć. */
  private hold(a: THREE.Vector3, b: THREE.Vector3, length: number, slack: boolean, pinnedA: boolean, pinnedB: boolean): void {
    if (pinnedA && pinnedB) return;
    const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
    const distance = Math.hypot(dx, dy, dz) || 1e-6;
    let gap = (distance - length) / distance;
    if (slack) gap *= gap > 0 ? 0.6 : 0.25;
    const [ka, kb] = pinnedA ? [0, 1] : pinnedB ? [1, 0] : [0.5, 0.5];
    a.set(a.x + dx * gap * ka, a.y + dy * gap * ka, a.z + dz * gap * ka);
    b.set(b.x - dx * gap * kb, b.y - dy * gap * kb, b.z - dz * gap * kb);
  }

  private orient(points: readonly THREE.Vector3[], i: number, out: THREE.Quaternion): THREE.Quaternion {
    const { columns } = this.options;
    const column = i % columns;
    const down = new THREE.Vector3().subVectors(points[i + columns] ?? points[i]!, points[i - columns] ?? points[i]!).normalize();
    if (columns === 1) return out.setFromUnitVectors(new THREE.Vector3(0, -1, 0), down);
    const across = new THREE.Vector3().subVectors(points[column < columns - 1 ? i + 1 : i]!, points[column > 0 ? i - 1 : i]!);
    const outward = new THREE.Vector3().crossVectors(down, across).normalize();
    across.crossVectors(outward, down);
    return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, down.negate(), outward));
  }
}

function push(p: THREE.Vector3, center: THREE.Vector3, radius: number): void {
  const [dx, dy, dz] = [p.x - center.x, p.y - center.y, p.z - center.z];
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= radius * radius) return;
  const k = radius / Math.max(Math.sqrt(d2), 1e-4);
  p.set(center.x + dx * k, center.y + dy * k, center.z + dz * k);
}

/** Śledzi ruch postaci po świecie: prędkość, skręt i to, jak przenieść punkty tkaniny do nowej klatki. */
export class Drift {
  /** Prędkość w układzie postaci, w jej własnej skali. */
  readonly velocity = new THREE.Vector3();
  /** Zmiana prędkości, 1/s². */
  readonly push = new THREE.Vector3();
  /** Skręt, radiany na sekundę. */
  turn = 0;
  readonly facing = new THREE.Quaternion();
  readonly carry = new THREE.Matrix4();
  private at = new THREE.Vector3();
  private heading = new THREE.Quaternion();
  private known = false;

  /** Zwraca false, gdy nie da się nic powiedzieć o ruchu: pierwsza klatka albo przeniesienie. */
  update(root: THREE.Object3D, dt: number): boolean {
    root.updateWorldMatrix(true, false);
    const [at, heading, scale] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    root.matrixWorld.decompose(at, heading, scale);
    const size = Math.max(scale.y, 0.05);
    this.facing.copy(heading).invert();
    const step = new THREE.Vector3().subVectors(this.at, at);
    const steady = this.known && step.length() < JUMP;
    if (steady) {
      // stary układ → świat → nowy układ
      const spin = this.facing.clone().multiply(this.heading);
      this.carry.makeRotationFromQuaternion(spin).setPosition(step.applyQuaternion(this.facing).divideScalar(size));
      if (dt > 1e-4) {
        const ease = 1 - Math.exp(-18 * dt);
        const speed = step.multiplyScalar(-1 / dt).clampLength(0, 16);
        const gain = speed.clone().sub(this.velocity).multiplyScalar(ease);
        this.push.lerp(gain.clone().divideScalar(dt), ease);
        this.velocity.add(gain);
        const yaw = -2 * Math.atan2(spin.y, spin.w);
        this.turn += (THREE.MathUtils.clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)) / dt, -25, 25) - this.turn) * ease;
      }
    }
    this.at.copy(at);
    this.heading.copy(heading);
    this.known = true;
    return steady;
  }
}
