import * as THREE from 'three';
import type { AgentState, LocationId } from '../../shared/protocol.ts';
import { BANNERS } from '../../shared/protocol.ts';
import type { Action, CreatureView } from './creatures/rig.ts';
import { Kit, gem, plate } from './kit.ts';
import { ROAD_RADIUS, angleDelta, keepClear, polar, wayTo } from './layout.ts';
import type { Slot } from './places/place.ts';
import { HEARTH_LAYER } from './render/frame.ts';

const SPEED = 6.2;
/** Tyle sekund postać nabiera prędkości, a na tylu metrach przed celem zwalnia. */
const START_TIME = 0.45;
const BRAKE = 2.4;
/** Minimalny pobyt przy budynku. Read trwa milisekundy, a praca ma być widoczna. */
const MIN_STAY = 2.2;

/** Przy bohaterze gry: gdzie postać staje i jak daleko go puści, zanim znów ruszy. */
const ESCORT_NEAR = 2.7;
const ESCORT_FAR = 4;

const WORK: Record<LocationId, Action> = {
  library: 'cast', forge: 'hammer', arena: 'slash', portal: 'summon', tavern: 'idle',
};

/** Tyle o agencie musi wiedzieć scena. 'player' znaczy: trzyma się bohatera, którym kieruje człowiek (folder game/). */
export type Citizen = Pick<AgentState, 'id' | 'kind' | 'name' | 'species' | 'color' | 'status' | 'attention'> & {
  location: LocationId | 'player';
};

export interface Berth extends Slot {
  location: LocationId;
  index: number;
}

/** Przydziela wolne miejsca przy budynkach. */
export interface Booking {
  claim(location: LocationId): Berth;
  release(berth: Berth): void;
}

/** Jedna postać w świecie: chodzi, pracuje, woła człowieka, odchodzi do portalu. */
export class Figure {
  readonly root = new THREE.Group();
  readonly view: CreatureView;
  agent: Citizen;
  /** Biegnie do bohatera, cokolwiek robi: ma prośbę albo zwój. */
  calling = false;
  /** Miejsce, przy którym postać stoi; null w drodze. */
  berth: Berth | null = null;
  gone = false;

  private booking: Booking;
  private target: Berth | null = null;
  private path: THREE.CurvePath<THREE.Vector3> | null = null;
  private pathLength = 0;
  private walked = 0;
  private pace = 0;
  private stayed = Infinity;
  private heading = 0;
  private lane: number;
  private leaving = false;
  private marching = false;
  private doorway: THREE.Vector3;
  private mark = createMark();
  private halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private size = 0;

  constructor(agent: Citizen, view: CreatureView, booking: Booking, doorway: THREE.Vector3) {
    this.agent = agent;
    this.view = view;
    this.booking = booking;
    this.doorway = doorway;
    this.lane = ((hash(agent.id) % 100) / 100 - 0.5) * 1.3;
    this.halo = createHalo(BANNERS[agent.color % BANNERS.length]!, agent.kind === 'hero');
    this.mark.position.y = view.height + 0.45;
    view.root.traverse((o) => o.layers.enable(HEARTH_LAYER));
    this.root.add(view.root, this.mark, this.halo);
    this.root.position.copy(doorway);
    this.heading = Math.atan2(-doorway.x, -doorway.z);
  }

  get isWorking(): boolean {
    return this.berth !== null && this.berth.location !== 'tavern' && (this.agent.status === 'working' || this.stayed < MIN_STAY);
  }

  /** Od razu na miejscu, bez marszu z portalu. Dla agentów, którzy byli tu przed otwarciem strony. */
  settle(): void {
    this.size = 1;
    if (this.agent.location === 'player') return;
    this.berth = this.booking.claim(this.agent.location);
    this.root.position.copy(this.berth.position);
    const { x, z } = this.berth.look;
    this.heading = Math.atan2(x - this.root.position.x, z - this.root.position.z);
  }

  leave(): void {
    this.leaving = true;
  }

  /** Dokąd ma zejść towarzysz, który zasłania bohatera przed kamerą. */
  sidestep: THREE.Vector3 | null = null;

  /** Czy trzyma się bohatera, zamiast stać przy budynku. Najpierw kończy to, co widać. */
  get escorting(): boolean {
    return !this.leaving && (this.calling || (this.agent.location === 'player' && this.stayed >= MIN_STAY));
  }

  /** Zwraca true, gdy cios właśnie trafił. */
  update(dt: number, t: number, player: THREE.Vector3 | null = null): boolean {
    const escorting = player !== null && this.escorting;
    if (!escorting) {
      this.marching = false;
      this.decide();
    }
    if (escorting) this.escort(player, dt);
    else if (this.path) this.walk(dt);
    else this.stand(dt);

    const goal = this.leaving && !this.path && this.berth === null && this.target === null ? 0 : 1;
    this.size = THREE.MathUtils.damp(this.size, goal, 7, dt);
    this.root.scale.setScalar(Math.max(this.size, 0.001));
    if (goal === 0 && this.size < 0.03) this.gone = true;

    this.mark.visible = this.agent.attention && !this.leaving;
    if (this.mark.visible) {
      this.mark.rotation.y = Math.sin(t * 1.1) * 0.5;
      this.mark.position.y = this.view.height + 0.45 + Math.sin(t * 2) * 0.09;
    }
    const pulse = this.mark.visible ? 0.5 + Math.sin(t * 5) * 0.5 : 0;
    this.halo.scale.setScalar(1 + pulse * 0.25);
    this.halo.material.opacity = 0.5 + pulse * 0.45;

    const action: Action = this.path || this.marching ? 'walk' : this.isWorking ? WORK[this.berth!.location] : 'idle';
    const struck = this.view.animate(action, t, dt);
    return struck && this.isWorking;
  }

  private decide(): void {
    if (this.path) return;
    if (this.leaving) {
      const atDoor = this.root.position.distanceTo(this.doorway) < 0.3;
      if (!atDoor && this.stayed >= MIN_STAY) {
        this.depart();
        this.setPath(this.doorway);
      } else if (atDoor) {
        this.depart();
      }
      return;
    }
    const here = this.berth?.location;
    const { location } = this.agent;
    if (location === 'player' || here === location || this.stayed < MIN_STAY) return;
    this.depart();
    this.target = this.booking.claim(location);
    this.setPath(this.target.position);
  }

  private depart(): void {
    if (this.berth) this.booking.release(this.berth);
    this.berth = null;
  }

  private setPath(to: THREE.Vector3): void {
    this.path = roadBetween(this.root.position, to, ROAD_RADIUS + this.lane);
    this.pathLength = this.path.getLength();
    this.walked = 0;
    this.pace = 0;
  }

  private walk(dt: number): void {
    const path = this.path!;
    // Rusza i staje płynnie: ciało zdąży się pochylić, a stopy wyhamować.
    const brake = Math.sqrt(Math.min(1, (this.pathLength - this.walked) / BRAKE));
    this.pace = Math.min(this.pace + (SPEED / START_TIME) * dt, SPEED * Math.max(brake, 0.22));
    this.walked += this.pace * dt;
    const u = Math.min(this.walked / this.pathLength, 1);
    path.getPointAt(u, this.root.position);
    const tangent = path.getTangentAt(u);
    this.turn(Math.atan2(tangent.x, tangent.z), dt);
    if (u < 1) return;
    this.path = null;
    this.stayed = 0;
    this.berth = this.target;
    this.target = null;
  }

  /** Najkrócej do bohatera i stop obok niego. Bez wyznaczonej drogi, bo cel się rusza. */
  private escort(player: THREE.Vector3, dt: number): void {
    this.depart();
    if (this.target) this.booking.release(this.target);
    this.target = this.path = null;
    this.stayed = Infinity;
    const { position } = this.root;
    const goal = this.sidestep ?? player;
    const near = this.sidestep ? 0 : ESCORT_NEAR;
    const distance = Math.hypot(goal.x - position.x, goal.z - position.z);
    this.marching = distance > (this.sidestep ? 0.12 : this.marching ? ESCORT_NEAR + 0.05 : ESCORT_FAR);
    let course = Math.atan2(player.x - position.x, player.z - position.z);
    if (this.marching) {
      const way = wayTo(position, goal);
      course = Math.atan2(way.x - position.x, way.z - position.z);
      this.pace = Math.min(this.pace + (SPEED / START_TIME) * dt, SPEED * (distance > 8 ? 1.6 : 1.1) * Math.max(0.25, Math.sqrt(Math.min(1, (distance - near) / BRAKE))));
      const step = Math.min(this.pace * dt, distance - near);
      position.set(position.x + Math.sin(course) * step, 0, position.z + Math.cos(course) * step);
      keepClear(position);
    }
    if (!this.marching) this.pace = 0;
    this.turn(course, dt);
  }

  private stand(dt: number): void {
    this.stayed += dt;
    if (!this.berth) return;
    const { x, z } = this.berth.look;
    this.turn(Math.atan2(x - this.root.position.x, z - this.root.position.z), dt);
  }

  private turn(to: number, dt: number): void {
    this.heading += angleDelta(this.heading, to) * (1 - Math.exp(-9 * dt));
    this.view.root.rotation.y = this.heading;
  }

  /** Oddaje miejsce, także to, do którego postać dopiero szła. */
  dispose(): void {
    this.depart();
    if (this.target) this.booking.release(this.target);
    this.target = null;
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.halo.material.dispose();
  }
}

/** Trasa: do drogi wokół ogniska, łukiem krótszą stroną i w bok do celu. */
function roadBetween(from: THREE.Vector3, to: THREE.Vector3, radius: number): THREE.CurvePath<THREE.Vector3> {
  const a0 = Math.atan2(from.z, from.x);
  const a1 = Math.atan2(to.z, to.x);
  const sweep = angleDelta(a0, a1);
  const points = [from.clone()];
  if (Math.abs(sweep) > 0.3) {
    const steps = Math.max(2, Math.ceil(Math.abs(sweep) / 0.3));
    for (let i = 0; i <= steps; i++) points.push(polar(radius, a0 + (sweep * i) / steps));
  }
  points.push(to.clone().setY(0));
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(new THREE.CatmullRomCurve3(points, false, 'centripetal'));
  return path;
}

/** Płonąca runa w kształcie wykrzyknika. */
function createMark(): THREE.Group {
  const kit = new Kit(200);
  kit.add(plate([[-0.17, 1.35], [0, 1.5], [0.17, 1.35], [0.055, 0.42], [0, 0.34], [-0.055, 0.42]], 0.13), '#ff5a14', { finish: 'glow', power: 1.9 });
  kit.add(gem(0.13), '#ff5a14', { at: [0, 0.12, 0], scale: [0.9, 1.1, 0.7], finish: 'glow', power: 1.9 });
  const mark = kit.build();
  mark.visible = false;
  return mark;
}

/** Krąg na ziemi w barwie sesji. Bohater ma dodatkowy zewnętrzny pierścień. */
function createHalo(color: string, hero: boolean): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const geometry = new THREE.RingGeometry(hero ? 0.8 : 0.68, hero ? 0.88 : 0.73, 36).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, depthWrite: false });
  const halo = new THREE.Mesh(geometry, material);
  halo.position.y = 0.06;
  return halo;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
