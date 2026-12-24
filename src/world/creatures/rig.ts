import * as THREE from 'three';
import { Kit, type Vec3 } from '../kit.ts';
import type { Surface } from '../render/bake.ts';
import { FLESH } from './anatomy.ts';
import { Drift, type Obstacle, Strand } from './cloth.ts';
import { type Step, aimArm, solveLeg, stepAt, strideFor } from './gait.ts';
import { type Action, CHANNELS, type Clip, Inertia, PERIOD, POSE_SIZE, type Pose, STRIKES, STRIKE_AT, Spring, clipsFor } from './motion.ts';

export type { Action } from './motion.ts';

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
  /** Wstrząs po trafieniu: ciało odgina się w stronę `push` (w świecie) i sprężynuje z powrotem. */
  jolt?(push: THREE.Vector3): void;
  /** Prawa ręka, do której można coś doczepić. Modele .glb jej nie podają. */
  hand?: THREE.Object3D;
}

type PartName = 'body' | 'head' | 'armL' | 'armR' | 'legL' | 'legR' | 'hindL' | 'hindR' | 'tail' | 'wingL' | 'wingR';
type Side = 'L' | 'R';

export interface RigOptions {
  height: number;
  scale: number;
  /** Stwory latające unoszą się nad ziemią i nie podskakują. */
  hover?: number;
  /** Bez rąk: zamiast zamachu atakuje całym ciałem. */
  lunges?: boolean;
  /** Własne [tempo, wychylenie] skrzydeł; domyślnie latający trzepoczą szybko. */
  flap?: [number, number];
  /** Pochylenie tułowia i to, jak ręce trzymają to, co w nich jest. */
  rest?: { body?: Vec3; armL?: Vec3; armR?: Vec3; wingL?: Vec3; wingR?: Vec3 };
  /** Długość ręki od barku do dłoni. */
  arm?: number;
  /** Wysokość bioder, gdy postać nie ma osobnych nóg. */
  hip?: number;
  /** Tułów z jednej bryły, który się nie gnie. */
  stiff?: boolean;
  /** Złożony z głazów: każdy przesuwa się w całości. */
  boulders?: boolean;
  /** Broń to kostur trzymany pionowo. */
  staff?: boolean;
  /** Kierunek broni w spoczynku i w biegu: 0 przed siebie, -PI/2 w górę. */
  carry?: number;
  march?: number;
  thrust?: boolean;
  /** Broń opuszcza blisko siebie, jak kowal. */
  close?: boolean;
  twoFisted?: boolean;
  /** Ciężki chód: mniej lotu, więcej kołysania. */
  heavy?: boolean;
}

/** Jak szybko nowy ruch przejmuje ciało, 1/s. */
const HASTE: Record<Action, number> = { idle: 8, walk: 12, hammer: 17, slash: 17, backhand: 17, whirl: 24, cast: 12, summon: 12, dash: 30, fall: 9 };
/** Prędkość do pokazania chodu, gdy postać przebiera nogami w miejscu. */
const TREADMILL = 3;
/** Części krótsze niż tyle nie gną się: płyta zbroi obraca się razem z kością. */
const RIGID = 0.3;
const WHOLE_TURN = Math.PI * 2;

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const { pelvis: [PELVIS], spine: [SPINE], head: [HEAD], armR: [ARM_R], armL: [ARM_L], footL: [FOOT_L], footR: [FOOT_R], wings: [WINGS] } = CHANNELS;

type Weights = [bone: THREE.Bone, weight: number][];
type Weigh = (p: THREE.Vector3) => Weights;
interface Piece { name: PartName | 'cape'; geometry: THREE.BufferGeometry; glow: boolean; held: Side | null }

interface Limb { thigh: THREE.Bone; shin: THREE.Bone; foot: THREE.Bone; hip: THREE.Vector3; upper: number; lower: number; sole: number; parent: THREE.Bone }

export class Rig implements CreatureView {
  readonly root = new THREE.Group();
  readonly height: number;
  hand: THREE.Object3D | undefined;
  /** Faktury barw tej postaci: futro, łuski, kora. Ustawia się je przed pierwszą częścią. */
  skins: Readonly<Record<string, Surface>> = {};

  private options: RigOptions;
  private seed: number;
  private kits = 0;
  private pieces: Piece[] = [];
  private pivots = new Map<PartName, THREE.Vector3>();
  private bones: THREE.Bone[] = [];
  private binds: THREE.Vector3[] = [];
  private bone = new Map<string, THREE.Bone>();
  private limbs: Partial<Record<'legL' | 'legR' | 'hindL' | 'hindR', Limb>> = {};
  private cape: Strand | null = null;
  private tail: Strand | null = null;
  private strands: { cape?: { rows: THREE.Vector3[]; columns: number }; tail?: { rows: THREE.Vector3[] } } = {};
  private obstacles: Obstacle[] = [];
  private clips!: Record<Exclude<Action, 'idle' | 'walk'>, Clip>;
  private armed: Record<Side, boolean> = { L: false, R: false };

  private action: Action = 'idle';
  private phase = Math.random();
  private tempo = 1;
  private rushed = false;
  private strideAt = Math.random();
  private wingAt = Math.random() * WHOLE_TURN;
  private leg = 0.98;
  private goal: Pose = new Float32Array(POSE_SIZE);
  private inertia = new Inertia();
  private drift = new Drift();
  private lean = { x: new Spring(1.7, 0.5), z: new Spring(1.7, 0.6) };
  private jar = { x: new Spring(3, 0.32), z: new Spring(3, 0.32) };
  private trail = { x: new Spring(1.5, 0.4), z: new Spring(1.5, 0.4), late: new Spring(1.1, 0.35) };
  private glance = new Spring(1.3, 0.85);

  constructor(seed: number, options: RigOptions) {
    this.seed = seed;
    this.options = options;
    this.height = (options.height + (options.hover ?? 0)) * options.scale;
    this.root.scale.setScalar(options.scale);
  }

  /** Dokłada bryły do części ciała. Współrzędne liczą się od `pivot`, czyli od stawu, na którym część się obraca. */
  part(name: PartName, pivot: Vec3, make: (kit: Kit) => void): void {
    if (!this.pivots.has(name)) this.pivots.set(name, new THREE.Vector3(...pivot));
    this.collect(name, pivot, make, null);
  }

  /** Coś trzymanego w dłoni: nie zgina się razem z łokciem. Współrzędne te same co dla ręki. */
  hold(side: Side, make: (kit: Kit) => void): void {
    const name = `arm${side}` as const;
    this.armed[side] = true;
    this.collect(name, this.pivots.get(name)!.toArray(), make, side);
  }

  /** Peleryna: `rows` to punkty siatki w spoczynku, wierszami od barków w dół. */
  drape(pivot: Vec3, columns: number, rows: THREE.Vector3[], make: (kit: Kit) => void): void {
    this.strands.cape = { rows: rows.map((p) => p.add(new THREE.Vector3(...pivot))), columns };
    this.collect('cape', pivot, make, null);
  }

  /** Ogon albo macki: `spine` to punkty wzdłuż, licząc od nasady. */
  trailing(pivot: Vec3, spine: Vec3[], make: (kit: Kit) => void): void {
    this.strands.tail = { rows: spine.map((p) => new THREE.Vector3(...p).add(new THREE.Vector3(...pivot))) };
    this.part('tail', pivot, make);
  }

  private collect(name: Piece['name'], pivot: Vec3, make: (kit: Kit) => void, held: Side | null): void {
    const kit = new Kit(this.seed * 31 + this.kits++, 'creature', { ...FLESH, ...this.skins });
    make(kit);
    for (const { geometry, glow } of kit.take()) this.pieces.push({ name, geometry: geometry.translate(...pivot), glow, held });
  }

  /** Stawia szkielet i przypina do niego bryły. Od tej chwili postać może się ruszać. */
  finish(): this {
    this.build();
    const weigh = this.weights();
    const kits = { solid: [] as THREE.BufferGeometry[], glow: [] as THREE.BufferGeometry[] };
    for (const { name, geometry, glow, held } of this.pieces) {
      this.bind(geometry, held ? () => [[this.bone.get(`hand${held}`)!, 1]] : weigh[name], name === 'cape' || name === 'tail');
      kits[glow ? 'glow' : 'solid'].push(geometry);
    }
    this.pieces = [];
    const skeleton = new THREE.Skeleton(this.bones, this.binds.map((at) => new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z)));
    const reach = this.options.height * 0.75 + (this.pivots.has('wingL') ? 1.3 : 0.7);
    for (const { geometry, material, castShadow } of Kit.merge(kits, 'creature')) {
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = castShadow;
      mesh.bind(skeleton, new THREE.Matrix4());
      // Z zapasem na zamach, żeby nie liczyć jej co klatkę z wierzchołków.
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.options.height / 2, 0), reach);
      // Kto sprząta postać, sprząta bryły, a tekstura kości idzie razem z nimi.
      geometry.addEventListener('dispose', () => skeleton.dispose());
      this.root.add(mesh);
    }
    this.animate('idle', 0, 0);
    return this;
  }

  private joint(name: string, at: THREE.Vector3, parent?: THREE.Bone): THREE.Bone {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.copy(at);
    if (parent) bone.position.sub(this.binds[this.bones.indexOf(parent)]!);
    (parent ?? this.root).add(bone);
    this.bones.push(bone);
    this.binds.push(at.clone());
    this.bone.set(name, bone);
    return bone;
  }

  private build(): void {
    const { options, pivots } = this;
    const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const beast = pivots.has('hindL');
    const hip = pivots.get('legL')?.y ?? options.hip ?? 0.95;
    this.leg = hip;
    const top = pivots.get('armR')?.y ?? pivots.get('head')!.y;
    // Czworonóg ma kręgosłup poziomy: miednica z tyłu, klatka z przodu.
    const [low, mid, high] = beast
      ? [vec(0, 0.92, -0.42), vec(0, 0.96, -0.1), vec(0, 0.96, 0.2)]
      : [vec(0, hip, 0), vec(0, lerp(hip, top, 0.28), 0), vec(0, lerp(hip, top, 0.62), 0)];
    const pelvis = this.joint('pelvis', low);
    const spine = this.joint('spine', mid, pelvis);
    const chest = this.joint('chest', high, spine);
    if (pivots.has('head')) this.joint('head', pivots.get('head')!, chest);

    for (const side of ['L', 'R'] as const) {
      const s = side === 'L' ? 1 : -1;
      const shoulder = pivots.get(`arm${side}`);
      if (shoulder) {
        const length = options.arm ?? 0.7;
        const upper = this.joint(`arm${side}`, shoulder, chest);
        const fore = this.joint(`fore${side}`, shoulder.clone().setY(shoulder.y - length * 0.47), upper);
        this.joint(`hand${side}`, shoulder.clone().setY(shoulder.y - length * 0.97), fore);
      }
      for (const name of beast ? [`leg${side}`, `hind${side}`] as const : [`leg${side}`] as const) {
        // Kto chodzi w szacie, ma nogi, których nie widać: szata układa się na nich jak na prawdziwych.
        const at = pivots.get(name) ?? (options.hover ? null : vec(s * 0.1, hip, 0));
        if (!at) continue;
        const parent = name.startsWith('leg') && beast ? chest : pelvis;
        const [upper, lower] = [at.y * 0.48, at.y * 0.43];
        const thigh = this.joint(name, at, parent);
        const shin = this.joint(`${name}-shin`, at.clone().setY(at.y - upper), thigh);
        const foot = this.joint(`${name}-foot`, at.clone().setY(at.y - upper - lower), shin);
        this.limbs[name] = { thigh, shin, foot, hip: at.clone(), upper, lower, sole: at.y - upper - lower, parent };
      }
      if (!beast) {
        const hem = this.joint(`hem${side}`, vec(s * 0.09, hip, 0), pelvis);
        this.joint(`hem${side}-low`, vec(s * 0.11, hip * 0.5, 0), hem);
      }
      const wing = pivots.get(`wing${side}`);
      if (wing) {
        const root = this.joint(`wing${side}`, wing, chest);
        const wrist = this.joint(`wing${side}-mid`, wing.clone().add(vec(s * 0.6, 0.6, 0)), root);
        this.joint(`wing${side}-tip`, wing.clone().add(vec(s * 1.15, 0.45, 0)), wrist);
      }
    }
    if (this.armed.R) {
      this.hand = new THREE.Group();
      this.hand.position.set(0, (options.arm ?? 0.7) * 0.97, 0);
      this.bone.get('handR')!.add(this.hand);
    }
    const strand = (rows: THREE.Vector3[], made: Strand) => {
      made.bones.forEach((bone, i) => {
        this.root.add(bone);
        this.bones.push(bone);
        this.binds.push(rows[i]!.clone());
      });
      return made;
    };
    const { cape, tail } = this.strands;
    if (cape) this.cape = strand(cape.rows, new Strand(cape.rows, this.seed, { columns: cape.columns, stiffness: 3, gravity: 10, drag: 2.4, breeze: 1.1 }));
    if (tail) this.tail = strand(tail.rows, new Strand(tail.rows, this.seed + 3, { columns: 1, stiffness: 70, gravity: 0, drag: 4, breeze: 0.6 }));

    const girth = Math.abs(pivots.get('armR')?.x ?? 0.22);
    this.obstacles = [girth * 0.72 + 0.04, girth * 0.72 + 0.03, 0.12, 0.12, 0.1, 0.1, 0.09, 0.09].map((radius) => ({ at: vec(0, -9, 0), radius }));
    const { rest = {} } = options;
    const upright = options.staff ? rest.armR?.[0] ?? -0.55 : -1.35;
    this.clips = clipsFor({
      carry: upright, shield: rest.armL?.[0] ?? 0, spreadR: rest.armR?.[2] ?? -0.14, spreadL: rest.armL?.[2] ?? 0.14,
      thrust: options.thrust ?? false, twoFisted: options.twoFisted ?? false, close: options.close ?? false, lunges: options.lunges ?? false,
    });
  }

  /** Dla każdej części: które kości i jak mocno pociągają punkt w danym miejscu. */
  private weights(): Record<Piece['name'], Weigh> {
    const { bone, pivots, options } = this;
    const get = (name: string) => bone.get(name)!;
    /** Punkt między stawami łańcucha; `soft` to połowa szerokości zgięcia. */
    const along = (bones: THREE.Bone[], joints: number[], soft: number, at: number): Weights => {
      const past = joints.map((joint) => smoothstep(at, joint - soft, joint + soft));
      return bones.map((b, i) => [b, (i ? past[i - 1]! : 1) * (1 - (past[i] ?? 0))]);
    };
    const limb = (name: string, parts: string[], joints: number[], soft: number): Weigh => {
      const { y } = pivots.get(name as PartName) ?? { y: 0 };
      const bones = parts.map(get);
      return (p) => along(bones, joints, soft, y - p.y);
    };
    const arm = options.arm ?? 0.7;
    const leg = (name: 'legL' | 'legR' | 'hindL' | 'hindR'): Weigh => {
      const found = this.limbs[name];
      return found ? limb(name, [name, `${name}-shin`, `${name}-foot`], [found.upper, found.upper + found.lower], 0.05) : () => [];
    };
    const wing = (side: Side): Weigh => {
      const { x } = pivots.get(`wing${side}`) ?? { x: 0 };
      const bones = [`wing${side}`, `wing${side}-mid`, `wing${side}-tip`].map(get);
      return (p) => along(bones, [0.55, 1.1], 0.32, Math.abs(p.x - x));
    };
    const strand = (made: Strand | null): Weigh => {
      if (!made) return () => [];
      const { columns } = made;
      const rows = made.bones.length / columns;
      const middle = Array.from({ length: rows }, (_, row) => made.rest[row * columns + Math.floor(columns / 2)]!);
      return (p) => {
        // Najbliższe miejsce na osi strzępu, a w poprzek zwykłe przejście między kolumnami.
        let [best, row, part] = [Infinity, 0, 0];
        for (let i = 0; i < rows - 1; i++) {
          const line = new THREE.Line3(middle[i], middle[i + 1]);
          const flat = columns > 1 ? new THREE.Vector3(line.start.x, p.y, lerp(line.start.z, line.end.z, clamp((p.y - line.start.y) / (line.end.y - line.start.y), 0, 1))) : p;
          const u = line.closestPointToPointParameter(flat, true);
          const distance = line.at(u, new THREE.Vector3()).distanceTo(flat);
          if (distance < best - 1e-6) [best, row, part] = [distance, i, u];
        }
        if (columns === 1) return [[made.bones[row]!, 1 - part], [made.bones[row + 1]!, part]];
        const half = lerp(Math.abs(made.rest[row * columns]!.x), Math.abs(made.rest[(row + 1) * columns]!.x), part) || 1;
        const across = clamp((p.x / half + 1) / 2, 0, 1) * (columns - 1);
        const column = Math.min(Math.floor(across), columns - 2);
        const side = across - column;
        const at = (r: number, c: number) => made.bones[r * columns + c]!;
        return [
          [at(row, column), (1 - part) * (1 - side)], [at(row, column + 1), (1 - part) * side],
          [at(row + 1, column), part * (1 - side)], [at(row + 1, column + 1), part * side],
        ];
      };
    };
    return {
      body: this.bodyWeights(), head: () => [[get('head'), 1]],
      armL: limb('armL', ['armL', 'foreL', 'handL'], [arm * 0.47, arm * 0.95], 0.035), armR: limb('armR', ['armR', 'foreR', 'handR'], [arm * 0.47, arm * 0.95], 0.035),
      legL: leg('legL'), legR: leg('legR'), hindL: leg('hindL'), hindR: leg('hindR'),
      wingL: wing('L'), wingR: wing('R'), cape: strand(this.cape), tail: strand(this.tail),
    };
  }

  private bodyWeights(): Weigh {
    const [pelvis, spine, chest] = ['pelvis', 'spine', 'chest'].map((name) => this.bone.get(name)!) as [THREE.Bone, THREE.Bone, THREE.Bone];
    const [low, mid, high] = [pelvis, spine, chest].map((b) => this.binds[this.bones.indexOf(b)]!) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    if (this.options.stiff) return () => [[pelvis, 1]];
    if (this.pivots.has('hindL')) {
      return ({ z }) => {
        const [a, b] = [smoothstep(z, low.z, mid.z), smoothstep(z, mid.z, high.z)];
        return [[pelvis, 1 - a], [spine, a * (1 - b)], [chest, a * b]];
      };
    }
    const hems = ['hemL', 'hemL-low', 'hemR', 'hemR-low'].map((name) => this.bone.get(name)!) as [THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone];
    return ({ x, y }) => {
      if (y >= low.y) {
        const [a, b] = [smoothstep(y, lerp(low.y, mid.y, 0.3), lerp(mid.y, high.y, 0.3)), smoothstep(y, mid.y, high.y + 0.06)];
        return [[pelvis, 1 - a], [spine, a * (1 - b)], [chest, a * b]];
      }
      // Poniżej bioder wisi materiał: lewa połowa idzie za lewą nogą, prawa za prawą.
      const loose = smoothstep(low.y - y, 0, 0.16);
      const left = smoothstep(x, -0.17, 0.17);
      const deep = smoothstep(low.y - y, low.y * 0.38, low.y * 0.75);
      // Cztery kości na punkt to granica karty, więc biodra oddają resztę wyższej kości.
      return loose < 1
        ? [[pelvis, 1 - loose], [hems[0], loose * left], [hems[2], loose * (1 - left)]]
        : [[hems[0], left * (1 - deep)], [hems[1], left * deep], [hems[2], (1 - left) * (1 - deep)], [hems[3], (1 - left) * deep]];
    };
  }

  private bind(geometry: THREE.BufferGeometry, weigh: Weigh, soft: boolean): void {
    const position = geometry.getAttribute('position');
    const [index, weight] = [new Uint16Array(position.count * 4), new Float32Array(position.count * 4)];
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const size = box.getSize(new THREE.Vector3());
    const rigid = !soft && (this.options.boulders || Math.max(size.x, size.y, size.z) < RIGID);
    const p = new THREE.Vector3();
    const whole = rigid ? weigh(box.getCenter(new THREE.Vector3())) : null;
    for (let i = 0; i < position.count; i++) {
      const parts = whole ?? weigh(p.fromBufferAttribute(position, i));
      let sum = 0;
      for (const [, w] of parts) sum += w;
      parts.forEach(([bone, w], j) => {
        index[i * 4 + j] = this.bones.indexOf(bone);
        weight[i * 4 + j] = w / sum;
      });
    }
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  }

  rush(phase: number, tempo: number): void {
    this.phase = phase;
    this.tempo = tempo;
    this.rushed = true;
  }

  jolt(push: THREE.Vector3): void {
    const local = push.clone().applyQuaternion(this.drift.facing);
    this.jar.x.speed += local.x;
    this.jar.z.speed += local.z;
  }

  animate(action: Action, t: number, dt: number): boolean {
    const steady = this.drift.update(this.root, dt);
    const strikes = STRIKES.has(action);
    const turned = action !== this.action || this.rushed;
    this.action = action;
    this.rushed = false;

    const before = this.phase % 1;
    const tempo = strikes ? this.tempo : 1;
    const next = before + (dt * tempo) / PERIOD[action];
    this.phase = next % 1;
    const struck = strikes && before < STRIKE_AT && next >= STRIKE_AT;

    if (action === 'walk') this.walk(dt);
    else if (action === 'idle') this.wait(t);
    else this.clips[action].sample(this.phase, this.goal);
    const shown = this.inertia.blend(this.goal, turned, HASTE[action] * Math.max(1, Math.min(tempo, 2.2)), dt);
    this.apply(shown, t, dt, steady);
    return struck;
  }

  /** Chód i bieg. Stopa, która stoi, cofa się dokładnie tak szybko, jak postać idzie, więc trzyma się ziemi. */
  private walk(dt: number): void {
    const { goal, options, drift, leg } = this;
    const speed = Math.hypot(drift.velocity.x, drift.velocity.z);
    const moving = speed > 0.4;
    const stride = strideFor(moving ? speed : TREADMILL, leg);
    const [dx, dz] = moving ? [drift.velocity.x / speed, drift.velocity.z / speed] : [0, 1];
    this.strideAt = (this.strideAt + stride.pace * dt) % 1;
    const at = this.strideAt;
    const { run, duty } = stride;
    const turn = at * WHOLE_TURN;
    const size = leg / 0.98;
    const weight = options.heavy ? 1.5 : 1;
    const wave = Math.cos(turn);
    const legs = !options.hover;
    // W biegu ciało jest najniżej, gdy noga stoi pod nim, a w chodzie właśnie wtedy najwyżej.
    const bounce = -Math.cos((at - duty / 2) * WHOLE_TURN * 2) * lerp(-0.018, options.heavy ? 0.035 : 0.05, run);
    const sway = Math.cos((at - duty / 2) * WHOLE_TURN);
    const lean = (options.hover ? 0.2 : 0.07 + 0.13 * run) * (options.heavy ? 0.8 : 1);
    goal.fill(0);
    const beast = this.limbs.hindL !== undefined;
    goal.set(legs ? [
      sway * 0.028 * weight * size, (-0.045 - 0.035 * run + bounce) * size, 0,
      lean * dz, -0.15 * wave * dz, -lean * dx - sway * 0.05 * weight,
    ] : [0, 0, 0, lean * dz, 0, -lean * dx], PELVIS);
    goal.set([lean * 0.9 * dz, legs ? 0.32 * wave * dz : 0, sway * 0.05 * weight], SPINE);

    const swing = legs ? lerp(0.42, 0.72, run) * dz : 0.05;
    const { rest = {}, march, staff } = options;
    const arm = (side: Side, way: number) => {
      const held = this.armed[side];
      const hang = rest[`arm${side}`] ?? [0, 0, 0];
      const bend = lerp(-0.45, -1.15, run);
      const reach = way * swing * (held ? 0.6 : 1);
      const tilt = side === 'L' ? hang[0] - reach * 0.1 : staff ? hang[0] + 0.12 : (march ?? hang[0]) + reach * 0.25;
      return legs
        ? [(held ? -0.12 : 0.1) + reach, 0, hang[2] * 1.15, 0, bend + reach * 0.45, tilt, 0]
        : [hang[0] * 0.4 + 0.25, 0, hang[2] * 1.3, 0, -0.45, tilt, 0];
    };
    goal.set(arm('R', -wave), ARM_R);
    goal.set(arm('L', wave), ARM_L);

    if (beast) {
      // Galop: grzbiet zwija się i prostuje, a łapy idą parami.
      goal[PELVIS + 1] = -0.05 + Math.sin(turn + 0.6) * 0.06 * run;
      goal[PELVIS + 3] = Math.sin(turn) * 0.16 * run;
      goal[PELVIS + 4] = goal[SPINE + 1] = 0;
      goal[SPINE] = -Math.sin(turn + 0.5) * 0.3 * run;
      goal[HEAD] = Math.sin(turn + 1.2) * 0.12;
    }
    if (!legs) return;
    const step: Step = { along: 0, lift: 0, pitch: 0 };
    const foot = (offset: number, phase: number, side: number) => {
      stepAt(phase, stride, leg, step);
      goal.set([dx * step.along - side * 0.045 * run * size, step.lift, dz * step.along, step.pitch * (dz < -0.3 ? -0.6 : 1)], offset);
    };
    foot(FOOT_L, at, 1);
    foot(FOOT_R, at + (beast ? 0.14 : 0.5), -1);
  }

  /** Postój: oddech, ciężar przenoszony z nogi na nogę i spojrzenia rzucane na boki. */
  private wait(t: number): void {
    const { goal, options } = this;
    const { rest = {}, carry, staff } = options;
    const breath = Math.sin(t * 1.7 + this.seed);
    const shift = Math.tanh(Math.sin(t * 0.37 + this.seed * 1.7) * 2.2);
    const size = this.leg / 0.98;
    const arm = (side: Side) => {
      const hang = rest[`arm${side}`] ?? [0, 0, 0];
      const held = this.armed[side];
      const tilt = side === 'R' && !staff ? carry ?? hang[0] : hang[0];
      return [hang[0] * 0.5 - breath * 0.02, 0, hang[2] * (1 + breath * 0.12), 0, (held ? -0.55 : -0.28) - breath * 0.03, tilt + breath * 0.02, 0];
    };
    goal.fill(0);
    if (this.limbs.hindL) {
      goal.set([shift * 0.02, -0.02 + breath * 0.008, 0, breath * 0.012, 0, shift * 0.02], PELVIS);
      goal.set([-breath * 0.02, 0, 0], SPINE);
      return;
    }
    goal.set([shift * 0.035 * size, (-0.035 + breath * 0.006 - Math.abs(shift) * 0.008) * size, 0, 0, shift * 0.07, -shift * 0.035], PELVIS);
    goal.set([breath * 0.022, -shift * 0.05, shift * 0.05], SPINE);
    goal.set([-breath * 0.015, 0], HEAD);
    goal.set(arm('R'), ARM_R);
    goal.set(arm('L'), ARM_L);
    goal.set([0.03 * size, 0, 0.07 * size, 0], FOOT_L);
    goal.set([-0.045 * size, 0, -0.06 * size, 0], FOOT_R);
  }

  private apply(p: Pose, t: number, dt: number, steady: boolean): void {
    const { options, drift } = this;
    const { hover = 0, rest = {} } = options;
    const { velocity, push, turn } = drift;
    const size = this.leg / 0.98;
    const get = (name: string) => this.bone.get(name)!;
    const spin = (bone: THREE.Bone, x: number, y: number, z: number) => bone.quaternion.setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

    // Rozpęd i hamowanie przechylają ciało, a skręt kładzie je do środka łuku.
    const forward = Math.hypot(velocity.x, velocity.z);
    const pitch = this.lean.z.update(clamp(push.z * 0.009, -0.22, 0.26), dt);
    const roll = this.lean.x.update(clamp(-push.x * 0.006 - turn * Math.min(forward, 4) * 0.012, -0.28, 0.28), dt);
    const [jx, jz] = [clamp(this.jar.x.update(0, dt), -0.8, 0.8), clamp(this.jar.z.update(0, dt), -0.8, 0.8)];
    const shock = Math.hypot(jx, jz);

    const [tempo, sweep] = options.flap ?? (hover ? [9, 0.5] : [1.9, 0.06]);
    this.wingAt = (this.wingAt + dt * tempo * (1 + Math.min(forward, 5) * 0.07)) % (WHOLE_TURN * 20);
    const afloat = hover ? hover + Math.sin(t * 1.5 + this.seed) * 0.07 - (this.pivots.has('wingL') ? Math.cos(this.wingAt - 0.5) * sweep * 0.09 : 0) : 0;

    // Miednica i kręgosłup.
    const pelvis = get('pelvis');
    const hip = this.binds[0]!;
    const bow = rest.body?.[0] ?? 0;
    const bend = options.stiff ? p[SPINE]! : 0;
    pelvis.position.set(hip.x + p[PELVIS]! * size + jx * 0.1, hip.y + p[PELVIS + 1]! * size + afloat - shock * 0.05, hip.z + p[PELVIS + 2]! * size + jz * 0.12);
    const [px, py, pz] = [p[PELVIS + 3]! + pitch * 0.5 + jz * 0.25 + bend, p[PELVIS + 4]!, p[PELVIS + 5]! + roll * 0.6 - jx * 0.25];
    spin(pelvis, px, py, pz);
    const [sx, sy, sz] = [p[SPINE]! - bend + bow + pitch * 0.5 + jz * 0.75, p[SPINE + 1]!, p[SPINE + 2]! + roll * 0.4 - jx * 0.75];
    spin(get('spine'), sx * 0.45, sy * 0.45, sz * 0.45);
    spin(get('chest'), sx * 0.55, sy * 0.55, sz * 0.55);

    // Głowa patrzy przed siebie, cokolwiek robi reszta ciała, i zerka na boki, gdy nic się nie dzieje.
    const beat = Math.floor(t * 0.42 + this.seed * 0.37);
    const chance = Math.sin(beat * 12.9898 + this.seed * 78.233) * 43758.5453 % 1;
    const look = this.glance.update(this.action === 'idle' && Math.abs(chance) > 0.45 ? chance * 0.75 : clamp(turn * 0.05, -0.35, 0.35), dt);
    const nod = options.lunges ? 0.4 : 0.75;
    if (this.bone.has('head')) spin(get('head'), -(px + sx) * nod + p[HEAD]! + jz * 0.7, -(py + sy) * 0.85 + p[HEAD + 1]! + look, -(pz + sz) * 0.5 - look * 0.12 - jx * 0.5);

    for (const [side, at, s] of [['R', ARM_R, -1], ['L', ARM_L, 1]] as const) {
      if (!this.bone.has(`arm${side}`)) continue;
      const [raise, yaw, spread, twist, elbow, tilt, rolled] = p.subarray(at, at + 7) as unknown as [number, number, number, number, number, number, number];
      aimArm(raise - jz * 0.5, yaw, spread + s * shock * 0.5, twist, get(`arm${side}`).quaternion);
      get(`fore${side}`).quaternion.setFromEuler(new THREE.Euler(Math.min(elbow, 0) - shock * 0.4, 0, 0));
      // Broń celuje względem ziemi, więc nadgarstek oddaje to, co dołożyły bark, łokieć i pochylenie ciała.
      const wrist = this.armed[side] ? clamp(tilt - raise - elbow - (px + sx) * Math.cos(yaw), -1.5, 2.3) + (side === 'L' ? this.trail.late.value * 0.4 : 0) : elbow * -0.12 - 0.05;
      get(`hand${side}`).quaternion.setFromEuler(new THREE.Euler(wrist, 0, rolled));
    }

    this.stand(p, size);
    this.hang(t, dt);

    for (const [side, s] of [['L', 1], ['R', -1]] as const) {
      if (!this.bone.has(`wing${side}`)) continue;
      const fold = rest[`wing${side}`] ?? [0, 0, 0];
      // Fala idzie od barku do końcówki, a w dół skrzydło bije szybciej, niż wraca.
      const beatAt = (lag: number) => { const a = this.wingAt - lag; return Math.sin(a + 0.35 * Math.sin(a)) * sweep; };
      const flare = p[WINGS]!;
      spin(get(`wing${side}`), fold[0], fold[1] + s * (p[WINGS + 1]! + Math.min(forward, 5) * 0.03), fold[2] + s * (beatAt(0) + flare * 0.7));
      spin(get(`wing${side}-mid`), 0, s * (0.06 + p[WINGS + 1]! * 0.4), s * (beatAt(0.95) * 0.75 + flare * 0.3 - 0.04));
      spin(get(`wing${side}-tip`), 0, s * 0.05, s * (beatAt(1.8) * 0.8 - flare * 0.2));
    }
    this.flow(t, dt, steady);
  }

  /** Stopy trafiają tam, gdzie mają stać, a kolana i biodra układają się same. */
  private stand(p: Pose, size: number): void {
    const beast = this.limbs.hindL !== undefined;
    for (const [name, limb] of Object.entries(this.limbs) as [keyof typeof this.limbs, Limb][]) {
      const { hip, parent, sole, thigh, shin, foot, upper, lower } = limb;
      // Tylne łapy odbijają się pół cyklu po przednich.
      const from = name.endsWith('L') ? FOOT_L : FOOT_R;
      let [x, y, z, tip] = [p[from]!, p[from + 1]!, p[from + 2]!, p[from + 3]!];
      if (name.startsWith('hind') && this.action === 'walk') {
        const step: Step = { along: 0, lift: 0, pitch: 0 };
        const speed = Math.hypot(this.drift.velocity.x, this.drift.velocity.z);
        stepAt(this.strideAt + (name === 'hindL' ? 0.52 : 0.62), strideFor(speed > 0.4 ? speed : TREADMILL, this.leg), this.leg, step);
        [x, y, z, tip] = [0, step.lift, step.along, step.pitch];
      }
      const k = this.action === 'walk' || this.action === 'idle' ? 1 : size;
      const ankle = new THREE.Vector3(hip.x + x * k, sole + Math.max(y, 0) * k, hip.z + z * k);
      const space = this.within(parent);
      ankle.applyMatrix4(space.clone().invert()).sub(thigh.position);
      solveLeg(ankle, upper, lower, thigh.quaternion, shin.quaternion);
      const turned = new THREE.Quaternion().setFromRotationMatrix(space).multiply(thigh.quaternion).multiply(shin.quaternion);
      const outward = beast ? 0 : Math.sign(hip.x) * 0.12;
      foot.quaternion.copy(turned.invert()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tip * (beast ? 0.6 : 1), outward, 0, 'YXZ')));
    }
  }

  /** Dół szaty, tabard i podkurczone nogi latających: idą za udami albo ciągną się za ruchem. */
  private hang(t: number, dt: number): void {
    const { velocity, push, turn } = this.drift;
    const back = this.trail.z.update(clamp(velocity.z * 0.085 + push.z * 0.006, -0.6, 0.75), dt);
    const late = this.trail.late.update(clamp(velocity.z * 0.07 + push.z * 0.012, -0.6, 0.8), dt);
    const aside = this.trail.x.update(clamp(-velocity.x * 0.07 - turn * 0.02, -0.5, 0.5), dt);
    for (const side of ['L', 'R'] as const) {
      const hem = this.bone.get(`hem${side}`);
      if (!hem) continue;
      const low = this.bone.get(`hem${side}-low`)!;
      const breeze = Math.sin(t * 1.4 + this.seed + (side === 'L' ? 0 : 1.1)) * 0.03;
      const limb = this.limbs[`leg${side}`];
      if (limb) {
        const knee = new THREE.Vector3(0, -1, 0).applyQuaternion(limb.thigh.quaternion);
        const shin = new THREE.Vector3(0, -1, 0).applyQuaternion(limb.shin.quaternion).applyQuaternion(limb.thigh.quaternion);
        const [a, b] = [Math.atan2(-knee.z, -knee.y), Math.atan2(-shin.z, -shin.y)];
        const top = a * 0.62 + back * 0.12 + breeze;
        hem.rotation.set(top, 0, aside * 0.3 + knee.x * 0.4);
        low.rotation.set((b * 0.55 - top) * 0.7 + late * 0.35 + breeze, 0, aside * 0.3);
      } else {
        hem.rotation.set(back * 0.75 + breeze, 0, aside * 0.6);
        low.rotation.set(late * 0.7 + breeze * 2.2, 0, aside * 0.7 + Math.sin(t * 1.9 + this.seed) * 0.04);
      }
    }
  }

  private flow(t: number, dt: number, steady: boolean): void {
    if (!this.cape && !this.tail) return;
    const { carry, facing } = this.drift;
    const anchor = (name: string) => {
      const bone = this.bone.get(name)!;
      const at = this.binds[this.bones.indexOf(bone)]!;
      return this.within(bone).multiply(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z));
    };
    // Ziemia w układzie postaci: leżącemu peleryna kładzie się na bruku, a nie pod nim.
    const scale = this.root.matrixWorld.getMaxScaleOnAxis() || 1;
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(facing);
    const floor = new THREE.Plane(up, this.root.matrixWorld.elements[13]! / scale - 0.03);
    if (this.cape) {
      this.obstruct();
      this.cape.update(dt, t, anchor('chest'), steady ? carry : null, facing, this.obstacles, floor);
    }
    const lively = 0.05 + Math.min(this.drift.velocity.length(), 4) * 0.012;
    const flat = this.pivots.has('hindL') || !this.options.lunges ? 1 : 0.7;
    this.tail?.update(dt, t, anchor('pelvis'), steady ? carry : null, facing, [], floor, (goal, row) => {
      goal.x += Math.sin(t * 2.1 - row * 0.75 + this.seed) * lively * row ** 1.25 * flat;
      goal.y += Math.sin(t * 1.3 - row * 0.6 + this.seed) * lively * 0.35 * row;
    });
  }

  /** Kule, od których odbija się peleryna: miednica, klatka, kolana, kostki i uda. */
  private obstruct(): void {
    const put = (i: number, matrix: THREE.Matrix4, y = 0) => this.obstacles[i]!.at.set(0, y, 0).applyMatrix4(matrix);
    put(0, this.within(this.bone.get('pelvis')!), -0.05);
    put(1, this.within(this.bone.get('chest')!));
    (['legL', 'legR'] as const).forEach((name, i) => {
      const limb = this.limbs[name];
      if (!limb) return;
      put(2 + i, this.within(limb.thigh), -limb.upper * 0.5);
      put(4 + i, this.within(limb.shin));
      put(6 + i, this.within(limb.foot));
    });
  }

  /** Położenie kości w układzie całej postaci. */
  private within(bone: THREE.Object3D): THREE.Matrix4 {
    const out = new THREE.Matrix4();
    for (let o: THREE.Object3D | null = bone; o && o !== this.root; o = o.parent) {
      o.updateMatrix();
      out.premultiply(o.matrix);
    }
    return out;
  }
}
