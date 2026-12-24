import * as THREE from 'three';

/**
 * Ruch zapisany w liczbach: poza to 35 kanałów, a klip to kilka póz kluczowych na osi czasu.
 * Między nimi biegnie gładka krzywa, a przejście z klipu do klipu nie gubi rozpędu.
 */
export type Action = 'idle' | 'walk' | 'hammer' | 'slash' | 'backhand' | 'whirl' | 'cast' | 'summon' | 'dash' | 'fall';

/** Ruchy zakończone ciosem albo zaklęciem. Pozostałe niczego nie trafiają. */
export const STRIKES: ReadonlySet<Action> = new Set<Action>(['hammer', 'slash', 'backhand', 'whirl', 'cast', 'summon']);

/** Ile sekund trwa jeden obieg ruchu w zwykłym tempie. */
export const PERIOD: Record<Action, number> = { idle: 4, walk: 1, hammer: 1.05, slash: 1.15, backhand: 1.15, whirl: 0.6, cast: 1.9, summon: 1.6, dash: 0.5, fall: 4 };

/** W tej części ruchu cios trafia w cel. */
export const STRIKE_AT = 0.68;

/**
 * Grupy kanałów i ich miejsce w tablicy. Kąty w radianach, postać patrzy w +Z.
 * - pelvis: przesunięcie x, y, z i obrót x, y, z
 * - spine: zgięcie, skręt i przechył tułowia; head: pochylenie i skręt ponad to, co głowa wyrównuje sama
 * - ramię: uniesienie (ujemne do przodu), odwiedzenie na bok wokół pionu, odstawienie od ciała, obrót wzdłuż osi,
 *   łokieć (ujemny zgina), kierunek broni względem ziemi (0 przed siebie, -PI/2 w górę), obrót nadgarstka
 * - stopa: przesunięcie x, y, z od pozycji spoczynkowej i pochylenie
 * - wings: uniesienie i odchylenie do tyłu
 */
export const CHANNELS = { pelvis: [0, 6], spine: [6, 3], head: [9, 2], armR: [11, 7], armL: [18, 7], footL: [25, 4], footR: [29, 4], wings: [33, 2] } as const;
export const POSE_SIZE = 35;
export type Pose = Float32Array;
type Key = { [Group in keyof typeof CHANNELS]?: number[] };

export function pose(...keys: Key[]): Pose {
  const out = new Float32Array(POSE_SIZE);
  for (const key of keys) for (const [group, values] of Object.entries(key)) out.set(values, CHANNELS[group as keyof typeof CHANNELS][0]);
  return out;
}

/** Pozy kluczowe na osi 0..1. Czego klucz nie podaje, bierze z pozycji wyjściowej. */
export class Clip {
  private times: number[];
  private poses: Pose[];
  private slopes: Pose[];

  /** `loops`: koniec przechodzi płynnie w początek, który dopisuje się sam. */
  constructor(base: Key, keys: [time: number, key: Key][], loops = true) {
    this.times = keys.map(([time]) => time);
    this.poses = keys.map(([, key]) => pose(base, key));
    if (loops) {
      this.times.push(1);
      this.poses.push(this.poses[0]!);
    }
    const { times, poses } = this;
    const last = poses.length - 1;
    const rise = (i: number, c: number) => (poses[i + 1]![c]! - poses[i]![c]!) / (times[i + 1]! - times[i]!);
    // Styczne Fritscha-Carlsona: krzywa jest gładka, ale nigdy nie wyskakuje poza pozy, które łączy.
    this.slopes = poses.map((_, i) => Float32Array.from({ length: POSE_SIZE }, (_, c) => {
      const wraps = loops && (i === 0 || i === last);
      if (!wraps && (i === 0 || i === last)) return 0;
      const [before, after] = wraps ? [rise(last - 1, c), rise(0, c)] : [rise(i - 1, c), rise(i, c)];
      return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
    }));
  }

  sample(at: number, out: Pose): Pose {
    const { times, poses, slopes } = this;
    let i = 0;
    while (i < times.length - 2 && at > times[i + 1]!) i++;
    const span = times[i + 1]! - times[i]!;
    const u = THREE.MathUtils.clamp((at - times[i]!) / span, 0, 1);
    const [u2, u3] = [u * u, u * u * u];
    const [a, b, ta, tb] = [2 * u3 - 3 * u2 + 1, 3 * u2 - 2 * u3, (u3 - 2 * u2 + u) * span, (u3 - u2) * span];
    for (let c = 0; c < POSE_SIZE; c++) out[c] = a * poses[i]![c]! + b * poses[i + 1]![c]! + ta * slopes[i]![c]! + tb * slopes[i + 1]![c]!;
    return out;
  }
}

/** Sprężyna tłumiona: `damping` 1 wraca bez kołysania, mniej daje rozkołys. */
export class Spring {
  value = 0;
  speed = 0;
  private stiffness: number;
  private drag: number;

  constructor(frequency: number, damping = 1) {
    this.stiffness = (frequency * Math.PI * 2) ** 2;
    this.drag = 2 * damping * frequency * Math.PI * 2;
  }

  update(goal: number, dt: number): number {
    // Małe kroki, bo sztywna sprężyna przy 10 klatkach na sekundę by wybuchła.
    const steps = Math.ceil(dt / 0.012);
    for (let i = 0; i < steps; i++) {
      this.speed += ((goal - this.value) * this.stiffness - this.speed * this.drag) * (dt / steps);
      this.value += this.speed * (dt / steps);
    }
    return this.value;
  }
}

/**
 * Przejście między ruchami. Nowy ruch gra od razu, a różnica względem tego, co było widać
 * (razem z rozpędem), wygasa sama. Dzięki temu cios wychodzi z biegu bez szarpnięcia i bez opóźnienia.
 */
export class Inertia {
  readonly shown: Pose = new Float32Array(POSE_SIZE);
  private offset: Pose = new Float32Array(POSE_SIZE);
  private drift: Pose = new Float32Array(POSE_SIZE);
  private speed: Pose = new Float32Array(POSE_SIZE);
  private fresh = true;

  /** `turned`: ruch właśnie się zmienił. `rate`: jak szybko gaśnie różnica, 1/s. */
  blend(goal: Pose, turned: boolean, rate: number, dt: number): Pose {
    const { shown, offset, drift, speed } = this;
    const decay = Math.exp(-rate * dt);
    for (let c = 0; c < POSE_SIZE; c++) {
      if (this.fresh) offset[c] = drift[c] = 0;
      else if (turned) {
        offset[c] = shown[c]! - goal[c]!;
        drift[c] = THREE.MathUtils.clamp(speed[c]!, -9, 9);
      }
      const push = drift[c]! + offset[c]! * rate;
      offset[c] = (offset[c]! + push * dt) * decay;
      drift[c] = (drift[c]! - push * rate * dt) * decay;
      const next = goal[c]! + offset[c]!;
      speed[c] = this.fresh || dt <= 0 ? 0 : (next - shown[c]!) / dt;
      shown[c] = next;
    }
    this.fresh = false;
    return shown;
  }
}

export interface ClipStyle {
  /** Kierunek broni w spoczynku. */
  carry: number;
  /** To samo dla lewej ręki: tarcza albo latarnia. */
  shield: number;
  /** O tyle ręce odstają od ciała. */
  spreadR: number;
  spreadL: number;
  /** Pchnięcie zamiast cięcia: trójząb. */
  thrust: boolean;
  /** Uderza obiema rękami naraz. */
  twoFisted: boolean;
  /** Kuje tuż przed sobą, zamiast sięgać daleko: młot spada na kowadło, a nie za nie. */
  close: boolean;
  /** Bez rąk: atakuje całym ciałem. */
  lunges: boolean;
}

/** Prawa ręka odbita na lewą. */
const mirrored = ([pitch, yaw, spread, twist, elbow, tilt, roll]: number[]) => [pitch!, -yaw!, -spread!, -twist!, elbow!, tilt!, -roll!];

export function clipsFor(style: ClipStyle): Record<Exclude<Action, 'idle' | 'walk'>, Clip> {
  const { shield, spreadR, spreadL } = style;
  const offhand = [-0.45, 0.2, spreadL, 0, -1.05, shield, 0];
  const guard: Key = {
    pelvis: [0, -0.05, 0, 0.02, -0.2, 0], spine: [0.08, -0.12, 0], armR: [-0.3, -0.15, spreadR, 0, -1.05, -0.9, 0], armL: offhand,
    footL: [0.03, 0, 0.17, 0], footR: [-0.05, 0, -0.15, 0],
  };
  const both = (keys: [number, Key][]): [number, Key][] =>
    style.twoFisted ? keys.map(([time, key]) => [time, key.armR ? { ...key, armL: mirrored(key.armR) } : key]) : keys;

  const lunge = (reach: number, dip: number) => new Clip({}, [
    [0, { pelvis: [0, -0.03, 0, 0, 0, 0] }],
    [0.42, { pelvis: [0, -0.13, -0.24, -0.16, 0.05, 0], spine: [-0.34, 0.08, 0], head: [0.14, 0], footL: [0, 0, -0.04, 0], footR: [0, 0, -0.06, 0], wings: [0.55, 0.1] }],
    [0.57, { pelvis: [0, -0.1, -0.2, -0.2, 0.03, 0], spine: [-0.42, 0.05, 0], head: [0.05, 0], footL: [0, 0.1, 0.02, -0.2], footR: [0, 0.06, 0, -0.2], wings: [0.7, 0.05] }],
    [STRIKE_AT, { pelvis: [0, dip, reach, 0.2, 0, 0], spine: [0.42, -0.05, 0], head: [0.22, 0], footL: [0, 0, reach * 0.9, 0], footR: [0, 0, reach * 0.75, 0], wings: [-0.45, 0.35] }],
    [0.8, { pelvis: [0, dip * 0.8, reach * 0.75, 0.15, -0.02, 0], spine: [0.3, -0.1, 0], head: [-0.08, 0], footL: [0, 0, reach * 0.7, 0], footR: [0, 0, reach * 0.5, 0], wings: [-0.1, 0.3] }],
  ]);

  const landing: Key = style.close
    ? { pelvis: [0, -0.07, -0.02, 0.1, 0.04, 0], spine: [0.26, 0.08, 0], armR: [0.2, 0.05, spreadR * 0.4, 0, -1.35, -0.02, 0] }
    : { pelvis: [0, -0.17, 0.1, 0.16, 0.06, 0], spine: [0.42, 0.1, 0], armR: [-1, 0.05, spreadR * 0.4, 0, -0.3, 0.1, 0] };
  const bounce: Key = style.close
    ? { pelvis: [0, -0.07, -0.02, 0.1, 0.05, 0], spine: [0.26, 0.09, 0], armR: [0.02, 0.05, spreadR * 0.4, 0, -1.55, -0.5, 0] }
    : { pelvis: [0, -0.18, 0.09, 0.16, 0.08, 0], spine: [0.44, 0.12, 0], armR: [-1.05, 0.05, spreadR * 0.4, 0, -0.55, -0.22, 0] };
  const hammer = new Clip(guard, both([
    [0, {}],
    [0.4, { pelvis: [0, 0.0, -0.09, -0.08, -0.32, 0.03], spine: [-0.26, -0.24, -0.05], armR: [-2.55, -0.05, spreadR, 0, -1.25, -2.7, 0], armL: [-0.95, 0.15, spreadL, 0, -0.8, shield, 0], footL: [0.03, 0.03, 0.2, -0.2] }],
    [0.55, { pelvis: [0, 0.02, -0.06, -0.08, -0.24, 0.02], spine: [-0.3, -0.18, -0.04], armR: [-2.75, 0, spreadR, 0, -1.4, -3, 0], armL: [-1.1, 0.1, spreadL, 0, -0.6, shield, 0], footL: [0.03, 0.05, 0.24, -0.25] }],
    [STRIKE_AT, { ...landing, armL: [-0.2, 0.5, spreadL * 1.5, 0, -1.15, shield, 0], footL: [0.04, 0, 0.3, 0], footR: [-0.05, 0.03, -0.16, 0.3] }],
    // Odbicie od kowadła: ręka wraca kawałek, zanim opadnie reszta ciała.
    [0.76, { ...bounce, armL: [-0.15, 0.5, spreadL * 1.4, 0, -1.1, shield, 0], footL: [0.04, 0, 0.3, 0], footR: [-0.05, 0.02, -0.16, 0.2] }],
    [0.86, { pelvis: [0, -0.12, 0.05, 0.1, -0.04, 0], spine: [0.26, 0, 0], armR: [-0.7, -0.05, spreadR, 0, -0.8, -0.15, 0], footL: [0.03, 0, 0.25, 0] }],
  ]));

  // Skręt idzie od ziemi: najpierw biodra, potem tułów, na końcu ręka i klinga.
  const slash = new Clip(guard, both([
    [0, {}],
    [0.38, { pelvis: [-0.02, -0.08, -0.1, 0.02, -0.5, 0], spine: [0.02, -0.55, 0.05], armR: [-1.35, -1.1, spreadR, 0, -1.35, -1.75, 0], armL: [-0.95, 0.35, spreadL, 0, -0.75, shield, 0], footL: [0.03, 0.02, 0.16, -0.15], footR: [-0.06, 0, -0.2, 0] }],
    [0.54, { pelvis: [-0.02, -0.09, -0.06, 0.04, -0.42, 0], spine: [0.02, -0.68, 0.06], armR: [-1.45, -1.25, spreadR, 0, -1.45, -1.9, 0], armL: [-1.05, 0.3, spreadL, 0, -0.6, shield, 0], footL: [0.03, 0.08, 0.26, -0.3], footR: [-0.06, 0, -0.2, 0] }],
    [0.62, { pelvis: [0, -0.1, 0.06, 0.08, 0.05, 0], spine: [0.1, -0.35, 0.02], armR: [-1.45, -0.85, spreadR * 0.6, 0, -0.85, -0.7, 0], armL: [-0.6, 0.5, spreadL, 0, -1, shield, 0], footL: [0.03, 0.02, 0.38, -0.15], footR: [-0.06, 0.02, -0.2, 0.2] }],
    [STRIKE_AT, { pelvis: [0.01, -0.13, 0.12, 0.1, 0.32, 0], spine: [0.16, 0.28, -0.03], armR: [-1.42, 0.05, 0, 0, -0.15, 0.05, 0], armL: [-0.1, 0.55, spreadL * 1.6, 0, -1.2, shield, 0], footL: [0.03, 0, 0.4, 0], footR: [-0.05, 0.04, -0.2, 0.45] }],
    [0.77, { pelvis: [0.02, -0.12, 0.13, 0.1, 0.46, 0], spine: [0.18, 0.6, -0.05], armR: [-1.2, 0.95, 0, 0, -0.5, 0.15, 0], armL: [0.15, 0.5, spreadL * 1.8, 0, -1.1, shield, 0], footL: [0.03, 0, 0.4, 0], footR: [-0.05, 0.05, -0.18, 0.5] }],
    [0.87, { pelvis: [0.01, -0.1, 0.08, 0.07, 0.26, 0], spine: [0.14, 0.34, 0], armR: [-0.8, 0.55, spreadR * 0.4, 0, -0.95, -0.35, 0], footL: [0.03, 0, 0.32, 0], footR: [-0.05, 0.02, -0.17, 0.2] }],
  ]));

  const thrust = new Clip(guard, [
    [0, {}],
    [0.45, { pelvis: [0, -0.09, -0.14, -0.02, -0.5, 0], spine: [-0.06, -0.4, 0], armR: [0.35, -0.2, spreadR, 0, -1.75, -0.08, 0], armL: [-1.3, 0.05, spreadL, 0, -0.35, shield, 0], footL: [0.02, 0.06, 0.16, -0.25] }],
    [0.57, { pelvis: [0, -0.1, -0.1, 0, -0.44, 0], spine: [-0.04, -0.44, 0], armR: [0.45, -0.2, spreadR, 0, -1.9, -0.05, 0], armL: [-1.4, 0, spreadL, 0, -0.25, shield, 0], footL: [0.02, 0.07, 0.3, -0.3] }],
    [STRIKE_AT, { pelvis: [0, -0.15, 0.2, 0.14, 0.3, 0], spine: [0.24, 0.3, 0], armR: [-1.4, 0.1, 0, 0, -0.1, 0.06, 0], armL: [0.3, 0.3, spreadL * 1.6, 0, -0.9, shield, 0], footL: [0.02, 0, 0.44, 0], footR: [-0.05, 0.05, -0.18, 0.5] }],
    [0.78, { pelvis: [0, -0.14, 0.18, 0.13, 0.26, 0], spine: [0.22, 0.24, 0], armR: [-1.3, 0.08, 0, 0, -0.3, 0.04, 0], armL: [0.2, 0.3, spreadL * 1.5, 0, -0.9, shield, 0], footL: [0.02, 0, 0.44, 0], footR: [-0.05, 0.05, -0.18, 0.45] }],
    [0.9, { pelvis: [0, -0.08, 0.04, 0.05, -0.1, 0], armR: [-0.4, -0.1, spreadR, 0, -1.2, -0.3, 0], footL: [0.02, 0.03, 0.26, 0] }],
  ]);

  const backhand = new Clip(guard, [
    [0, {}],
    [0.38, { pelvis: [0.02, -0.1, 0, 0.06, 0.42, 0], spine: [0.12, 0.55, -0.04], armR: [-1.15, 1.05, 0, 0, -1.3, -0.6, 0], armL: [0.1, 0.45, spreadL * 1.6, 0, -1.1, shield, 0], footL: [0.03, 0, 0.3, 0], footR: [-0.05, 0.03, -0.1, 0.3] }],
    [0.53, { pelvis: [0.02, -0.11, 0.02, 0.06, 0.4, 0], spine: [0.12, 0.64, -0.04], armR: [-1.2, 1.2, 0, 0, -1.45, -0.7, 0], armL: [0.15, 0.45, spreadL * 1.6, 0, -1.1, shield, 0], footL: [0.03, 0, 0.3, 0], footR: [-0.05, 0.08, 0.05, 0.1] }],
    [0.61, { pelvis: [0, -0.11, 0.08, 0.08, 0.02, 0], spine: [0.12, 0.3, 0], armR: [-1.35, 0.75, 0, 0, -0.9, -0.3, 0], footL: [0.03, 0, 0.26, 0], footR: [-0.05, 0.02, 0.26, -0.1] }],
    [STRIKE_AT, { pelvis: [-0.01, -0.13, 0.13, 0.08, -0.32, 0], spine: [0.12, -0.24, 0.03], armR: [-1.45, -0.15, spreadR * 0.5, 0, -0.12, -0.05, 0], armL: [-0.7, 0.3, spreadL, 0, -1, shield, 0], footL: [0.03, 0.04, 0.02, 0.45], footR: [-0.05, 0, 0.3, 0] }],
    [0.77, { pelvis: [-0.02, -0.11, 0.13, 0.06, -0.46, 0], spine: [0.06, -0.54, 0.05], armR: [-1.4, -1.1, spreadR, 0, -0.4, -0.35, 0], armL: [-0.95, 0.25, spreadL, 0, -0.8, shield, 0], footL: [0.03, 0.05, 0, 0.5], footR: [-0.05, 0, 0.3, 0] }],
    [0.88, { pelvis: [0, -0.08, 0.06, 0.04, -0.34, 0], spine: [0.08, -0.3, 0], armR: [-0.8, -0.6, spreadR, 0, -0.9, -0.7, 0], footL: [0.03, 0.02, 0.08, 0.2], footR: [-0.05, 0, 0.12, 0] }],
  ]);

  // Obrót całego ciała dokłada ten, kto steruje postacią. Stopy drobią, żeby było po czym się kręcić.
  const spinning: Key = { pelvis: [0, -0.16, 0, 0.12, 0, 0.06], spine: [0.16, -0.25, 0], armR: [-1.42, -1.05, spreadR, 0, -0.12, 0, 0], armL: [-1.2, 1, spreadL, 0, -0.6, shield, 0] };
  const whirl = new Clip(spinning, [
    [0, { footL: [0.08, 0.12, 0.2, -0.2], footR: [-0.08, 0, -0.12, 0.2] }],
    [0.25, { footL: [0.1, 0, 0.12, 0], footR: [-0.08, 0.1, -0.05, 0.4] }],
    [0.5, { footL: [0.08, 0, -0.1, 0.2], footR: [-0.08, 0.12, 0.2, -0.2] }],
    [0.75, { footL: [0.08, 0.1, -0.05, 0.4], footR: [-0.1, 0, 0.12, 0] }],
  ]);

  const cast = new Clip(guard, [
    [0, { armR: [-0.55, -0.1, spreadR, 0, -0.95, style.carry, 0], armL: [-0.75, -0.15, spreadL, 0, -1.2, shield, 0] }],
    [0.3, { pelvis: [0, -0.07, -0.05, -0.02, 0.1, 0], spine: [0.1, 0.14, 0], armR: [-0.45, -0.2, spreadR, 0, -1.35, style.carry + 0.12, 0], armL: [-0.75, -0.45, spreadL, 0, -1.75, shield, 0], head: [0.12, 0] }],
    [0.54, { pelvis: [0, -0.1, -0.09, -0.04, 0.24, 0], spine: [0.02, 0.3, 0], armR: [-0.6, -0.3, spreadR * 1.5, 0, -1.55, style.carry + 0.05, 0], armL: [-0.45, -0.1, spreadL * 1.4, 0, -2, shield, 0], head: [0.15, 0], footL: [0.03, 0.04, 0.2, -0.2] }],
    [STRIKE_AT, { pelvis: [0, -0.02, 0.07, 0.02, -0.24, 0], spine: [-0.1, -0.24, 0], armR: [-1.95, -0.25, spreadR, 0, -0.45, style.carry - 0.12, 0], armL: [-1.6, -0.1, spreadL * 0.3, 0, -0.12, shield, 0], head: [-0.12, 0], footL: [0.03, 0, 0.28, 0], footR: [-0.05, 0.02, -0.15, 0.25] }],
    [0.8, { pelvis: [0, -0.02, 0.07, 0.02, -0.26, 0], spine: [-0.12, -0.24, 0], armR: [-2, -0.25, spreadR, 0, -0.5, style.carry - 0.1, 0], armL: [-1.65, -0.05, spreadL * 0.3, 0, -0.2, shield, 0], head: [-0.1, 0], footL: [0.03, 0, 0.28, 0], footR: [-0.05, 0.02, -0.15, 0.2] }],
  ]);

  const summon = new Clip(guard, [
    [0, { armR: [-0.7, -0.15, spreadR, 0, -0.9, style.carry, 0], armL: [-0.7, 0.15, spreadL, 0, -1, shield, 0] }],
    [0.45, { pelvis: [0, -0.16, -0.02, 0.08, 0, 0], spine: [0.3, 0, 0], armR: [-0.35, -0.3, spreadR * 1.6, 0, -1.2, style.carry + 0.2, 0], armL: [-0.25, 0.3, spreadL * 1.6, 0, -1.2, shield, 0], head: [0.2, 0], wings: [-0.3, 0.3] }],
    [0.56, { pelvis: [0, -0.15, -0.02, 0.06, 0, 0], spine: [0.28, 0, 0], armR: [-0.6, -0.35, spreadR * 1.8, 0, -1.25, style.carry + 0.15, 0], armL: [-0.5, 0.35, spreadL * 1.8, 0, -1.25, shield, 0], head: [0.18, 0], wings: [-0.2, 0.3] }],
    [STRIKE_AT, { pelvis: [0, 0.01, 0.03, -0.05, 0, 0], spine: [-0.26, 0, 0], armR: [-2.45, -0.45, spreadR * 2, 0, -0.3, style.carry - 0.1, 0], armL: [-2.45, 0.45, spreadL * 2, 0, -0.3, shield, 0], head: [-0.3, 0], footR: [-0.05, 0, -0.12, 0.1], wings: [0.55, 0] }],
    [0.84, { pelvis: [0, 0, 0.03, -0.05, 0.03, 0], spine: [-0.24, 0.03, 0], armR: [-2.35, -0.55, spreadR * 2, 0, -0.45, style.carry - 0.05, 0], armL: [-2.35, 0.55, spreadL * 2, 0, -0.45, shield, 0], head: [-0.28, 0], footR: [-0.05, 0, -0.12, 0.1], wings: [0.45, 0] }],
  ]);

  const dash = new Clip({
    pelvis: [0, -0.24, 0.04, 0.3, -0.2, 0], spine: [0.38, -0.2, 0], armR: [0.75, -0.3, spreadR * 1.5, 0, -0.5, 0.5, 0], armL: [-0.9, 0.3, spreadL, 0, -1.3, shield, 0],
    footL: [0.02, 0.04, 0.42, -0.25], footR: [-0.02, 0.16, -0.62, 1], wings: [0.2, 0.6],
  }, [[0, {}], [0.5, { pelvis: [0, -0.2, 0.04, 0.26, -0.2, 0] }]]);

  // Leży na plecach: obrót całej postaci do poziomu dokłada ten, kto nią kieruje.
  const fall = new Clip({
    pelvis: [0, -0.04, 0, 0.1, 0, 0.05], spine: [-0.12, 0.12, 0.08], head: [-0.25, 0.4], armR: [-0.35, -0.9, spreadR * 6, 0, -0.5, 0.5, 0], armL: [-0.4, 0.7, spreadL * 5, 0, -0.9, shield, 0],
    footL: [0.12, 0.22, 0.16, 0.4], footR: [-0.08, 0.02, 0.02, 0.5], wings: [-0.4, 0.3],
  }, [[0, {}], [0.5, { spine: [-0.1, 0.12, 0.08] }]]);

  const attack = style.lunges ? lunge(0.46, -0.06) : null;
  const cut = style.thrust ? thrust : slash;
  return { hammer: attack ?? hammer, slash: attack ?? cut, backhand: attack ?? (style.thrust ? thrust : backhand), whirl, cast: attack ?? cast, summon: style.lunges ? lunge(0.2, 0.05) : summon, dash, fall };
}
