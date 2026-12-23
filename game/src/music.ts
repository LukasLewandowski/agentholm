import type { Synth } from './synth.ts';

const BPM = 92;
const SIXTEENTH = 60 / BPM / 4;
const BAR = 16;
/** Akord trwa dwa takty. */
const CHORD_BARS = 2;
const AHEAD = 0.45;

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Nuty MIDI: bas i trzy głosy nad nim. D-moll z odrobiną doryckiego. */
const VERSES = [
  [[38, 57, 62, 65], [34, 58, 62, 65], [41, 57, 60, 65], [36, 55, 60, 64]],
  [[43, 58, 62, 67], [38, 57, 62, 65], [34, 58, 62, 65], [45, 57, 61, 64]],
  [[38, 57, 62, 69], [36, 55, 60, 67], [43, 59, 62, 67], [38, 57, 62, 65]],
] as const;

/** Frazy fletu: [szesnastka od początku frazy, nuta, długość w szesnastkach]. Przerwy należą do melodii. */
const PHRASES: [number, number, number][][] = [
  [[0, 74, 10], [10, 77, 6], [16, 76, 6], [22, 74, 10], [36, 72, 6], [42, 74, 20]],
  [[4, 69, 6], [10, 72, 6], [16, 74, 14], [32, 77, 8], [40, 76, 8], [48, 72, 14]],
  [[0, 81, 12], [12, 79, 4], [16, 77, 12], [32, 76, 6], [38, 77, 4], [42, 74, 20]],
  [[8, 74, 8], [16, 72, 8], [24, 69, 16], [44, 70, 4], [48, 72, 4], [52, 74, 12]],
];
/** Siła uderzeń bębna na szesnastkach taktu bojowego. */
const TAIKO = [1, 0, 0, 0.35, 0, 0, 0.7, 0, 0.9, 0, 0.3, 0, 0.7, 0, 0.45, 0.6];
const HARP = [0, 2, 1, 3, 2, 1, 3, 2];

/**
 * Muzyka, która słucha gry. Spokojna gra bez przerwy, a w walce dochodzą bębny i smyczki.
 * Obie mają to samo tempo i te same akordy, więc przejście trafia w takt o każdej porze.
 */
export class Music {
  private synth: Synth;
  private step = 0;
  private next = 0;
  private fight = 0;
  private work = 0;
  private verse: (typeof VERSES)[number] = VERSES[0];
  private phrase: (typeof PHRASES)[number] | null = null;

  constructor(synth: Synth) {
    this.synth = synth;
  }

  mood(fight: number, work: number): void {
    this.fight = fight;
    this.work = work;
  }

  /** Zapisuje na zegarze karty wszystko, co zabrzmi przez najbliższe pół sekundy. */
  schedule(until = this.synth.now + AHEAD): void {
    if (this.next < this.synth.now) this.next = this.synth.now + 0.06;
    for (; this.next < until; this.next += SIXTEENTH) this.play(this.step++, this.next);
  }

  private play(step: number, at: number): void {
    const bar = Math.floor(step / BAR);
    const inBar = step % BAR;
    const chordStep = step % (BAR * CHORD_BARS);
    const verseStep = step % (BAR * CHORD_BARS * 4);
    if (verseStep === 0) {
      this.verse = VERSES[Math.floor(Math.random() * VERSES.length)]!;
      // Co druga zwrotka bez melodii, żeby nie męczyła przez kilka godzin pracy.
      this.phrase = Math.random() < 0.55 ? PHRASES[Math.floor(Math.random() * PHRASES.length)]! : null;
    }
    const chord = this.verse[Math.floor(verseStep / (BAR * CHORD_BARS))]!;
    if (chordStep === 0) this.lay(chord, at);
    this.pluck(chord, step, at);
    const note = this.phrase?.find(([start]) => start === verseStep - BAR * CHORD_BARS);
    if (note && this.fight < 0.5) this.flute(note[1], note[2] * SIXTEENTH, at);
    if (this.fight > 0.05) this.battle(chord, inBar, bar, at);
  }

  /** Smyczkowa poduszka i bas. */
  private lay(chord: readonly number[], at: number): void {
    const length = BAR * CHORD_BARS * SIXTEENTH;
    const bright = 520 + this.work * 90 + this.fight * 700;
    for (const [i, note] of chord.slice(1).entries()) {
      for (const cents of [-7, 6]) this.synth.tone({ bus: 'music', wave: 'sawtooth', from: hz(note), detune: cents, at, attack: 1.4, hold: length - 1.7, decay: 3, gain: 0.034, pan: (i - 1) * 0.5, hall: 0.35, filter: { from: bright * 0.6, to: bright, time: 2 } });
    }
    this.synth.tone({ bus: 'music', wave: 'triangle', from: hz(chord[0]!), at, attack: 0.3, hold: length - 0.5, decay: 1.2, gain: 0.066 });
  }

  /** Harfa: ósemki z dziurami. Im więcej bohaterów pracuje, tym gęściej. */
  private pluck(chord: readonly number[], step: number, at: number): void {
    if (step % 2 || Math.random() > 0.34 + this.work * 0.11 - this.fight * 0.2) return;
    const index = HARP[(step / 2) % HARP.length]!;
    const note = (index === 3 ? chord[1]! + 12 : chord[index + 1]!) + (Math.random() < 0.3 ? 12 : 0);
    const loud = (step % 8 ? 0.085 : 0.115) * (0.75 + Math.random() * 0.5);
    const late = at + Math.random() * 0.012;
    const pan = Math.sin(step * 0.7) * 0.45;
    this.synth.tone({ bus: 'music', wave: 'triangle', from: hz(note), at: late, attack: 0.004, decay: 1.5, gain: loud, pan, hall: 0.5 });
    this.synth.tone({ bus: 'music', from: hz(note) * 2.003, at: late, attack: 0.002, decay: 0.5, gain: loud * 0.4, pan, hall: 0.5 });
  }

  private flute(note: number, length: number, at: number): void {
    const voice = { bus: 'music', at, attack: 0.11, hold: Math.max(0, length - 0.3), decay: 0.34, pan: 0.18, hall: 0.75 } as const;
    this.synth.tone({ ...voice, from: hz(note), gain: 0.075, vibrato: 9 });
    this.synth.tone({ ...voice, from: hz(note) * 2, gain: 0.014, vibrato: 9 });
    this.synth.hiss({ bus: 'music', at, length: length * 0.8, from: hz(note) * 2, q: 3, gain: 0.012, attack: 0.06, hall: 0.5 });
  }

  private battle(chord: readonly number[], inBar: number, bar: number, at: number): void {
    const { synth, fight } = this;
    const beat = TAIKO[inBar]!;
    // W co czwartym takcie przejście, żeby pętla nie była oczywista.
    const hit = bar % 4 === 3 && inBar >= 12 ? 0.75 : beat;
    if (hit) {
      synth.tone({ bus: 'music', from: 118, to: 44, bend: 0.1, at, attack: 0.002, decay: 0.34, gain: 0.34 * hit * fight, pan: inBar % 4 ? 0.2 : -0.1, hall: 0.25 });
      synth.hiss({ bus: 'music', at, length: 0.05, from: 1100, type: 'lowpass', gain: 0.16 * hit * fight });
    }
    if (inBar % 2 === 0) {
      const note = chord[0]! + [12, 12, 19, 12, 24, 12, 19, 22][inBar / 2]!;
      for (const cents of [-5, 5]) synth.tone({ bus: 'music', wave: 'sawtooth', from: hz(note), detune: cents, at, attack: 0.012, decay: 0.19, gain: 0.052 * fight * (inBar % 8 ? 0.8 : 1.1), pan: -0.25, hall: 0.2, filter: { from: 1900, to: 600, time: 0.16 } });
    }
    if (inBar === 0 && bar % CHORD_BARS === 0) {
      for (const [i, note] of chord.slice(1).entries()) synth.tone({ bus: 'music', wave: 'sawtooth', from: hz(note), at, attack: 0.05, hold: 0.35, decay: 0.7, gain: 0.05 * fight, pan: (i - 1) * 0.35, hall: 0.5, filter: { from: 500, to: 1700, time: 0.14 } });
    }
    if (inBar % 4 === 2) synth.hiss({ bus: 'music', at, length: 0.05, from: 7200, q: 0.8, gain: 0.03 * fight, pan: 0.35 });
  }
}
