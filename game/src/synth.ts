import type { Surroundings } from './audio.ts';

export type Bus = 'music' | 'effects' | 'ambience';

interface Voice {
  bus?: Bus;
  /** Sekundy od teraz. `at` to dokładna chwila na zegarze karty, używana przez muzykę. */
  delay?: number;
  at?: number;
  gain: number;
  attack?: number;
  pan?: number;
  /** Ile dźwięku idzie do pogłosu, 0..1. */
  hall?: number;
}
export interface Tone extends Voice {
  wave?: OscillatorType;
  from: number;
  to?: number;
  /** Czas dojścia do `to`; domyślnie cały dźwięk. */
  bend?: number;
  detune?: number;
  hold?: number;
  decay: number;
  filter?: { from: number; to: number; time: number };
  /** Głębokość wibrata w centach. */
  vibrato?: number;
}
export interface Hiss extends Voice {
  type?: BiquadFilterType;
  length: number;
  from: number;
  to?: number;
  q?: number;
}

const NOISE_SECONDS = 4;
/** Wyrównanie szyn, żeby domyślne suwaki dawały cichą muzykę, wyraźne wieści i ledwie słyszalny las. Zmierzone w LUFS. */
const TRIM: Record<Bus, number> = { music: 5, effects: 1.3, ambience: 0.8 };

/** Szyny, pogłos i dwa klocki, z których składa się wszystko: ton i szum. */
export class Synth {
  readonly context: BaseAudioContext;
  private master: GainNode;
  private ducker: GainNode;
  private buses: Record<Bus, GainNode>;
  private hall: ConvolverNode;
  private noise: AudioBuffer;
  private wind: { gain: GainNode; filter: BiquadFilterNode };
  private rain: GainNode;
  private embers: GainNode;

  constructor(context: BaseAudioContext) {
    this.context = context;
    const gain = (value: number, to: AudioNode) => {
      const node = context.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };
    // Ogranicznik na końcu: kilkanaście ciosów naraz nie może trzeszczeć.
    const limiter = context.createDynamicsCompressor();
    Object.entries({ threshold: -9, knee: 8, ratio: 14, attack: 0.002, release: 0.18 }).forEach(([key, value]) => { (limiter[key as 'threshold'] as AudioParam).value = value; });
    limiter.connect(context.destination);
    this.master = gain(0, limiter);
    this.ducker = gain(1, this.master);
    this.buses = { music: gain(1, this.ducker), ambience: gain(1, this.ducker), effects: gain(1, this.master) };
    this.noise = this.makeNoise();
    this.hall = context.createConvolver();
    this.hall.buffer = this.makeHall(2.4);
    this.hall.connect(gain(0.55, this.master));

    const loop = (type: BiquadFilterType, frequency: number, q: number) => {
      const source = context.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = context.createBiquadFilter();
      Object.assign(filter, { type });
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const level = gain(0, this.buses.ambience);
      source.connect(filter).connect(level);
      source.start(0, Math.random() * NOISE_SECONDS);
      return { gain: level, filter };
    };
    this.wind = loop('bandpass', 420, 0.7);
    this.rain = loop('highpass', 1300, 0.3).gain;
    this.embers = loop('lowpass', 170, 0.5).gain;
  }

  get now(): number {
    return this.context.currentTime;
  }

  /** Suwaki 0..1. Kwadrat, bo ucho słyszy głośność logarytmicznie. */
  balance({ master, ...levels }: Record<Bus | 'master', number>): void {
    this.glide(this.master.gain, master ** 2, 0.08);
    for (const bus of ['music', 'effects', 'ambience'] as const) this.glide(this.buses[bus].gain, levels[bus] ** 2 * TRIM[bus], 0.25);
  }

  /** Przycisza muzykę i otoczenie na czas ważnego dźwięku. */
  duck(seconds: number): void {
    const { gain } = this.ducker;
    gain.cancelScheduledValues(this.now);
    gain.setTargetAtTime(0.38, this.now, 0.05);
    gain.setTargetAtTime(1, this.now + seconds, 0.45);
  }

  /** Wiatr, deszcz i żar. */
  breathe({ wind, rain, fire }: Surroundings): void {
    const t = this.now;
    // Dwa powolne falowania o różnych okresach nie powtarzają się przez kilka minut.
    const gust = 0.65 + 0.25 * Math.sin(t * 0.31) + 0.2 * Math.sin(t * 0.113 + 2);
    this.glide(this.wind.gain.gain, (0.05 + wind * 0.3) * gust, 0.4);
    this.glide(this.wind.filter.frequency, 280 + 260 * gust + wind * 420, 0.5);
    this.glide(this.rain.gain, rain * 0.3, 0.8);
    this.glide(this.embers.gain, fire * 0.06 * (0.85 + 0.15 * Math.sin(t * 5.3)), 0.2);
  }

  tone(o: Tone): void {
    const { context } = this;
    const at = (o.at ?? this.now) + (o.delay ?? 0);
    const attack = o.attack ?? 0.01;
    const sustain = at + attack + (o.hold ?? 0);
    const end = sustain + o.decay;
    const source = context.createOscillator();
    source.type = o.wave ?? 'sine';
    source.detune.value = o.detune ?? 0;
    source.frequency.setValueAtTime(o.from, at);
    if (o.to) source.frequency.exponentialRampToValueAtTime(o.to, at + (o.bend ?? attack + o.decay));
    let sound: AudioNode = source;
    if (o.filter) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 0.8;
      filter.frequency.setValueAtTime(o.filter.from, at);
      filter.frequency.exponentialRampToValueAtTime(o.filter.to, at + o.filter.time);
      sound = source.connect(filter);
    }
    if (o.vibrato) {
      const [shake, depth] = [context.createOscillator(), context.createGain()];
      shake.frequency.value = 5.1;
      depth.gain.setValueAtTime(0, at);
      depth.gain.linearRampToValueAtTime(o.vibrato, at + attack + 0.5);
      shake.connect(depth).connect(source.detune);
      shake.start(at);
      shake.stop(end + 0.05);
    }
    this.send(sound, o, at, attack, sustain, end);
    source.start(at);
    source.stop(end + 0.05);
  }

  hiss(o: Hiss): void {
    const { context } = this;
    const at = (o.at ?? this.now) + (o.delay ?? 0);
    const attack = o.attack ?? 0.002;
    const end = at + Math.max(o.length, attack + 0.01);
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = o.type ?? 'bandpass';
    filter.Q.value = o.q ?? 0.7;
    filter.frequency.setValueAtTime(o.from, at);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, end);
    // Wąski filtr zostawia z szumu mało energii, a dolny prawie całą.
    this.send(source.connect(filter), { ...o, gain: o.gain * (filter.type === 'lowpass' ? 1.3 : 4) }, at, attack, at + attack, end);
    source.start(at, Math.random() * (NOISE_SECONDS - 0.1));
    source.stop(end + 0.05);
  }

  /** Grzmot przetacza się: głuchy szum, którego siła faluje. */
  rumble(gain: number, length: number, pan = 0): void {
    for (let i = 0; i < 5; i++) this.hiss({ delay: i * length * 0.13 + Math.random() * 0.1, length: length * (0.45 + Math.random() * 0.3), from: 260 - i * 30, to: 60, type: 'lowpass', q: 0.4, gain: gain * (1 - i * 0.15), attack: 0.05 + i * 0.03, pan, hall: 0.4 });
  }

  private send(sound: AudioNode, { bus = 'effects', gain, pan = 0, hall = 0 }: Voice, at: number, attack: number, sustain: number, end: number): void {
    const { context } = this;
    const level = context.createGain();
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(Math.max(gain, 0.0002), at + attack);
    if (sustain > at + attack) level.gain.setValueAtTime(Math.max(gain, 0.0002), sustain);
    level.gain.exponentialRampToValueAtTime(0.0001, end);
    const side = context.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, pan));
    sound.connect(level).connect(side).connect(this.buses[bus]);
    if (!hall) return;
    const echo = context.createGain();
    echo.gain.value = hall * this.buses[bus].gain.value;
    side.connect(echo).connect(this.hall);
  }

  private glide(param: AudioParam, value: number, time: number): void {
    param.setTargetAtTime(value, this.now, time);
  }

  /** Szum różowawy: łagodniejszy dla ucha niż biały. */
  private makeNoise(): AudioBuffer {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(1, sampleRate * NOISE_SECONDS, sampleRate);
    const data = buffer.getChannelData(0);
    let [a, b, c] = [0, 0, 0];
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      a = 0.997 * a + white * 0.0991;
      b = 0.963 * b + white * 0.2965;
      c = 0.57 * c + white * 1.0527;
      data[i] = (a + b + c + white * 0.1848) * 0.16;
    }
    // Końce schodzą się bez trzasku.
    const seam = Math.round(sampleRate * 0.05);
    for (let i = 0; i < seam; i++) data[data.length - seam + i] = data[data.length - seam + i]! * (1 - i / seam) + data[i]! * (i / seam);
    return buffer;
  }

  /** Pogłos leśnej polany: wczesne odbicia od ścian domów i miękki ogon. */
  private makeHall(seconds: number): AudioBuffer {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(2, sampleRate * seconds, sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let soft = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length;
        // Wysokie tony giną pierwsze, więc filtr zamyka się z czasem.
        soft += (Math.random() * 2 - 1 - soft) * (0.75 - 0.62 * t);
        data[i] = soft * (1 - t) ** 3.2 * 0.5;
      }
      for (const [ms, level] of [[11, 0.5], [23, 0.36], [37, 0.28], [53, 0.2]] as const) data[Math.round(((ms + channel * 4) / 1000) * sampleRate)]! += level * 0.6;
    }
    return buffer;
  }
}
