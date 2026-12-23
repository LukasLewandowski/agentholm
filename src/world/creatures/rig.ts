import * as THREE from 'three';
import { Kit, type Vec3 } from '../kit.ts';
import type { Surface } from '../render/bake.ts';
import { FLESH } from './anatomy.ts';

export type Action = 'idle' | 'walk' | 'hammer' | 'slash' | 'backhand' | 'whirl' | 'cast' | 'summon';

/**
 * Wspólny interfejs postaci. Implementuje go proceduralny Rig poniżej
 * i GlbCreature z models.ts, więc reszta kodu nie wie, skąd pochodzi model.
 */
export interface CreatureView {
  root: THREE.Object3D;
  /** Wysokość nad ziemią, na której zawisa wykrzyknik i tabliczka. */
  height: number;
  /** Zwraca true w klatce, w której cios albo zaklęcie trafia w cel. */
  animate(action: Action, t: number, dt: number): boolean;
  /** Zaczyna ruch od wskazanej chwili (0..1) i w innym tempie. Bez tego cios gracza trafiałby sekundę po naciśnięciu klawisza. */
  rush(phase: number, tempo: number): void;
  /** Prawa ręka, do której można coś doczepić. Modele .glb jej nie podają. */
  hand?: THREE.Object3D;
}

type JointName = 'body' | 'head' | 'armL' | 'armR' | 'legL' | 'legR' | 'hindL' | 'hindR' | 'cape' | 'tail' | 'wingL' | 'wingR';

interface Pose {
  y: number;
  /** Obroty [x, y, z] stawów, w radianach, dodawane do pozycji spoczynkowej. */
  joints: Partial<Record<JointName, Vec3>>;
  /** Jak szybko staw dogania cel; wysokie dla ciosów. */
  snap: number;
}

export interface RigOptions {
  height: number;
  scale: number;
  /** Stwory latające unoszą się nad ziemią i nie podskakują. */
  hover?: number;
  /** Bez rąk: zamiast zamachu atakuje całym ciałem. */
  lunges?: boolean;
  /** Własne [tempo, wychylenie] skrzydeł; domyślnie latający trzepoczą szybko. */
  flap?: [number, number];
  rest?: Partial<Record<JointName, Vec3>>;
}

const STRIKE_AT = 0.68;
const PERIOD: Record<Action, number> = { idle: 4, walk: 0.78, hammer: 1.05, slash: 1.15, backhand: 1.15, whirl: 0.6, cast: 1.9, summon: 1.6 };
const ZERO: Vec3 = [0, 0, 0];

export class Rig implements CreatureView {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly height: number;
  /** Faktury barw tej postaci: futro, łuski, kora. Ustawia się je przed pierwszą częścią. */
  skins: Readonly<Record<string, Surface>> = {};
  private joints = new Map<JointName, THREE.Group>();
  private rest: Partial<Record<JointName, Vec3>>;
  private options: RigOptions;
  private phase = Math.random();
  private tempo = 1;
  private seed: number;
  private kits = 0;

  constructor(seed: number, options: RigOptions) {
    this.seed = seed;
    this.options = options;
    this.height = (options.height + (options.hover ?? 0)) * options.scale;
    this.rest = options.rest ?? {};
    this.root.scale.setScalar(options.scale);
    this.root.add(this.body);
    this.joints.set('body', this.body);
  }

  /** Dokłada bryły do stawu; staw powstaje przy pierwszym użyciu. */
  part(name: JointName, pivot: Vec3, make: (kit: Kit) => void, parent: JointName | 'root' = 'body'): THREE.Group {
    let joint = this.joints.get(name);
    if (!joint) {
      joint = new THREE.Group();
      joint.position.set(...pivot);
      joint.rotation.set(...(this.rest[name] ?? ZERO));
      (parent === 'root' ? this.root : this.joints.get(parent)!).add(joint);
      this.joints.set(name, joint);
    }
    const kit = new Kit(this.seed * 31 + this.kits++, 'creature', { ...FLESH, ...this.skins });
    make(kit);
    joint.add(...kit.build().children);
    return joint;
  }

  get hand(): THREE.Object3D | undefined {
    return this.joints.get('armR');
  }

  rush(phase: number, tempo: number): void {
    this.phase = phase;
    this.tempo = tempo;
  }

  animate(action: Action, t: number, dt: number): boolean {
    const before = this.phase;
    this.phase += (dt * this.tempo) / PERIOD[action];
    const cycle = this.phase % 1;
    const strikes = action !== 'idle' && action !== 'walk';
    const struck = strikes && before % 1 < STRIKE_AT && (cycle >= STRIKE_AT || cycle < before % 1);
    this.phase %= 1;

    const pose = this.pose(action, cycle, t);
    const lift = (this.options.hover ?? 0) + pose.y;
    this.body.position.y = THREE.MathUtils.damp(this.body.position.y, lift, 18, dt);
    for (const [name, joint] of this.joints) {
      const rest = this.rest[name] ?? ZERO;
      const goal = pose.joints[name] ?? ZERO;
      const speed = name === 'cape' || name === 'tail' ? 6 : pose.snap;
      joint.rotation.x = THREE.MathUtils.damp(joint.rotation.x, rest[0] + goal[0], speed, dt);
      joint.rotation.y = THREE.MathUtils.damp(joint.rotation.y, rest[1] + goal[1], speed, dt);
      joint.rotation.z = THREE.MathUtils.damp(joint.rotation.z, rest[2] + goal[2], speed, dt);
    }
    return struck;
  }

  private pose(action: Action, cycle: number, t: number): Pose {
    const breath = Math.sin(t * 1.9 + this.seed);
    const [tempo, sweep] = this.options.flap ?? (this.options.hover ? [9, 0.5] : [1.9, 0.06]);
    const flap = Math.sin(t * tempo + this.seed) * sweep;
    const wings = { wingL: [0, 0, flap] as Vec3, wingR: [0, 0, -flap] as Vec3 };
    const hovering = this.options.hover ? Math.sin(t * 2.2 + this.seed) * 0.12 : 0;

    if (action === 'walk') {
      const s = Math.sin(cycle * Math.PI * 2);
      const hop = this.options.hover ? hovering : Math.abs(s) * 0.055;
      return {
        y: hop, snap: 18,
        joints: {
          ...wings, body: [0.09, s * 0.09, s * 0.02], head: [-0.05, -s * 0.07, 0],
          legL: [s * 0.62, 0, 0], legR: [-s * 0.62, 0, 0], hindL: [-s * 0.55, 0, 0], hindR: [s * 0.55, 0, 0], armL: [-s * 0.4, 0, 0], armR: [s * 0.26, 0, 0],
          cape: [0.3 + Math.abs(s) * 0.07, s * 0.05, 0], tail: [0, s * 0.4, 0],
        },
      };
    }
    if (action === 'idle') {
      const look = Math.sin(t * 0.45 + this.seed * 2.1);
      return {
        y: hovering + breath * 0.012, snap: 7,
        joints: {
          ...wings, body: [breath * 0.015, 0, 0], head: [breath * 0.04, Math.sign(look) * Math.max(Math.abs(look) - 0.55, 0) * 1.3, 0],
          armL: [0, 0, breath * 0.04], armR: [0, 0, -breath * 0.04], cape: [breath * 0.03, 0, 0], tail: [0, breath * 0.3, 0],
        },
      };
    }

    // Zamach narasta do STRIKE_AT, potem krótki cios i powrót.
    const windup = THREE.MathUtils.smoothstep(cycle, 0.08, STRIKE_AT - 0.12);
    const blow = THREE.MathUtils.smoothstep(cycle, STRIKE_AT - 0.1, STRIKE_AT);
    const recover = THREE.MathUtils.smoothstep(cycle, 0.86, 1);
    const raise = windup * (1 - blow);
    const down = blow * (1 - recover);

    if (this.options.lunges && action !== 'summon') {
      return {
        y: hovering + raise * 0.18 - down * 0.06, snap: 22,
        joints: { ...wings, body: [-raise * 0.4 + down * 0.6, 0, 0], head: [-raise * 0.3 + down * 0.35, 0, 0], tail: [0, Math.sin(t * 5) * 0.4, 0] },
      };
    }
    switch (action) {
      case 'hammer':
        return {
          y: hovering + raise * 0.05 - down * 0.07, snap: 26,
          joints: {
            ...wings, body: [-raise * 0.16 + down * 0.36, -raise * 0.2, 0], head: [down * -0.15, 0, 0],
            armR: [-raise * 2.75 - down * 0.65, 0, 0], armL: [-0.85, 0, -0.25], cape: [down * 0.3, 0, 0],
          },
        };
      case 'slash':
        return {
          y: hovering + down * 0.05, snap: 26,
          joints: {
            ...wings, body: [down * 0.24, raise * 0.75 - down * 0.7, 0], legL: [-down * 0.55, 0, 0], legR: [down * 0.4, 0, 0],
            armR: [-raise * 1.9 - down * 1.35, 0, -raise * 0.7 + down * 0.3], armL: [-0.9, 0.3, 0], cape: [0.2 + down * 0.45, 0, 0],
          },
        };
      case 'backhand':
        return {
          y: hovering + down * 0.05, snap: 30,
          joints: {
            ...wings, body: [down * 0.14, -raise * 0.75 + down * 0.8, 0], legL: [down * 0.4, 0, 0], legR: [-down * 0.55, 0, 0],
            armR: [-1.15 - raise * 0.35 - down * 0.2, 0, raise * 1.05 - down * 0.95], armL: [-0.6, 0.2, 0.2], cape: [0.2 + down * 0.45, 0, 0],
          },
        };
      // Obrót całego ciała dokłada ten, kto steruje postacią.
      case 'whirl':
        return {
          y: hovering + 0.04, snap: 26,
          joints: { ...wings, body: [0.2, 0, 0], legL: [-0.5, 0, 0], legR: [0.5, 0, 0], armR: [-1.4, 0, -1.1], armL: [-1.1, 0, 1], cape: [0.95, 0, 0] },
        };
      default: {
        // cast i summon: obie ręce w górę, przy cast lewa trzyma księgę.
        const high = action === 'summon' ? 2.5 : 1.45;
        const sway = Math.sin(t * 2.4);
        return {
          y: hovering + down * 0.08, snap: 12,
          joints: {
            ...wings, body: [-0.06 - down * 0.08, sway * 0.06, 0], head: [action === 'summon' ? -0.3 : 0.16, 0, 0],
            armR: [-0.7 - (raise + down) * (high - 0.7), 0, -0.2], armL: [action === 'summon' ? -0.7 - (raise + down) * 1.8 : -1.15, 0, 0.25],
            cape: [0.12 + down * 0.2, 0, 0],
          },
        };
      }
    }
  }
}
