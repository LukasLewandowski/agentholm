import * as THREE from 'three';
import { tr } from '../../shared/lang.ts';
import { angleDelta, roomFor } from '../../src/world/layout.ts';
import { frame } from '../../src/world/render/frame.ts';
import type { Stage } from '../../src/world/stage.ts';
import type { Player } from './player.ts';
import { type ViewName, prefs } from './prefs.ts';
import { el } from './ui/dom.ts';

/** Pole widzenia w pionie, w stopniach. */
const FOV: Record<ViewName, number> = { above: 38, behind: 52, within: 60 };
/** Najbliższe, co widać w bliskich widokach. Kamera staje wtedy przy ścianie dużo bliżej niż z góry. */
const NEAR = 0.1;
/** Tyle trwa przejście między widokami, w sekundach. */
const GLIDE = 0.45;
/** Wysokość szczeliny hełmu, gdy rycerz stoi i gdy leży. */
const EYES = { standing: 2.65, fallen: 0.7 };
/** Kamera za plecami: na jakiej wysokości rycerza patrzy, z jakiej odległości i pod jakim kątem. W walce odsuwa się i unosi, żeby było widać, kto podchodzi. */
const BACK = { standing: 2.4, fallen: 0.9, calm: { far: 5.4, tilt: -0.22 }, fight: { far: 6.8, tilt: -0.34 } };
/** Bliżej rycerza kamera nie podchodzi, bo nie byłoby widać ani jego, ani wroga tuż przed nim. Pod samą ścianą wchodzi więc w mur. */
const SNUG = 1.7;
/** Tak blisko kamery znikają budowle: mur, w który weszła, i okap nad głową. */
const EAVES = 1.8;
/** O tyle unosi się, im mniej ma miejsca, żeby patrzeć ponad hełmem. */
const LIFT = 1.2;
/** Jak wysoko i jak nisko da się spojrzeć zza pleców, w radianach. Patrząc w górę, kamera schodzi do ziemi. */
const TILTS = [-0.9, 0.5] as const;
/** Jak nisko da się spojrzeć z oczu. */
const LOWEST = -1.3;
/** Obrót na piksel ruchu myszy, w radianach, przy czułości 1. */
const TURN = 0.0022;
/** Obrót strzałkami, w radianach na sekundę. Rozpędza się przez chwilę, więc krótkie stuknięcie tylko poprawia kierunek. */
const SPIN = { speed: Math.PI, grip: 12 };
/** Jak szybko widok dogania obracanego rycerza, 1/s: z zewnątrz miękko, a z oczu prawie od razu. */
const CHASE: Record<ViewName, number> = { above: 7, behind: 8, within: 25 };
/** Środek ciała nad ziemią. */
const MIDDLE = 1.1;

export interface Gaze {
  /** Jak `heading` rycerza: 0 to +Z. */
  yaw: number;
  /** W górę na plus. */
  pitch: number;
}

export function turn({ yaw, pitch }: Gaze, right: number, up: number, [lowest, highest]: readonly [number, number]): Gaze {
  return { yaw: yaw - right, pitch: THREE.MathUtils.clamp(pitch + up, lowest, highest) };
}

/** Z oczu wzrok idzie w górę tylko do chwili, gdy brzeg kadru staje pionowo, bo dalej widać własny hełm. */
export const helmet = (fov: number): readonly [number, number] => [LOWEST, Math.PI / 2 - THREE.MathUtils.degToRad(fov) / 2];

export function along({ yaw, pitch }: Gaze): THREE.Vector3 {
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
}

/** O ile opuścić wzrok, gdy przed rycerzem stoi wróg, `away` od niego. Tylko do połowy drogi ku wrogowi, żeby widzieć też innych. */
export function stoop(yaw: number, away: THREE.Vector3): number {
  if (Math.abs(angleDelta(yaw, Math.atan2(away.x, away.z))) > 1) return 0;
  return -Math.atan2(EYES.standing - MIDDLE, Math.hypot(away.x, away.z)) / 2;
}

/** Bliskie widoki: zza pleców rycerza i z jego oczu. Mysz i strzałki obracają wtedy rycerza razem z kamerą, a klik działa na to, co jest przed nim. */
export class View {
  readonly root = el('div', 'sight', el('i'), el('p', '', tr('Kliknij, żeby rozglądać się myszą, albo obracaj się strzałkami. ', 'Click to look around with the mouse, or turn with the arrow keys. '), el('kbd', '', 'V'), tr(' zmienia widok.', ' changes the view.')));
  private stage: Stage;
  private player: Player;
  private canvas: HTMLCanvasElement;
  private name: ViewName = 'above';
  /** Droga z góry do rycerza: 0 nad obozem, 1 przy nim. */
  private way = 0;
  /** Droga zza pleców do hełmu. */
  private inside = 0;
  private gaze: Gaze = { yaw: Math.PI, pitch: 0 };
  /** 1 stoi, 0 leży. */
  private upright = 1;
  /** Miejsce, za którym trzyma się kamera zza pleców. Dogania rycerza, więc widać, jak rusza i skacze. */
  private pivot = new THREE.Vector3();
  /** Ile odległości za plecami jest wolne: 1 to cała. */
  private room = 1;
  /** Kółko myszy przybliża i oddala. */
  private reach = 1;
  /** Jak bardzo kamera jest już ustawiona do walki. */
  private alert = 0;
  /** Skąd patrzyła kamera z góry. Tam wraca. */
  private orbit = { distance: 0, pitch: 0, near: 0 };
  private drag: { id: number; x: number; y: number } | null = null;
  private busy = false;
  /** Kursor jest potrzebny tylko na chwilę, a potem mysz znowu obraca widok. */
  private resume = false;
  /** Jak szybko strzałki właśnie obracają. */
  private spin = 0;
  /** Widok obracają strzałki, a nie mysz. Nie da się nimi spojrzeć w dół, więc wzrok sam opada na wroga i sam wraca. */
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
      if (!this.near) return;
      if (!this.aiming) {
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
      } else if (e.button === 0) onClick(this.ahead());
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
    canvas.addEventListener('contextmenu', (e) => { if (this.near) e.preventDefault(); });
    canvas.addEventListener('wheel', (e) => {
      if (this.name === 'behind') this.reach = THREE.MathUtils.clamp(this.reach * Math.exp(e.deltaY * 0.001), 0.6, 1.6);
    }, { passive: true });
  }

  /** Kamera trzyma się rycerza, a nie krąży nad obozem. */
  get near(): boolean {
    return this.name !== 'above';
  }

  /** Mysz obraca widok, a kursora nie ma. */
  get aiming(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  set(name: ViewName): void {
    if (name === this.name) return;
    this.name = name;
    this.root.hidden = !this.near || this.busy;
    this.root.classList.toggle('behind', name === 'behind');
    this.drag = null;
    if (!this.near) return this.release();
    const { camera, controls } = this.stage;
    if (this.way === 0) {
      const away = controls.target.clone().sub(camera.position);
      this.orbit = { distance: away.length(), pitch: Math.asin(away.y / away.length()), near: camera.near };
      this.gaze = { yaw: Math.atan2(away.x, away.z), pitch: 0 };
      this.inside = name === 'within' ? 1 : 0;
      this.pivot.copy(this.player.position);
      controls.enabled = false;
    }
    if (this.busy) this.resume = true;
    else if (!this.aiming) this.capture();
  }

  /** Przejmuje mysz. Przeglądarka zgadza się tylko po kliknięciu albo klawiszu; gdy odmówi, zostaje podpowiedź na ekranie. */
  capture(): void {
    this.canvas.requestPointerLock?.()?.catch(() => {});
  }

  release(): void {
    if (this.aiming) document.exitPointerLock();
  }

  /** Raz na klatkę, gdy rycerz już się ruszył. `busy`: ktoś czyta, pisze albo decyduje i potrzebuje kursora. */
  update(dt: number, busy: boolean, fighting: boolean): void {
    if (busy !== this.busy) {
      this.busy = busy;
      this.root.hidden = !this.near || busy;
      if (busy) {
        this.resume = this.aiming;
        this.release();
      } else if (this.resume && this.near) this.capture();
    }
    this.chase(dt);
    if (!this.near && this.way === 0) return;

    const { stage, player, orbit } = this;
    const { camera, controls } = stage;
    const { lerp, damp, clamp, smoothstep } = THREE.MathUtils;
    const step = stage.lively ? dt / GLIDE : 1;
    this.way = clamp(this.way + (this.near ? step : -step), 0, 1);
    if (this.near) this.inside = clamp(this.inside + (this.name === 'within' ? step : -step), 0, 1);
    const [k, helm] = [smoothstep(this.way, 0, 1), smoothstep(this.inside, 0, 1)];
    stage.closeUp = k * lerp(0.5, 1, helm);
    camera.near = k > 0 ? NEAR : orbit.near;
    stage.setFov(lerp(FOV.above, lerp(FOV.behind, FOV.within, helm), k));
    controls.enabled = k === 0;
    // Obracany strzałkami rycerz wyprzedza kamerę.
    player.gaze = k > 0 ? this.gaze.yaw - player.veer : null;
    player.inhabit(k * helm);

    this.upright = damp(this.upright, player.fallen ? 0 : 1, 6, dt);
    if (this.byKeys) {
      const foe = this.name === 'within' && !player.fallen ? player.aim() : null;
      this.gaze.pitch = damp(this.gaze.pitch, foe ? stoop(this.gaze.yaw, foe.clone().sub(player.position)) : 0, 5, dt);
    }
    const back = this.follow(dt, fighting);
    const eyes = player.position.clone().setY(lerp(EYES.fallen, EYES.standing, this.upright));
    frame.veil.value.set(back.far * 0.7, EAVES).multiplyScalar((1 - helm) * k);
    const gaze = { yaw: this.gaze.yaw, pitch: lerp(orbit.pitch, lerp(back.tilt, this.gaze.pitch, helm), k) };
    camera.position.copy(back.focus).lerp(eyes, helm).lerp(controls.target, 1 - k).addScaledVector(along(gaze), -lerp(orbit.distance, back.far * (1 - helm), k));
    camera.quaternion.setFromEuler(new THREE.Euler(gaze.pitch, gaze.yaw + Math.PI, 0, 'YXZ'));
    // Podpisy rzutują się jeszcze przed rysowaniem i przy szybkim obrocie zostawałyby o klatkę w tyle.
    camera.updateMatrixWorld();
  }

  /** Kamera za plecami: na co patrzy, z jakiej odległości i pod jakim kątem. Przed ścianą zbliża się szybko, a oddala powoli. */
  private follow(dt: number, fighting: boolean): { focus: THREE.Vector3; far: number; tilt: number } {
    const { player, pivot } = this;
    const { lerp, damp, clamp } = THREE.MathUtils;
    this.alert = damp(this.alert, fighting ? 1 : 0, 2.5, dt);
    pivot.lerp(player.position, 1 - Math.exp(-10 * dt));
    const height = lerp(BACK.fallen, BACK.standing, this.upright);
    const far = lerp(BACK.calm.far, BACK.fight.far, this.alert) * this.reach;
    const tilt = clamp(this.gaze.pitch, ...TILTS) + lerp(BACK.calm.tilt, BACK.fight.tilt, this.alert);
    const flat = Math.cos(tilt);
    const free = Math.min(Math.max(roomFor(pivot, this.gaze.yaw + Math.PI, far * flat) / flat, SNUG), tilt > 0 ? (height - 0.5) / Math.sin(tilt) : Infinity) / far;
    this.room = damp(this.room, free, free < this.room ? 14 : 3.5, dt);
    return { focus: pivot.clone().setY(height + LIFT * (1 - this.room)), far: far * this.room, tilt };
  }

  /** Strzałki obracają rycerza, a widok go dogania. */
  private chase(dt: number): void {
    const { player, stage: { camera, controls } } = this;
    if (player.turning) this.byKeys = true;
    this.spin = player.turning ? THREE.MathUtils.damp(this.spin, player.turning * SPIN.speed, SPIN.grip, dt) : 0;
    player.veer += this.spin * dt;
    const right = player.veer * (1 - Math.exp(-CHASE[this.name] * dt));
    player.veer -= right;
    if (this.near || this.way > 0) {
      this.gaze.yaw -= right;
      return;
    }
    camera.position.sub(controls.target).applyAxisAngle(camera.up, -right).add(controls.target);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
  }

  /** Mysz albo palec obraca głowę. */
  private look(right: number, up: number): void {
    if (right || up) this.byKeys = false;
    this.gaze = turn(this.gaze, right, up, this.name === 'within' ? helmet(this.stage.camera.fov) : TILTS);
  }

  /** Na co działa klik: z oczu na to, co jest pod celownikiem, a zza pleców na to, co rycerz ma przed sobą. */
  private ahead(): THREE.Ray {
    if (this.name === 'within') return new THREE.Ray(this.stage.camera.position.clone(), along(this.gaze));
    return new THREE.Ray(this.player.position.clone().setY(MIDDLE), along({ yaw: this.gaze.yaw, pitch: 0 }));
  }
}
