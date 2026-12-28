import * as THREE from 'three';
import { tr } from '../../shared/lang.ts';
import type { LocationId } from '../shared/protocol.ts';
import { Music } from './music.ts';
import { onPrefs, prefs } from './prefs.ts';
import { Synth } from './synth.ts';

/** Dźwięki rycerza i walki, potem wieści i okna. */
export type Cue =
  | 'swing' | 'heave' | 'whirl' | 'step' | 'dash' | 'hit' | 'crush' | 'kill' | 'hurt' | 'dodge' | 'fallen'
  | 'wave' | 'cleared' | 'rise' | 'warn' | 'swipe' | 'charge' | 'slam' | 'orb' | 'shatter' | 'thunder'
  | 'page' | 'click' | 'horn' | 'scroll' | 'deed' | 'level' | 'relic' | 'build' | 'depart';

/** Co słychać dookoła, każde 0..1. */
export interface Surroundings {
  /** Bliskość ogniska. */
  fire: number;
  wind: number;
  rain: number;
  night: number;
  fight: number;
  /** Ilu bohaterów właśnie pracuje. */
  work: number;
}

/** Częściej niż co tyle sekund ten sam dźwięk tylko by dudnił. */
const GAP: Partial<Record<Cue, number>> = { hit: 0.03, crush: 0.05, kill: 0.05, rise: 0.12, warn: 0.09, shatter: 0.05, orb: 0.05, click: 0.04, deed: 0.12, horn: 1.2, scroll: 0.8 };
/** Ważna wieść na chwilę ucisza muzykę. */
const DUCKING: Partial<Record<Cue, number>> = { horn: 1.3, scroll: 1.2, level: 2.4, relic: 2.4, build: 1.6, fallen: 2, thunder: 0.8 };

/** Cała oprawa dźwiękowa. Wszystko powstaje z oscylatorów i szumu, bez jednego pliku. */
export class Sound {
  private synth: Synth | null = null;
  private music: Music | null = null;
  private last = new Map<Cue, number>();
  private ear = { at: new THREE.Vector3(), right: new THREE.Vector3(1, 0, 0) };
  private crackle = 0;
  private chirps = [0.4, 0.9];
  private owl = 25;

  constructor() {
    // Przeglądarka wpuszcza dźwięk dopiero po geście człowieka.
    const wake = () => {
      if (!this.synth) this.start();
      if (this.synth!.context instanceof AudioContext && this.synth!.context.state === 'suspended') void this.synth!.context.resume();
    };
    for (const event of ['pointerdown', 'keydown']) addEventListener(event, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => this.balance());
    onPrefs(() => this.balance());
  }

  play(cue: Cue, power = 1, at: THREE.Vector3 | null = null): void {
    const { synth } = this;
    // Zegar uśpionego kontekstu stoi, więc zlecone dźwięki wybuchłyby naraz po wznowieniu.
    if (!synth || prefs.muted || (synth.context as AudioContext).state !== 'running') return;
    const now = synth.now;
    if (now - (this.last.get(cue) ?? -9) < (GAP[cue] ?? 0)) return;
    this.last.set(cue, now);
    const { pan, near } = this.hear(at);
    CUES[cue](synth, power * near, pan);
    if (DUCKING[cue]) synth.duck(DUCKING[cue]!);
  }

  /** Bohaterowie pracują: młot w kuźni, miecz na arenie, zaklęcia przy wieży. */
  work(place: LocationId, at: THREE.Vector3): void {
    const { synth } = this;
    if (!synth || document.hidden || (synth.context as AudioContext).state !== 'running') return;
    const { pan, near } = this.hear(at);
    WORK[place]?.(synth, near, pan);
  }

  /** Raz na klatkę: gdzie stoi rycerz, jak patrzy kamera i co się dzieje dookoła. */
  update(dt: number, at: THREE.Vector3, camera: THREE.Camera, around: Surroundings): void {
    this.ear.at.copy(at);
    this.ear.right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    const { synth, music } = this;
    if (!synth || (synth.context as AudioContext).state !== 'running') return;
    synth.breathe(around);
    music!.mood(around.fight, around.work);
    if (document.hidden) return;
    this.crackle -= dt * (0.6 + around.fire * 9);
    if (this.crackle < 0) {
      this.crackle = -Math.log(1 - Math.random() * 0.98);
      synth.hiss({ bus: 'ambience', length: 0.012 + Math.random() * 0.03, from: 1400 + Math.random() * 4200, q: 1.6, gain: (0.03 + Math.random() ** 4 * 0.24) * around.fire, pan: Math.random() * 0.5 - 0.25 });
    }
    const insects = around.night * (1 - around.rain) * (1 - around.fight * 0.7);
    for (const [i, wait] of this.chirps.entries()) {
      this.chirps[i] = wait - dt;
      if (wait > 0) continue;
      this.chirps[i] = (i ? 0.95 : 0.62) + Math.random() * (Math.random() < 0.12 ? 3 : 0.12);
      if (insects > 0.05) for (let k = 0; k < 3; k++) synth.tone({ bus: 'ambience', from: (i ? 4720 : 4260) + k * 14, delay: k * 0.034, attack: 0.006, decay: 0.02, gain: 0.011 * insects, pan: i ? 0.55 : -0.5 });
    }
    this.owl -= dt;
    if (this.owl < 0) {
      this.owl = 45 + Math.random() * 70;
      if (insects > 0.4) for (const [delay, length] of [[0, 0.34], [0.62, 0.16], [0.84, 0.5]] as const) synth.tone({ bus: 'ambience', from: 372, to: 348, delay, attack: 0.07, decay: length, gain: 0.03, pan: -0.6, hall: 0.9 });
    }
  }

  private start(): void {
    // Otwarcie głośników potrafi zatrzymać grę na pół sekundy. Chrome umie zacząć bez nich i podłączyć je w tle, a inne przeglądarki pominą tę opcję.
    const context = new AudioContext({ latencyHint: 'interactive', sinkId: { type: 'none' } } as AudioContextOptions) as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    context.setSinkId?.('').catch((error: unknown) => console.warn(tr('Nie udało się podłączyć głośników', 'Could not connect the speakers'), error));
    this.synth = new Synth(context);
    this.music = new Music(this.synth);
    this.balance();
    setInterval(() => { if (!document.hidden && (this.synth!.context as AudioContext).state === 'running') this.music!.schedule(); }, 110);
  }

  /** Suwaki z menu. Karta w tle milknie, ale róg i dzwon nadal wołają. */
  private balance(): void {
    const away = document.hidden ? 0 : 1;
    this.synth?.balance({ master: prefs.muted ? 0 : prefs.master, music: prefs.music * away, effects: prefs.effects, ambience: prefs.ambience * away });
  }

  private hear(at: THREE.Vector3 | null): { pan: number; near: number } {
    if (!at) return { pan: 0, near: 1 };
    const [dx, dz] = [at.x - this.ear.at.x, at.z - this.ear.at.z];
    return { pan: THREE.MathUtils.clamp((dx * this.ear.right.x + dz * this.ear.right.z) / 13, -0.85, 0.85), near: 1 / (1 + Math.hypot(dx, dz) / 11) };
  }
}

type Play = (s: Synth, power: number, pan: number) => void;
const some = (min: number, max: number) => min + Math.random() * (max - min);
/** Dzwonek albo stal: nieharmoniczne składowe gasną tym szybciej, im wyższe. */
const bell = (s: Synth, note: number, gain: number, decay: number, delay = 0, pan = 0, hall = 0.5) => {
  for (const [ratio, level, length] of [[1, 1, 1], [2.76, 0.42, 0.55], [5.4, 0.2, 0.3], [8.93, 0.09, 0.16]] as const) s.tone({ from: note * ratio, delay, attack: 0.002, decay: decay * length, gain: gain * level, pan, hall });
};
const drum = (s: Synth, from: number, to: number, gain: number, decay: number, delay = 0, pan = 0) => {
  s.tone({ from, to, bend: 0.09, delay, attack: 0.002, decay, gain, pan, hall: 0.18 });
  s.hiss({ delay, length: 0.05, from: 900, type: 'lowpass', gain: gain * 0.5, pan });
};
/** Róg: piła przez filtr, który otwiera się razem z zadęciem. */
const horn = (s: Synth, note: number, delay: number, length: number, gain: number, pan = 0) => {
  for (const cents of [-6, 5]) s.tone({ wave: 'sawtooth', from: note, detune: cents, delay, attack: 0.07, hold: length, decay: 0.26, gain: gain * 0.5, pan, hall: 0.55, filter: { from: note * 1.5, to: note * 4.6, time: 0.16 } });
};

export const CUES: Record<Cue, Play> = {
  swing: (s, p, pan) => s.hiss({ length: 0.17, from: some(700, 900), to: some(2300, 2900), q: 1.1, gain: 0.2 * p, attack: 0.07, pan }),
  heave: (s, p, pan) => { s.hiss({ length: 0.3, from: 380, to: 1700, q: 0.9, gain: 0.3 * p, attack: 0.16, pan }); s.tone({ from: 150, to: 90, attack: 0.1, decay: 0.16, gain: 0.08 * p, pan }); },
  whirl: (s, p, pan) => { for (const delay of [0, 0.22]) s.hiss({ delay, length: 0.34, from: 500, to: 2600, q: 0.9, gain: 0.26 * p, attack: 0.14, pan: pan + (delay ? 0.3 : -0.3) }); },
  step: (s, p, pan) => s.hiss({ length: 0.07, from: some(420, 760), type: 'lowpass', gain: some(0.1, 0.17) * p, attack: 0.008, pan }),
  dash: (s, p, pan) => s.hiss({ length: 0.28, from: 2200, to: 420, q: 0.7, gain: 0.2 * p, attack: 0.03, pan }),
  hit: (s, p, pan) => { drum(s, some(190, 230), 62, 0.42 * p, 0.13, 0, pan); bell(s, some(820, 1100), 0.045 * p, 0.16, 0, pan, 0.2); s.hiss({ length: 0.05, from: 3600, q: 0.8, gain: 0.2 * p, pan }); },
  crush: (s, p, pan) => { drum(s, 170, 44, 0.62 * p, 0.26, 0, pan); bell(s, some(560, 660), 0.07 * p, 0.34, 0, pan, 0.35); s.hiss({ length: 0.11, from: 2400, q: 0.6, gain: 0.3 * p, pan }); },
  kill: (s, p, pan) => { drum(s, 130, 38, 0.45 * p, 0.34, 0, pan); s.hiss({ length: 0.6, from: 500, to: 5200, q: 1.2, gain: 0.16 * p, attack: 0.06, pan, hall: 0.4 }); for (const [i, n] of [659, 988, 1319].entries()) s.tone({ from: n, delay: 0.05 + i * 0.05, attack: 0.004, decay: 0.4, gain: 0.03 * p, pan, hall: 0.7 }); },
  hurt: (s, p) => { drum(s, 120, 40, 0.6 * p + 0.15, 0.24); s.tone({ wave: 'sawtooth', from: 160, to: 78, attack: 0.004, decay: 0.24, gain: 0.13, filter: { from: 900, to: 240, time: 0.2 } }); },
  dodge: (s) => { s.hiss({ length: 0.5, from: 300, to: 3400, q: 2, gain: 0.1, attack: 0.3, hall: 0.5 }); bell(s, 1318, 0.13, 0.6, 0.02); },
  fallen: (s) => { for (const [i, n] of [220, 174.6, 146.8, 110].entries()) horn(s, n, i * 0.42, i === 3 ? 0.9 : 0.24, 0.16); drum(s, 90, 30, 0.6, 1); drum(s, 90, 30, 0.5, 1.3, 1.26); },
  wave: (s, p) => { for (const [i, delay] of [0, 0.24, 0.48].entries()) drum(s, 105, 46, (0.4 + i * 0.12) * (0.7 + p * 0.3), 0.5, delay); horn(s, 146.8, 0.48, 0.7, 0.14 + p * 0.07); if (p > 0.9) horn(s, 155.6, 0.5, 0.8, 0.12); },
  cleared: (s) => { for (const [i, n] of [293.7, 440, 587.3, 698.5].entries()) bell(s, n, 0.17, 1.3, i * 0.09); },
  rise: (s, p, pan) => { s.hiss({ length: 0.55, from: 130, to: 520, type: 'lowpass', gain: 0.24 * p, attack: 0.3, pan }); s.tone({ from: 52, to: 84, attack: 0.25, decay: 0.3, gain: 0.16 * p, pan }); },
  warn: (s, p, pan) => s.tone({ wave: 'triangle', from: p > 0.4 ? 210 : 330, to: p > 0.4 ? 300 : 520, bend: 0.3, attack: 0.18, decay: 0.16, gain: 0.2 * p, pan }),
  swipe: (s, p, pan) => s.hiss({ length: 0.15, from: 1700, to: 620, q: 1, gain: 0.2 * p, attack: 0.03, pan }),
  charge: (s, p, pan) => { s.hiss({ length: 0.42, from: 900, to: 220, q: 0.7, gain: 0.3 * p, attack: 0.05, pan }); s.tone({ wave: 'sawtooth', from: 90, to: 60, attack: 0.03, decay: 0.35, gain: 0.09 * p, pan, filter: { from: 500, to: 200, time: 0.3 } }); },
  slam: (s, p, pan) => { drum(s, 95, 26, 0.85 * p, 0.7, 0, pan); s.hiss({ length: 0.75, from: 700, to: 110, type: 'lowpass', gain: 0.5 * p, pan, hall: 0.35 }); },
  orb: (s, p, pan) => s.tone({ from: 760, to: 260, bend: 0.32, attack: 0.02, decay: 0.34, gain: 0.26 * p, pan, hall: 0.5 }),
  shatter: (s, p, pan) => { for (let i = 0; i < 4; i++) s.tone({ from: some(1700, 4200), delay: i * 0.018, attack: 0.002, decay: 0.14, gain: 0.1 * p, pan, hall: 0.4 }); s.hiss({ length: 0.08, from: 5200, q: 0.7, gain: 0.13 * p, pan }); },
  thunder: (s, p, pan) => { s.hiss({ length: 0.12, from: 2600, q: 0.4, gain: 0.5 * p, pan }); s.rumble(0.85 * p, 2.6, pan); drum(s, 70, 24, 0.6 * p, 1, 0.02, pan); },

  page: (s) => { for (const [delay, from] of [[0, 2600], [0.07, 4200]] as const) s.hiss({ delay, length: 0.11, from, to: from * 1.3, q: 0.9, gain: 0.07, attack: 0.03 }); },
  click: (s) => s.tone({ wave: 'triangle', from: 620, to: 380, attack: 0.001, decay: 0.045, gain: 0.15 }),
  horn: (s) => { horn(s, 293.7, 0, 0.16, 0.32, -0.15); horn(s, 440, 0.26, 0.5, 0.36, 0.15); horn(s, 220, 0.26, 0.5, 0.17); },
  scroll: (s) => { bell(s, 587.3, 0.27, 1.5, 0, -0.2); bell(s, 880, 0.23, 1.7, 0.17, 0.2); },
  deed: (s, p) => { for (const [i, n] of [587.3, 740, 880, 1174.7].slice(0, 2 + Math.round(p * 2)).entries()) { s.tone({ wave: 'triangle', from: n, delay: i * 0.075, attack: 0.003, decay: 0.55, gain: 0.22, hall: 0.55, pan: i * 0.12 - 0.2 }); s.tone({ from: n * 2, delay: i * 0.075, attack: 0.003, decay: 0.3, gain: 0.08, hall: 0.55 }); } },
  level: (s) => { for (const [chord, delay, length] of [[[293.7, 370, 440], 0, 0.3], [[392, 493.9, 587.3], 0.42, 0.3], [[440, 554.4, 659.3], 0.84, 0.3], [[587.3, 740, 880, 1174.7], 1.26, 1.1]] as const) { for (const n of chord) horn(s, n, delay, length, 0.1); drum(s, 110, 50, 0.4, 0.4, delay); } bell(s, 1174.7, 0.07, 2.4, 1.3); },
  relic: (s) => { for (const [i, n] of [440, 554.4, 659.3, 880, 1108.7, 1318.5].entries()) bell(s, n, 0.13, 1.8, i * 0.11, i * 0.14 - 0.35, 0.8); },
  build: (s) => { for (const delay of [0, 0.24, 0.48]) { drum(s, 190, 70, 0.34, 0.14, delay); bell(s, some(880, 960), 0.06, 0.4, delay, 0, 0.3); } for (const [i, n] of [293.7, 440, 587.3, 740].entries()) horn(s, n, 0.78 + i * 0.03, 0.8, 0.1); },
  depart: (s) => { s.hiss({ length: 1.3, from: 180, to: 1500, q: 1.6, gain: 0.13, attack: 0.7, hall: 0.7 }); s.tone({ from: 110, to: 330, bend: 1.1, attack: 0.5, decay: 0.8, gain: 0.2, hall: 0.8 }); },
};

const WORK: Partial<Record<LocationId, Play>> = {
  forge: (s, p, pan) => { bell(s, some(1040, 1180), 0.075 * p, 0.5, 0, pan, 0.35); drum(s, 210, 120, 0.12 * p, 0.06, 0, pan); },
  arena: (s, p, pan) => { drum(s, some(150, 180), 80, 0.2 * p, 0.09, 0, pan); s.hiss({ length: 0.05, from: 1500, q: 0.8, gain: 0.1 * p, pan }); },
  library: (s, p, pan) => { for (const [i, n] of [880, 1174.7, 1568].entries()) s.tone({ from: n * some(0.995, 1.005), delay: i * 0.06, attack: 0.03, decay: 0.5, gain: 0.028 * p, pan, hall: 0.8 }); },
  portal: (s, p, pan) => s.tone({ from: 140, to: 290, bend: 0.6, attack: 0.3, decay: 0.7, gain: 0.07 * p, pan, hall: 0.8 }),
};
