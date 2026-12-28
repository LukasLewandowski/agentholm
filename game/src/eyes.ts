import * as THREE from 'three';
import { angleDelta } from '../../src/world/layout.ts';
import type { Stage } from '../../src/world/stage.ts';
import type { Player } from './player.ts';
import { prefs } from './prefs.ts';
import { el } from './ui/dom.ts';

/** Pole widzenia w pionie, w stopniach: z góry i z oczu. */
const FOV = { above: 38, within: 60 };
/** Najbliższe, co widać z oczu. Rycerz staje przy ścianie bliżej niż kamera z góry. */
const NEAR = 0.1;
/** Tyle trwa przejście między widokami, w sekundach. */
const GLIDE = 0.45;
/** Wysokość szczeliny hełmu, gdy rycerz stoi i gdy leży. */
const HEIGHT = { standing: 2.65, fallen: 0.7 };
/** Obrót na piksel ruchu myszy, w radianach, przy czułości 1. */
const TURN = 0.0022;
/** Obrót strzałkami, w radianach na sekundę. Rozpędza się przez chwilę, więc krótkie stuknięcie tylko poprawia kierunek. */
const SPIN = { speed: Math.PI, grip: 12 };
/** Jak szybko widok dogania obracanego rycerza, 1/s: z góry miękko, a z oczu prawie od razu. */
const CHASE = { above: 7, within: 25 };
const LOWEST = -1.3;
/** Środek ciała wroga nad ziemią. */
const MIDDLE = 1.1;

export interface Gaze {
  /** Jak `heading` rycerza: 0 to +Z. */
  yaw: number;
  /** W górę na plus. */
  pitch: number;
}

/** Obraca spojrzenie. W górę tylko do chwili, gdy brzeg kadru staje pionowo, bo dalej widać własny hełm. */
export function turn({ yaw, pitch }: Gaze, right: number, up: number, fov: number): Gaze {
  const highest = Math.PI / 2 - THREE.MathUtils.degToRad(fov) / 2;
  return { yaw: yaw - right, pitch: THREE.MathUtils.clamp(pitch + up, LOWEST, highest) };
}

export function along({ yaw, pitch }: Gaze): THREE.Vector3 {
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
}

/** O ile opuścić wzrok, gdy przed rycerzem stoi wróg, `away` od niego. Tylko do połowy drogi ku wrogowi, żeby widzieć też innych. */
export function stoop(yaw: number, away: THREE.Vector3): number {
  if (Math.abs(angleDelta(yaw, Math.atan2(away.x, away.z))) > 1) return 0;
  return -Math.atan2(HEIGHT.standing - MIDDLE, Math.hypot(away.x, away.z)) / 2;
}

/** Widok z oczu rycerza. Mysz obraca wtedy głowę, a klik działa na to, co jest pod celownikiem. */
export class Eyes {
  readonly root = el('div', 'sight', el('i'), el('p', '', 'Kliknij, żeby rozglądać się myszą, albo obracaj się strzałkami. ', el('kbd', '', 'V'), ' wraca do widoku z góry.'));
  private stage: Stage;
  private player: Player;
  private canvas: HTMLCanvasElement;
  private on = false;
  /** Droga między widokami: 0 z góry, 1 w hełmie. */
  private way = 0;
  private gaze: Gaze = { yaw: Math.PI, pitch: 0 };
  private height = HEIGHT.standing;
  /** Skąd patrzyła kamera z góry. Tam wraca. */
  private orbit = { distance: 0, pitch: 0, near: 0 };
  private drag: { id: number; x: number; y: number } | null = null;
  private busy = false;
  /** Kursor jest potrzebny tylko na chwilę, a potem mysz znowu obraca widok. */
  private resume = false;
  /** Jak szybko strzałki właśnie obracają. */
  private spin = 0;
  /** Widok obracają strzałki, a nie mysz. Nie da się nimi spojrzeć w dół, więc przy wrogu wzrok opada sam. */
  private byKeys = true;

  constructor(stage: Stage, player: Player, onClick: (ray: THREE.Ray) => void) {
    this.stage = stage;
    this.player = player;
    this.canvas = stage.renderer.domElement;
    this.root.hidden = true;
    stage.setFov(FOV.above);

    const { canvas } = this;
    document.addEventListener('pointerlockchange', () => this.root.classList.toggle('aiming', this.aiming));
    document.addEventListener('mousemove', (e) => {
      if (this.aiming) this.look(e.movementX * TURN * prefs.look, -e.movementY * TURN * prefs.look);
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.on) return;
      if (!this.aiming) {
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
      } else if (e.button === 0) onClick(new THREE.Ray(stage.camera.position.clone(), along(this.gaze)));
    });
    // Bez przejętej myszy, także palcem, scena idzie za ręką, tak samo jak w widoku z góry.
    canvas.addEventListener('pointermove', (e) => {
      const { drag } = this;
      if (!drag || drag.id !== e.pointerId || this.aiming) return;
      const scale = THREE.MathUtils.degToRad(stage.camera.fov) / innerHeight;
      this.look((drag.x - e.clientX) * scale, (e.clientY - drag.y) * scale);
      [drag.x, drag.y] = [e.clientX, e.clientY];
    });
    for (const event of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(event, () => { this.drag = null; });
    canvas.addEventListener('contextmenu', (e) => { if (this.on) e.preventDefault(); });
  }

  get active(): boolean {
    return this.on;
  }

  /** Mysz obraca widok, a kursora nie ma. */
  get aiming(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  set(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.root.hidden = !on || this.busy;
    this.drag = null;
    if (!on) return this.release();
    const { camera, controls } = this.stage;
    if (this.way === 0) {
      const away = controls.target.clone().sub(camera.position);
      this.orbit = { distance: away.length(), pitch: Math.asin(away.y / away.length()), near: camera.near };
      this.gaze = { yaw: Math.atan2(away.x, away.z), pitch: 0 };
      controls.enabled = false;
    }
    if (this.busy) this.resume = true;
    else this.capture();
  }

  /** Przejmuje mysz. Przeglądarka zgadza się tylko po kliknięciu albo klawiszu; gdy odmówi, zostaje podpowiedź na ekranie. */
  capture(): void {
    this.canvas.requestPointerLock?.()?.catch(() => {});
  }

  release(): void {
    if (this.aiming) document.exitPointerLock();
  }

  /** Raz na klatkę, gdy rycerz już się ruszył. `busy`: ktoś czyta, pisze albo decyduje i potrzebuje kursora. */
  update(dt: number, busy: boolean): void {
    if (busy !== this.busy) {
      this.busy = busy;
      this.root.hidden = !this.on || busy;
      if (busy) {
        this.resume = this.aiming;
        this.release();
      } else if (this.resume && this.on) this.capture();
    }
    this.chase(dt);
    if (!this.on && this.way === 0) return;

    const { stage, player, orbit } = this;
    const { camera, controls } = stage;
    const { lerp } = THREE.MathUtils;
    this.way = THREE.MathUtils.clamp(this.way + (stage.lively ? dt / GLIDE : 1) * (this.on ? 1 : -1), 0, 1);
    const k = THREE.MathUtils.smoothstep(this.way, 0, 1);
    stage.closeUp = k;
    camera.near = k > 0 ? NEAR : orbit.near;
    stage.setFov(lerp(FOV.above, FOV.within, k));
    controls.enabled = k === 0;
    player.gaze = k > 0 ? this.gaze.yaw : null;
    player.inhabit(k);

    if (this.byKeys) {
      const foe = player.fallen ? null : player.aim();
      this.gaze.pitch = THREE.MathUtils.damp(this.gaze.pitch, foe ? stoop(this.gaze.yaw, foe.clone().sub(player.position)) : 0, 5, dt);
    }
    this.height = THREE.MathUtils.damp(this.height, player.fallen ? HEIGHT.fallen : HEIGHT.standing, 6, dt);
    const gaze = { yaw: this.gaze.yaw, pitch: lerp(orbit.pitch, this.gaze.pitch, k) };
    camera.position.copy(player.position).setY(this.height).lerp(controls.target, 1 - k).addScaledVector(along(gaze), -orbit.distance * (1 - k));
    camera.quaternion.setFromEuler(new THREE.Euler(gaze.pitch, gaze.yaw + Math.PI, 0, 'YXZ'));
    // Podpisy rzutują się jeszcze przed rysowaniem i przy szybkim obrocie zostawałyby o klatkę w tyle.
    camera.updateMatrixWorld();
  }

  /** Strzałki obracają rycerza, a widok go dogania. */
  private chase(dt: number): void {
    const { player, stage: { camera, controls } } = this;
    if (player.turning) this.byKeys = true;
    this.spin = player.turning ? THREE.MathUtils.damp(this.spin, player.turning * SPIN.speed, SPIN.grip, dt) : 0;
    player.veer += this.spin * dt;
    const right = player.veer * (1 - Math.exp(-(this.on ? CHASE.within : CHASE.above) * dt));
    player.veer -= right;
    if (this.on || this.way > 0) {
      this.gaze = turn(this.gaze, right, 0, camera.fov);
      return;
    }
    camera.position.sub(controls.target).applyAxisAngle(camera.up, -right).add(controls.target);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
  }

  /** Mysz albo palec obraca głowę. */
  private look(right: number, up: number): void {
    if (right || up) this.byKeys = false;
    this.gaze = turn(this.gaze, right, up, this.stage.camera.fov);
  }
}
