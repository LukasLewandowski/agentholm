import * as THREE from 'three';
import type { Action, CreatureView } from '../../src/world/creatures/rig.ts';
import { angleDelta, keepClear, wayTo } from '../../src/world/layout.ts';
import type { ModelLibrary } from '../../src/world/models.ts';
import type { Particles } from '../../src/world/particles.ts';
import { HEARTH_LAYER } from '../../src/world/render/frame.ts';
import { type Hero, RELICS } from '../shared/rpg.ts';
import { Trail } from './trail.ts';

const SPEED = 7.2;
/** Jak szybko nabiera i wytraca prędkość, 1/s: ruch jest miękki, a klawisze nadal odpowiadają od razu. */
const GRIP = 15;
/** Krok w bok, krok w tył i obrót. Strzałki w bok obracają, więc da się grać samą klawiaturą. */
const MOVES: Record<string, [x: number, z: number, turn: number]> = {
  KeyW: [0, -1, 0], KeyS: [0, 1, 0], KeyA: [-1, 0, 0], KeyD: [1, 0, 0],
  ArrowUp: [0, -1, 0], ArrowDown: [0, 1, 0], ArrowLeft: [0, 0, -1], ArrowRight: [0, 0, 1],
};
/** Kolejne ciosy w serii: od której chwili ruchu, jak szybko, kiedy trafia i kiedy można bić dalej (w sekundach). */
const COMBO: { action: Action; phase: number; tempo: number; hit: number; end: number; lunge: number; force: number }[] = [
  { action: 'slash', phase: 0.36, tempo: 2.6, hit: 0.13, end: 0.27, lunge: 5, force: 1 },
  { action: 'backhand', phase: 0.36, tempo: 2.6, hit: 0.13, end: 0.27, lunge: 5, force: 1 },
  { action: 'hammer', phase: 0.24, tempo: 2, hit: 0.22, end: 0.42, lunge: 7, force: 1.9 },
];
const WHIRL_TIME = 0.6;
/** Po takiej przerwie seria zaczyna się od nowa. */
const COMBO_GAP = 0.55;
const DASH_TIME = 0.2;
const DASH_SPEED = 17;
/** Tak blisko wroga przestaje iść i uderza. */
const STRIKE_RANGE = 2.3;
/** Tyle bez postępu w drodze i rezygnuje: coś stoi na przeszkodzie. */
const STUCK_TIME = 0.5;
/** W widoku z oczu cios sam skręca tylko ku temu, co widać, w radianach od środka. */
const IN_SIGHT = 0.9;
/** O tyle ciało cofa się wtedy za oko. W biegu hełm wychyla się prawie tak daleko do przodu. */
const SHELTER = 0.55;
/** Tarcza trzymana na wysokości oczu zasłoniłaby pół ekranu, więc lewa ręka odchodzi wtedy do tyłu i na bok. */
const ASIDE = new THREE.Quaternion().setFromEuler(new THREE.Euler(1, 0, 0.6));
/** W biegu klinga stoi pionowo tuż przy celowniku. Poza ciosem prawa ręka trzyma ją dalej z boku. */
const APART = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.5, 0));
const PLAIN_CLOAK = '#7a2430';
const PLAIN_BLADE = '#ffd9a0';

/** Wróg wskazany myszą. */
interface Prey { at: THREE.Vector3; state: string }

export interface Blow {
  kind: 'cut' | 'heavy' | 'whirl';
  /** Mnożnik siły względem zwykłego ciosu. */
  force: number;
}

/** Bohater, którym chodzisz. Kierunki liczą się od strony kamery. */
export class Player {
  readonly root = new THREE.Group();
  readonly trail = new Trail();
  heading = Math.PI;
  /** Pada i nie wstaje, dopóki próba się nie skończy. */
  fallen = false;
  onBlow: (blow: Blow) => void = () => {};
  onSwing: (blow: Blow['kind']) => void = () => {};
  onStep: () => void = () => {};
  onDash: () => void = () => {};
  /** W kogo celuje cios, jeśli ktoś jest blisko. */
  aim: () => THREE.Vector3 | null = () => null;
  /** Rangi talentów, które zmieniają ruch. */
  stride = 0;
  whirl = 0;
  /** Kierunek patrzenia w bliskich widokach: ciało trzyma się go, a chodzi też bokiem i tyłem. Null: patrzy tam, dokąd idzie. */
  gaze: number | null = null;
  /** O ile strzałki już skręciły rycerza, a kamera jeszcze nie, w radianach, w prawo na plus. */
  veer = 0;
  /** Barwa płaszcza, także na portrecie. */
  cloak = '';
  /** Ile sekund do następnego wiru i uniku. */
  readonly wait = { whirl: 0, dash: 0 };

  private view!: CreatureView;
  private models: ModelLibrary;
  private held = new Set<string>();
  private swing: { kind: Blow['kind']; step: number; time: number; hit: number; end: number; struck: number; aimed: boolean } | null = null;
  private queued = false;
  private rested = 0;
  private step = 0;
  private dash = { left: 0, angle: 0 };
  private paced = 0;
  /** Prędkość, z jaką naprawdę biegnie, i jej kierunek. */
  private run = { speed: 0, angle: 0 };
  private aura: string | null = null;
  private back = 0;
  /** Jak bardzo prawa ręka jest teraz odsunięta: 1 poza ciosem, 0 w ciosie. */
  private apart = 1;
  private motes = 0;
  /** Dokąd prowadzi klik myszą. `at` wroga porusza się razem z nim. */
  private errand: { at: THREE.Vector3; foe: Prey | null; done: () => void; best: number; stuck: number } | null = null;

  constructor(models: ModelLibrary, start: THREE.Vector3) {
    this.models = models;
    this.root.position.copy(start);
    this.dress({});
    addEventListener('keyup', (e) => this.held.delete(e.code));
    // Puszczenia klawisza w innym oknie nie widać, więc po powrocie bohater szedłby sam.
    addEventListener('blur', () => this.held.clear());
  }

  get position(): THREE.Vector3 {
    return this.root.position;
  }

  get rechargeWhirl(): number {
    return 8 - this.whirl * 1.4;
  }

  get rechargeDash(): number {
    return 1.05 - this.stride * 0.2;
  }

  /** W uniku nic nie rani. */
  get untouchable(): boolean {
    return this.dash.left > -0.12 || this.swing?.kind === 'whirl';
  }

  /** Dokąd obracają strzałki: -1 w lewo, 1 w prawo. W uniku wskazują, dokąd skoczyć, więc widok wtedy stoi. */
  get turning(): number {
    return this.fallen || this.dash.left > 0 ? 0 : this.sum(2);
  }

  /** Zwraca true, gdy klawisz służy do chodzenia albo obracania się. */
  press(code: string): boolean {
    if (!MOVES[code]) return false;
    this.held.add(code);
    this.errand = null;
    return true;
  }

  halt(): void {
    this.held.clear();
    this.errand = null;
  }

  /** Idzie w to miejsce, a na końcu robi `done`. */
  goTo(at: THREE.Vector3, done: () => void = () => {}): void {
    this.errand = { at, foe: null, done, best: Infinity, stuck: 0 };
  }

  /** Dobiega do wroga i uderza. */
  hunt(foe: Prey): void {
    this.errand = { at: foe.at, foe, done: () => this.attack(), best: Infinity, stuck: 0 };
  }

  /** Cios. Wciśnięty za wcześnie czeka na swoją kolej, zamiast przepaść. */
  attack(): void {
    if (this.fallen) return;
    if (this.swing || this.dash.left > 0) this.queued = true;
    else this.start();
  }

  spin(): boolean {
    if (this.fallen || !this.whirl || this.wait.whirl > 0 || this.swing?.kind === 'whirl') return false;
    this.wait.whirl = this.rechargeWhirl;
    this.swing = { kind: 'whirl', step: 0, time: 0, hit: 0.1, end: WHIRL_TIME, struck: 0, aimed: false };
    this.view.rush(0, 1);
    this.onSwing('whirl');
    return true;
  }

  /** Cios wroga odgina ciało w przeciwną stronę. */
  flinch(from: THREE.Vector3, damage: number): void {
    const push = this.position.clone().sub(from).setY(0);
    if (push.lengthSq() > 1e-4) this.view.jolt?.(push.setLength(6 + damage * 0.35));
  }

  evade(camera: THREE.Camera): void {
    if (this.fallen || this.wait.dash > 0) return;
    const to = this.direction(camera, this.sum(0) + this.sum(2));
    // Bez kierunku odskakuje do tyłu, bo zwykle chodzi o to, co stoi z przodu.
    this.dash = { left: DASH_TIME * (1 + this.stride * 0.14), angle: to ?? this.heading + Math.PI };
    if (to !== null) this.heading = to;
    this.wait.dash = this.rechargeDash;
    if (this.swing?.kind !== 'whirl') this.swing = null;
    this.queued = false;
    this.onDash();
  }

  /** Kamera wchodzi do hełmu: 0 jest na zewnątrz, 1 w środku. Ciało staje za okiem, więc widać z niego ręce, miecz i tarczę. */
  inhabit(k: number): void {
    this.back = SHELTER * k;
    // Pod koniec drogi kamera przelatuje przez hełm, a gdy rycerz pada i wstaje, przez całe ciało.
    this.view.root.visible = k < 0.4 || (k === 1 && this.view.root.rotation.x > -0.05);
  }

  /** Relikty: płaszcz, klinga i aura. Zmieniają tylko wygląd. */
  dress(worn: Hero['worn']): void {
    const cloak = RELICS[worn.cloak ?? '']?.color ?? PLAIN_CLOAK;
    const blade = RELICS[worn.blade ?? ''];
    this.aura = RELICS[worn.aura ?? '']?.color ?? null;
    if (cloak !== this.cloak) {
      this.cloak = cloak;
      this.trail.blade.removeFromParent();
      this.view?.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      this.view?.root.removeFromParent();
      this.view = this.models.creature('knight', cloak);
      this.view.root.traverse((o) => o.layers.enable(HEARTH_LAYER));
      this.root.add(this.view.root);
      this.view.hand?.add(this.trail.blade);
    }
    this.trail.tint(blade?.color ?? PLAIN_BLADE, blade ? 1 : 0);
  }

  /** `dt` zwalnia razem z walką, więc odliczania też czekają. */
  update(dt: number, t: number, camera: THREE.Camera, glow: Particles): void {
    const { position } = this.root;
    this.wait.whirl = Math.max(0, this.wait.whirl - dt);
    this.wait.dash = Math.max(0, this.wait.dash - dt);
    this.dash.left = Math.max(-1, this.dash.left - dt);
    this.rested += dt;
    if (!this.swing && this.queued && this.dash.left <= 0) this.start();

    const to = this.fallen ? null : this.direction(camera) ?? this.follow(dt);
    // Obracany w miejscu patrzy tam, dokąd zaraz poprowadzi go strzałka w górę.
    const facing = to ?? (Math.abs(this.veer) > 0.02 && !this.fallen ? this.ahead(camera) : null);
    let speed = to === null ? 0 : SPEED;
    let along = to ?? this.heading;
    let spin = 0;
    let aimed = false;
    if (this.dash.left > 0) [speed, along] = [DASH_SPEED, this.dash.angle];
    else if (this.swing) {
      const { kind, time, hit, step } = this.swing;
      // W ciosie bohater prawie stoi, a tuż przed trafieniem robi krok w stronę celu.
      if (kind === 'whirl') [speed, spin] = [speed * 0.75, Math.min(time / WHIRL_TIME, 1) * Math.PI * 4];
      else {
        const target = time < hit + 0.03 ? this.aim() : null;
        const [dx, dz] = target ? [target.x - position.x, target.z - position.z] : [0, 0];
        const helm = this.back > 0;
        aimed = target !== null && (!helm || Math.abs(angleDelta(this.gaze ?? 0, Math.atan2(dx, dz))) < IN_SIGHT);
        // Z zewnątrz widać, jak rycerz obraca się do wroga i z powrotem, więc wraca dopiero po ciosie.
        this.swing.aimed ||= aimed && !helm;
        // Z oczu zamach w powietrze nie rzuca do przodu, bo razem z rycerzem skakałby cały widok.
        const lunging = time < hit + 0.03 && (aimed || !helm);
        speed = lunging ? COMBO[step]!.lunge : speed * 0.25;
        along = lunging ? this.heading : along;
        if (aimed) {
          this.heading += angleDelta(this.heading, Math.atan2(dx, dz)) * (1 - Math.exp(-26 * dt));
          if (Math.hypot(dx, dz) < 1.7) speed = 0;
        }
      }
    }
    const { run } = this;
    if (this.swing || this.dash.left > 0 || this.fallen) [run.speed, run.angle] = [Math.min(speed, SPEED), along];
    else {
      run.speed = THREE.MathUtils.damp(run.speed, speed, GRIP, dt);
      if (to === null) along = run.angle;
      else run.angle = along;
      speed = run.speed < 0.3 && to === null ? 0 : run.speed;
    }
    if (speed > 0) {
      position.set(position.x + Math.sin(along) * speed * dt, 0, position.z + Math.cos(along) * speed * dt);
      keepClear(position);
    }
    if (this.gaze !== null) {
      if (!aimed && !this.swing?.aimed) this.heading += angleDelta(this.heading, this.gaze) * (1 - Math.exp(-30 * dt));
    } else if (facing !== null && !this.swing && this.dash.left <= 0) this.heading += angleDelta(this.heading, facing) * (1 - Math.exp(-14 * dt));

    const walking = speed > 0 && !this.swing;
    this.paced = walking ? this.paced + speed * dt : 1;
    if (this.paced > 2.7) {
      this.paced = 0;
      this.onStep();
    }

    const { root } = this.view;
    root.rotation.set(THREE.MathUtils.damp(root.rotation.x, this.fallen ? -1.45 : 0, this.fallen ? 5 : 9, dt), this.heading + spin, 0);
    root.position.set(-Math.sin(this.heading) * this.back, THREE.MathUtils.damp(root.position.y, this.fallen ? 0.35 : 0, 6, dt), -Math.cos(this.heading) * this.back);
    const action: Action = this.fallen ? 'fall' : this.swing ? (this.swing.kind === 'whirl' ? 'whirl' : COMBO[this.swing.step]!.action) : this.dash.left > 0 ? 'dash' : walking ? 'walk' : 'idle';
    this.view.animate(action, t, dt);
    this.apart = THREE.MathUtils.damp(this.apart, this.swing ? 0 : 1, 16, dt);
    if (this.back > 0) {
      root.getObjectByName('armL')?.quaternion.premultiply(ASIDE);
      root.getObjectByName('armR')?.quaternion.premultiply(new THREE.Quaternion().slerp(APART, this.apart));
    }
    this.advance(dt);
    this.trail.update(dt, this.swing !== null && this.swing.time < this.swing.end - 0.05);
    if (this.aura) this.shine(dt, glow, this.aura);
  }

  private start(): void {
    this.step = this.rested < COMBO_GAP ? (this.step + 1) % COMBO.length : 0;
    this.queued = false;
    const { phase, tempo, hit, end } = COMBO[this.step]!;
    const kind = this.step === COMBO.length - 1 ? 'heavy' : 'cut';
    this.swing = { kind, step: this.step, time: 0, hit, end, struck: 0, aimed: false };
    this.view.rush(phase, tempo);
    this.onSwing(kind);
  }

  private advance(dt: number): void {
    const { swing } = this;
    if (!swing) return;
    swing.time += dt;
    // Wir trafia dwa razy, po razie na obrót.
    const due = swing.time < swing.hit ? 0 : swing.kind === 'whirl' && swing.time > swing.hit + WHIRL_TIME / 2 ? 2 : 1;
    if (due > swing.struck) {
      swing.struck = due;
      this.onBlow({ kind: swing.kind, force: swing.kind === 'whirl' ? 0.9 : COMBO[swing.step]!.force });
    }
    if (swing.time < swing.end) return;
    this.swing = null;
    this.rested = 0;
    this.view.rush(0, 1);
  }

  /** Kierunek do celu wskazanego myszą. */
  private follow(dt: number): number | null {
    const { errand, root: { position } } = this;
    if (!errand || errand.foe?.state === 'dying') {
      this.errand = null;
      return null;
    }
    const left = Math.hypot(errand.at.x - position.x, errand.at.z - position.z);
    errand.stuck = left < errand.best - 0.02 ? 0 : errand.stuck + dt;
    errand.best = Math.min(errand.best, left);
    const way = wayTo(position, errand.at);
    const arrived = left < (errand.foe ? STRIKE_RANGE : 0.35);
    // Dojście w obejściu przez bramę chwilowo oddala, więc wtedy nie liczy się jako utknięcie.
    if (arrived || (way === errand.at && errand.stuck > STUCK_TIME)) {
      this.errand = null;
      // Miejsce może być w środku mebla: wystarczy, że rycerz stanął tuż obok.
      if (arrived || left < 2.2) errand.done();
      return null;
    }
    return Math.atan2(way.x - position.x, way.z - position.z);
  }

  private sum(axis: 0 | 1 | 2): number {
    let total = 0;
    for (const code of this.held) total += MOVES[code]![axis];
    return total;
  }

  private direction(camera: THREE.Camera, x = this.sum(0)): number | null {
    const z = this.sum(1);
    return x || z ? this.ahead(camera) + Math.atan2(x, z) + Math.PI : null;
  }

  /** Kierunek „do przodu”: w głąb widoku, a w trakcie obracania tam, gdzie widok zaraz będzie patrzył. */
  private ahead(camera: THREE.Camera): number {
    const { position } = this.root;
    return this.gaze ?? Math.atan2(position.x - camera.position.x, position.z - camera.position.z) - this.veer;
  }

  private shine(dt: number, glow: Particles, color: string): void {
    this.motes += dt * 16;
    while (this.motes > 1) {
      this.motes--;
      const [a, r] = [Math.random() * 6.28, 0.5 + Math.random() * 0.7];
      glow.emit({
        position: new THREE.Vector3(Math.cos(a) * r, 0.2 + Math.random() * 2.4, Math.sin(a) * r).add(this.root.position), velocity: new THREE.Vector3(-Math.sin(a) * 0.5, 0.35, Math.cos(a) * 0.5),
        color, size: 0.04 + Math.random() * 0.06, life: 1 + Math.random() * 1.2, sway: 0.5, power: 2.2,
      });
    }
  }
}
