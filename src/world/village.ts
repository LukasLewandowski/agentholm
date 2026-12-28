import * as THREE from 'three';
import type { LocationId } from '../../shared/protocol.ts';
import { type Berth, type Booking, type Citizen, Figure } from './figure.ts';
import { createGround } from './ground.ts';
import type { ModelLibrary } from './models.ts';
import { OAKS } from './nature/trees.ts';
import { Particles } from './particles.ts';
import { createArena } from './places/arena.ts';
import { createForge } from './places/forge.ts';
import { createLibrary } from './places/library.ts';
import { type Place, rand, site, vec } from './places/place.ts';
import { createPortal } from './places/portal.ts';
import { createTavern } from './places/tavern.ts';
import { createRain } from './rain.ts';
import { WALKERS, frame } from './render/frame.ts';
import type { Stage } from './stage.ts';

/** Bliżej rycerz do nikogo nie podejdzie. */
const ELBOW = 1.15;

/** Świat gry: miejsca, postacie i efekty. Przyjmuje stan agentów, resztę animuje sam. */
export class Village implements Booking {
  readonly figures = new Map<string, Figure>();
  private leaving: Figure[] = [];
  private stage: Stage;
  private models: ModelLibrary;
  private places: Record<LocationId, Place>;
  private doorway: THREE.Vector3;
  private taken = new Map<LocationId, Set<number>>();
  private spots = new Map<LocationId, THREE.Vector3[]>();
  readonly fx = { glow: new Particles(1400, true), smoke: new Particles(320, false, 'smoke') };
  private falling = new Particles(90, false, 'leaf');
  private ground = createGround();
  private rain = createRain();
  private motes = 0;
  private leaves = 0;
  /** Gdzie rycerz stał klatkę wcześniej. */
  private trod = vec(0, 0, 0);
  /** Praca wre: postać przy tym miejscu właśnie uderzyła. */
  onStrike: (place: LocationId, at: THREE.Vector3) => void = () => {};

  constructor(stage: Stage, models: ModelLibrary) {
    this.stage = stage;
    this.models = models;
    const portal = createPortal(this.fx);
    this.doorway = portal.doorway;
    this.places = {
      library: createLibrary(this.fx),
      forge: createForge(this.fx),
      arena: createArena(this.fx),
      tavern: createTavern(this.fx),
      portal,
    };
    this.fx.smoke.points.renderOrder = 1;
    this.falling.points.renderOrder = 2;
    this.fx.glow.points.renderOrder = 4;
    stage.scene.add(this.ground.group, this.rain.mesh, this.falling.points, this.fx.smoke.points, this.fx.glow.points);
    for (const [id, place] of Object.entries(this.places) as [LocationId, Place][]) {
      const model = models.building(id);
      if (model) {
        // Własny model zastępuje bryły, ale miejsca dla agentów i efekty zostają.
        for (const child of [...place.group.children]) if (!(child instanceof THREE.Light)) child.visible = false;
        const holder = site(id);
        holder.add(model);
        stage.scene.add(holder);
      }
      stage.scene.add(place.group);
    }
    // Ognisko pierwsze: tylko ono rzuca cienie.
    const { tavern, forge, arena, library } = this.places;
    stage.adopt([tavern, forge, portal, library, arena].map((place) => place.light), this.ground.setDensity);
  }

  /** `settled`: agent był tu już wcześniej, więc nie wchodzi przez portal. */
  upsert(agent: Citizen, settled = false): void {
    const known = this.figures.get(agent.id);
    if (known) {
      known.agent = agent;
      return;
    }
    const figure = new Figure(agent, this.models.creature(agent.species, agent.color), this, this.doorway);
    this.figures.set(agent.id, figure);
    this.stage.scene.add(figure.root);
    if (settled) figure.settle();
    else this.places.portal.strike(0);
  }

  remove(id: string): void {
    const figure = this.figures.get(id);
    if (!figure) return;
    figure.leave();
    this.figures.delete(id);
    this.leaving.push(figure);
  }

  claim(location: LocationId): Berth {
    const taken = this.taken.get(location) ?? new Set();
    this.taken.set(location, taken);
    let index = 0;
    while (taken.has(index)) index++;
    taken.add(index);
    const { slots } = this.places[location];
    return { position: this.spot(location, index).clone(), look: slots[index % slots.length]!.look, location, index };
  }

  /** Gdy zabraknie miejsc, kolejni stają dalej od celu, aż znajdą wolne pole. */
  private spot(location: LocationId, index: number): THREE.Vector3 {
    const { slots } = this.places[location];
    const spots = this.spots.get(location) ?? slots.map((s) => s.position);
    this.spots.set(location, spots);
    while (spots.length <= index) {
      const slot = slots[spots.length % slots.length]!;
      const back = slot.position.clone().sub(slot.look).setY(0).normalize().multiplyScalar(0.5);
      const position = slot.position.clone();
      do position.add(back); while (spots.some((s) => s.distanceTo(position) < 1.3));
      spots.push(position);
    }
    return spots[index]!;
  }

  /** Kilku naraz przy bohaterze: rozsuwamy ich, żeby nie stali w sobie. */
  private spread(): void {
    const crowd = [...this.figures.values()].filter((f) => f.escorting).map((f) => f.root.position);
    for (const [i, a] of crowd.entries()) {
      for (const b of crowd.slice(i + 1)) {
        const [dx, dz] = [b.x - a.x || 0.01, b.z - a.z];
        const distance = Math.hypot(dx, dz);
        if (distance >= 1.7) continue;
        const push = (1.7 - distance) / 2 / distance;
        a.set(a.x - dx * push, 0, a.z - dz * push);
        b.set(b.x + dx * push, 0, b.z + dz * push);
      }
    }
  }

  /** Rycerz nie przenika przez postacie: towarzysz ustępuje mu miejsca, a kto pracuje albo idzie drogą, ten go odsuwa. */
  private jostle(player: THREE.Vector3): void {
    for (const figure of this.figures.values()) {
      const { position } = figure.root;
      const [dx, dz] = [position.x - player.x || 0.01, position.z - player.z];
      const distance = Math.hypot(dx, dz);
      if (distance >= ELBOW) continue;
      const push = (ELBOW - distance) / distance;
      if (figure.escorting) position.set(position.x + dx * push, 0, position.z + dz * push);
      else player.set(player.x - dx * push, player.y, player.z - dz * push);
    }
  }

  release(berth: Berth): void {
    this.taken.get(berth.location)?.delete(berth.index);
  }

  /** Kto idzie za rycerzem, zwykle staje między nim a kamerą. Niech stanie obok. */
  private clearView(player: THREE.Vector3, dt: number): void {
    const { camera, closeUp } = this.stage;
    const near = closeUp > 0;
    const view = (near ? camera.getWorldDirection(vec(0, 0, 0)) : player.clone().sub(camera.position)).setY(0).normalize();
    const onward = player.clone().sub(this.trod).dot(view) > dt * 1.5;
    this.trod.copy(player);
    for (const figure of this.figures.values()) {
      const [dx, dz] = [figure.root.position.x - player.x, figure.root.position.z - player.z];
      const along = dx * view.x + dz * view.z;
      const aside = dz * view.x - dx * view.z;
      // W bliskich widokach zasłania też ten, kto stoi z przodu. Ustępuje dopiero, gdy rycerz na niego idzie, bo inaczej uciekałby przed samym spojrzeniem.
      const ahead = near && along > -0.3 && along < 4.5 && (onward || figure.sidestep !== null) && Math.abs(aside) < (figure.sidestep ? 2 : 1.5);
      // Kamera zza pleców jest tak blisko, że trzeba iść obok rycerza, a nie za nim.
      const behind = near ? closeUp < 1 && along < -0.3 && along > -8 : along < 0.3 && along > -5 && Math.abs(aside) < (figure.sidestep ? 2 : 1.5);
      const hides = figure.escorting && (ahead || behind);
      const side = aside < 0 ? -2.3 : 2.3;
      figure.sidestep = hides ? vec(player.x - view.z * side + view.x * 0.4, 0, player.z + view.x * side + view.z * 0.4) : null;
    }
  }

  /** `player`: bohater, którym kieruje człowiek. Zwykły podgląd go nie ma. */
  update(dt: number, t: number, player: THREE.Vector3 | null = null): void {
    if (player) this.clearView(player, dt);
    const busy: Record<LocationId, number> = { library: 0, forge: 0, arena: 0, tavern: 0, portal: 0 };
    for (const figure of [...this.figures.values(), ...this.leaving]) {
      const struck = figure.update(dt, t, player);
      if (!figure.isWorking || !figure.berth) continue;
      busy[figure.berth.location]++;
      if (!struck) continue;
      this.places[figure.berth.location].strike(figure.berth.index);
      this.onStrike(figure.berth.location, figure.root.position);
    }
    if (player) {
      this.spread();
      this.jostle(player);
    }
    this.leaving = this.leaving.filter((figure) => {
      if (!figure.gone) return true;
      figure.dispose();
      this.places.portal.strike(0);
      return false;
    });
    for (const [id, place] of Object.entries(this.places) as [LocationId, Place][]) place.update(dt, t, busy[id]);

    // Świetliki nocą, pyłki w dzień.
    this.motes += dt * 7;
    while (this.motes > 1) {
      this.motes--;
      const a = Math.random() * 6.28;
      const r = rand(6, 27);
      const dark = frame.lampPower.value;
      this.fx.glow.emit({
        position: vec(Math.cos(a) * r, rand(0.4, 4.5), Math.sin(a) * r), velocity: vec(rand(-0.3, 0.3), rand(0, 0.25), rand(-0.3, 0.3)),
        color: Math.random() < 0.6 ? '#ff9a4a' : '#9fe06a', size: rand(0.04, 0.09), life: rand(4, 8), sway: 0.7, power: 0.5 + 1.4 * dark,
      });
    }
    this.leaves += dt * 3.4 * frame.wind.value.y;
    while (this.leaves > 1) {
      this.leaves--;
      const oak = OAKS[Math.random() < 0.6 ? 0 : 1];
      this.falling.emit({
        position: oak.at.clone().add(vec(rand(-2.6, 2.6), oak.height * rand(0.7, 1.1), rand(-2.6, 2.6))),
        velocity: vec(rand(0.3, 1.3) * frame.wind.value.y, rand(-0.7, -0.35), rand(0, 0.7)),
        color: ['#c4541a', '#a8331a', '#d98a24'][Math.floor(Math.random() * 3)]!, size: rand(0.12, 0.2), life: rand(6, 11), sway: 0.9, power: 0.42, alpha: 1.6,
      });
    }
    this.trample(player);
    this.rain.update(this.stage.raining);
    for (const particles of [this.fx.glow, this.fx.smoke, this.falling]) particles.update(dt, this.stage.camera);
  }

  /** Trawa kładzie się pod nogami najbliższych postaci. */
  private trample(player: THREE.Vector3 | null): void {
    const spots = [...(player ? [player] : []), ...[...this.figures.values()].map((figure) => figure.root.position)];
    for (let i = 0; i < WALKERS; i++) {
      const at = spots[i];
      if (at) frame.walkers.value[i]!.copy(at);
      else frame.walkers.value[i]!.set(0, -99, 0);
    }
  }
}
