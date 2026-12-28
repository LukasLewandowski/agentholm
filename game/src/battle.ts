import * as THREE from 'three';
import { tr } from '../../shared/lang.ts';
import { PLACE_ANGLE, PLACE_RADIUS, angleDelta, isOpen, keepClear, polar, wayTo } from '../../src/world/layout.ts';
import type { TalentId } from '../shared/rpg.ts';
import type { Blow } from './player.ts';

export type FoeKind = 'imp' | 'skeleton' | 'hound' | 'wraith' | 'golem' | 'dragon';

export interface Breed {
  name: string;
  /** Rada pokazywana, gdy gatunek przychodzi pierwszy raz. */
  hint: string;
  health: number;
  speed: number;
  /** Z tej odległości atakuje. */
  reach: number;
  damage: number;
  /** Zapowiedź ciosu: tyle masz na unik. */
  windup: number;
  rest: number;
  girth: number;
  /** Ile miejsca zajmuje w fali i od której fali przychodzi. */
  cost: number;
  from: number;
  attack: 'swipe' | 'charge' | 'orb' | 'slam';
  /** Ciężkich nie da się wybić z rytmu zwykłym ciosem. */
  heavy: boolean;
}

export const BREEDS: Record<FoeKind, Breed> = {
  imp: { name: tr('Literówka', 'Typo'), hint: tr('Mała, ale jest jej dużo.', 'Small, but there are lots of them.'), health: 26, speed: 5.2, reach: 2, damage: 7, windup: 0.45, rest: 0.9, girth: 0.5, cost: 1, from: 1, attack: 'swipe', heavy: false },
  skeleton: { name: tr('Martwy kod', 'Dead code'), hint: tr('Nikt go nie woła, a i tak przychodzi.', 'Nobody calls it, yet it comes anyway.'), health: 46, speed: 3.6, reach: 2.3, damage: 12, windup: 0.6, rest: 1.1, girth: 0.6, cost: 2, from: 1, attack: 'swipe', heavy: false },
  hound: { name: tr('Wyścig wątków', 'Race condition'), hint: tr('Szarżuje po prostej. Zejdź z czerwonego pasa.', 'Charges in a straight line. Step off the red strip.'), health: 42, speed: 5.8, reach: 6.5, damage: 14, windup: 0.75, rest: 1.5, girth: 0.8, cost: 3, from: 2, attack: 'charge', heavy: false },
  wraith: { name: tr('Wyciek pamięci', 'Memory leak'), hint: tr('Strzela z daleka. Pocisk rozbijesz ciosem.', 'Shoots from afar. A blow breaks the bolt.'), health: 38, speed: 3.2, reach: 9, damage: 11, windup: 0.8, rest: 1.9, girth: 0.6, cost: 3, from: 3, attack: 'orb', heavy: false },
  golem: { name: tr('Dług techniczny', 'Technical debt'), hint: tr('Wolny i ciężki. Gdy podnosi ręce, uciekaj z kręgu.', 'Slow and heavy. When it raises its arms, get out of the circle.'), health: 170, speed: 2.3, reach: 3.2, damage: 24, windup: 1.1, rest: 1.5, girth: 1.1, cost: 6, from: 4, attack: 'slam', heavy: true },
  dragon: { name: tr('Regresja', 'Regression'), hint: tr('Wraca co pięć fal. Unik między pociskami.', 'Comes back every five waves. Dodge between the bolts.'), health: 420, speed: 3.4, reach: 8, damage: 18, windup: 0.95, rest: 1.2, girth: 1.4, cost: 14, from: 5, attack: 'orb', heavy: true },
};

export interface Foe {
  id: number;
  kind: FoeKind;
  /** Psoci w obozie, gdy testy nie przechodzą. Nikogo nie rani. */
  raider: boolean;
  at: THREE.Vector3;
  heading: number;
  health: number;
  max: number;
  state: 'rise' | 'chase' | 'wind' | 'strike' | 'rest' | 'reel' | 'dying';
  /** Sekundy w tym stanie. */
  time: number;
  /** Odrzut po trafieniu. */
  push: THREE.Vector3;
  burning: number;
  /** Jak długo już goni i nie może dopaść. */
  lost: number;
  /** Zapowiedziane uderzenie: koło albo pas na ziemi. */
  mark: { at: THREE.Vector3; angle: number; radius: number; length: number } | null;
}

export interface Orb {
  id: number;
  from: FoeKind;
  at: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  life: number;
}

export type BattleEvent =
  | { type: 'wave'; wave: number; news: FoeKind | null }
  | { type: 'cleared'; wave: number }
  | { type: 'spawn'; foe: Foe }
  | { type: 'wind'; foe: Foe }
  | { type: 'hit'; foe: Foe; damage: number; crit: boolean; blow: Blow['kind'] | 'flame' | 'thunder' }
  | { type: 'kill'; foe: Foe }
  | { type: 'strike'; foe: Foe }
  | { type: 'orb'; orb: Orb }
  | { type: 'shatter'; orb: Orb }
  | { type: 'thunder'; at: THREE.Vector3 }
  | { type: 'hurt'; damage: number; from: THREE.Vector3 }
  | { type: 'dodge' }
  | { type: 'fallen'; wave: number; kills: number };

export interface Fighter {
  position: THREE.Vector3;
  heading: number;
  untouchable: boolean;
}

const RISE_TIME = 0.8;
const DYING_TIME = 0.45;
const CHARGE_SPEED = 17;
const CHARGE_TIME = 0.42;
const STRIKE_TIME = 0.16;
const ORB_SPEED = 7.5;
/** Tylu naraz widać na polu. Reszta fali czeka na ich miejsce. */
const CROWD = 7;
const PAUSE = 3;
const BLOW_DAMAGE = 16;
/** Tyle po ciosie nic Cię nie rani, żeby dwóch wrogów nie zabrało wszystkiego naraz. */
const MERCY = 0.55;
/** Po tylu sekundach pościgu wróg zapada się pod ziemię i wychodzi bliżej. */
const LOST_AFTER = 6;
/** Psotnicy zbierają się między areną a ogniskiem, więc widać ich od razu. */
const HAUNT = polar(PLACE_RADIUS - 6.6, PLACE_ANGLE.arena);

/** Skład fali. Co piąta kończy się smokiem. */
export function musterWave(wave: number, random: () => number): FoeKind[] {
  let budget = 3 + wave * 2;
  const foes: FoeKind[] = [];
  if (wave % 5 === 0) {
    foes.push('dragon');
    budget -= BREEDS.dragon.cost / 2;
  }
  // Nowy gatunek zawsze pokazuje się w swojej pierwszej fali.
  const news = freshAt(wave);
  if (news && news !== 'dragon') {
    foes.push(news);
    budget -= BREEDS[news].cost;
  }
  const known = (Object.keys(BREEDS) as FoeKind[]).filter((kind) => kind !== 'dragon' && BREEDS[kind].from <= wave);
  while (budget > 0) {
    const kind = known.filter((k) => BREEDS[k].cost <= budget);
    const pick = kind[Math.floor(random() * kind.length)] ?? 'imp';
    foes.push(pick);
    budget -= BREEDS[pick].cost;
  }
  return foes;
}

export const freshAt = (wave: number): FoeKind | null => (Object.keys(BREEDS) as FoeKind[]).find((kind) => BREEDS[kind].from === wave && wave > 1) ?? null;

/** Zasady walki: bez grafiki i dźwięku, za to z wieściami o wszystkim, co się stało. */
export class Battle {
  foes: Foe[] = [];
  orbs: Orb[] = [];
  /** 0: nie ma próby. */
  wave = 0;
  health = 100;
  kills = 0;
  talents: Partial<Record<TalentId, number>> = {};
  private queue: FoeKind[] = [];
  private pause = 0;
  private spawnIn = 0;
  private mercy = 0;
  private hits = 0;
  private nextId = 1;
  private raid = { goal: 0, wait: 0 };
  private emit: (event: BattleEvent) => void;
  private random: () => number;

  constructor(emit: (event: BattleEvent) => void, random: () => number = Math.random) {
    this.emit = emit;
    this.random = random;
  }

  /** Trwa próba na arenie. */
  get active(): boolean {
    return this.wave > 0;
  }

  get maxHealth(): number {
    return 100 + 20 * (this.talents.guard ?? 0);
  }

  /** Ilu wrogów zostało w tej fali, razem z tymi, którzy dopiero przyjdą. */
  get left(): number {
    return this.queue.length + this.foes.filter((f) => !f.raider && f.state !== 'dying').length;
  }

  begin(): void {
    if (this.active) return;
    this.health = this.maxHealth;
    this.kills = 0;
    this.hits = 0;
    this.call(1);
  }

  /** Koniec próby. Kto został na polu, rozwiewa się. */
  end(): void {
    this.wave = 0;
    this.queue = [];
    this.orbs = [];
    for (const foe of this.foes) if (!foe.raider) this.enter(foe, 'dying');
  }

  /** Tyle psotników kręci się po obozie, gdy gdzieś nie przechodzą testy. */
  setRaid(count: number): void {
    this.raid.goal = count;
  }

  /** Testy znów zielone: pioruny zmiatają psotników. */
  banish(): void {
    this.raid.goal = 0;
    for (const foe of this.foes) {
      if (!foe.raider || foe.state === 'dying') continue;
      this.emit({ type: 'thunder', at: foe.at.clone() });
      this.wound(foe, foe.health, false, 'thunder');
    }
  }

  /** W kogo mierzy cios: najbliższy, a z podobnie bliskich ten, na którego rycerz patrzy. */
  nearest(from: THREE.Vector3, reach: number, heading: number | null = null): Foe | null {
    let best: Foe | null = null;
    let least = Infinity;
    for (const foe of this.foes) {
      if (foe.state === 'dying' || foe.state === 'rise') continue;
      const distance = Math.hypot(foe.at.x - from.x, foe.at.z - from.z) - BREEDS[foe.kind].girth;
      if (distance > reach) continue;
      const aside = heading === null ? 0 : Math.abs(angleDelta(heading, Math.atan2(foe.at.x - from.x, foe.at.z - from.z)));
      if (distance + aside < least) [best, least] = [foe, distance + aside];
    }
    return best;
  }

  /** Cios gracza. Zwraca, ilu trafił. */
  blow({ position, heading }: Fighter, { kind, force }: Blow): number {
    const [reach, spread] = kind === 'whirl' ? [3.7, Math.PI] : kind === 'heavy' ? [3.4, 1.05] : [3, 1.25];
    const inside = (at: THREE.Vector3, girth: number) => {
      const [dx, dz] = [at.x - position.x, at.z - position.z];
      const distance = Math.hypot(dx, dz);
      return distance - girth < reach && (distance < 1 || Math.abs(angleDelta(heading, Math.atan2(dx, dz))) <= spread);
    };
    let struck = 0;
    for (const foe of [...this.foes]) {
      const { girth, heavy } = BREEDS[foe.kind];
      if (foe.state === 'dying' || foe.state === 'rise' || !inside(foe.at, girth)) continue;
      struck++;
      const crit = this.random() < 0.08;
      const damage = BLOW_DAMAGE * force * (1 + 0.15 * (this.talents.blade ?? 0)) * (0.9 + this.random() * 0.2) * (crit ? 2 : 1);
      foe.push.copy(foe.at).sub(position).setY(0).normalize().multiplyScalar((kind === 'cut' ? 5 : 11) * (heavy ? 0.25 : 1));
      if (this.talents.flame) foe.burning = 2.5;
      // Ciężkiego wybija z rytmu tylko mocny cios, a lekkiego każdy.
      if (!heavy || (kind === 'heavy' && foe.state === 'chase')) this.enter(foe, 'reel');
      this.wound(foe, damage, crit, kind);
      if (this.talents.thunder && ++this.hits % (11 - 2 * this.talents.thunder) === 0) this.callThunder(foe);
    }
    for (const orb of this.orbs.filter((o) => inside(o.at, 0.7))) {
      this.orbs.splice(this.orbs.indexOf(orb), 1);
      this.emit({ type: 'shatter', orb });
    }
    return struck;
  }

  update(dt: number, fighter: Fighter): void {
    this.mercy = Math.max(0, this.mercy - dt);
    this.recruit(dt, fighter);
    for (const foe of [...this.foes]) this.drive(foe, dt, fighter);
    this.spread();
    for (const orb of [...this.orbs]) {
      orb.at.addScaledVector(orb.velocity, dt);
      orb.life -= dt;
      const touches = Math.hypot(orb.at.x - fighter.position.x, orb.at.z - fighter.position.z) < 0.85;
      if (!touches && orb.life > 0) continue;
      if (touches && fighter.untouchable) continue;
      this.orbs.splice(this.orbs.indexOf(orb), 1);
      this.emit({ type: 'shatter', orb });
      if (touches) this.hurt(orb.damage, orb.at, fighter);
    }
  }

  private call(wave: number): void {
    this.wave = wave;
    this.queue = musterWave(wave, this.random);
    this.pause = 1.4;
    this.spawnIn = 0;
    this.emit({ type: 'wave', wave, news: freshAt(wave) });
  }

  private recruit(dt: number, { position }: Fighter): void {
    const raiders = this.foes.filter((f) => f.raider).length;
    this.raid.wait -= dt;
    if (raiders < this.raid.goal && this.raid.wait <= 0) {
      // Pierwsi wpadają od razu, a na miejsce pokonanych trzeba chwilę poczekać.
      this.raid.wait = raiders === 0 ? 0.6 : 9;
      this.spawn(this.random() < 0.7 ? 'imp' : 'skeleton', HAUNT.clone().add(this.around(2.6)), true);
    }
    if (!this.active) return;
    this.pause -= dt;
    if (this.pause > 0) return;
    if (this.queue.length) {
      this.spawnIn -= dt;
      if (this.spawnIn > 0 || this.foes.filter((f) => !f.raider).length >= CROWD) return;
      this.spawnIn = 0.45;
      const kind = this.queue.shift()!;
      this.spawn(kind, this.ambush(position, 6 + this.random() * 3, BREEDS[kind].girth), false);
    } else if (!this.foes.some((f) => !f.raider)) {
      this.health = Math.min(this.maxHealth, this.health + this.maxHealth * 0.3);
      this.emit({ type: 'cleared', wave: this.wave });
      this.call(this.wave + 1);
      this.pause = PAUSE;
    }
  }

  private around(radius: number): THREE.Vector3 {
    const a = this.random() * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
  }

  /** Miejsce w tej odległości od rycerza, z którego widać go zza murów. Gdy dookoła jest za ciasno, jakiekolwiek. */
  private ambush(near: THREE.Vector3, radius: number, girth: number): THREE.Vector3 {
    let at = near;
    for (let tries = 0; tries < 10; tries++) {
      at = near.clone().add(this.around(radius));
      keepClear(at, girth);
      if (isOpen(at, near, girth)) break;
    }
    return at;
  }

  private spawn(kind: FoeKind, at: THREE.Vector3, raider: boolean): void {
    keepClear(at, BREEDS[kind].girth);
    const max = BREEDS[kind].health * (raider ? 1 : 1 + 0.12 * (this.wave - 1));
    const foe: Foe = { id: this.nextId++, kind, raider, at, heading: this.random() * 6.28, health: max, max, state: 'rise', time: 0, push: new THREE.Vector3(), burning: 0, lost: 0, mark: null };
    this.foes.push(foe);
    this.emit({ type: 'spawn', foe });
  }

  private enter(foe: Foe, state: Foe['state']): void {
    if (foe.state === 'dying') return;
    foe.state = state;
    foe.time = 0;
    if (state !== 'wind' && state !== 'strike') foe.mark = null;
  }

  private drive(foe: Foe, dt: number, fighter: Fighter): void {
    const breed = BREEDS[foe.kind];
    foe.time += dt;
    if (foe.push.lengthSq() > 0.01) {
      foe.at.addScaledVector(foe.push, dt);
      foe.push.multiplyScalar(Math.exp(-8 * dt));
      keepClear(foe.at, breed.girth);
    }
    if (foe.burning > 0 && foe.state !== 'dying') {
      const before = foe.burning;
      foe.burning -= dt;
      // Płomień kąsa co pół sekundy, a nie co klatkę, żeby liczby dało się przeczytać.
      if (Math.floor(before * 2) !== Math.floor(foe.burning * 2)) this.wound(foe, 3 * (this.talents.flame ?? 1), false, 'flame');
    }
    const [dx, dz] = [fighter.position.x - foe.at.x, fighter.position.z - foe.at.z];
    const distance = Math.hypot(dx, dz);
    const toward = Math.atan2(dx, dz);
    const way = wayTo(foe.at, fighter.position);
    const course = Math.atan2(way.x - foe.at.x, way.z - foe.at.z);
    switch (foe.state) {
      case 'rise':
        if (foe.time > RISE_TIME) this.enter(foe, 'chase');
        break;
      case 'chase':
        foe.lost = way === fighter.position && distance < breed.reach + 1 ? 0 : foe.lost + dt;
        if (foe.raider) this.prank(foe, dt, toward, distance);
        else if (foe.lost > LOST_AFTER) this.burrow(foe, fighter.position);
        else if (way === fighter.position && distance < breed.reach && this.foes.filter((f) => f.state === 'wind' || f.state === 'strike').length < 2 + Math.floor(this.wave / 4)) this.aim(foe, toward, fighter.position);
        else if (way === fighter.position) this.approach(foe, dt, toward, distance);
        else this.stride(foe, dt, course, breed.speed);
        break;
      case 'wind':
        // Przez pierwszą część zamachu jeszcze się obraca. Potem cios jest już wymierzony i da się go wyminąć.
        if (foe.time < breed.windup * 0.45) this.aimAt(foe, toward, fighter.position, dt);
        if (foe.time > breed.windup) {
          this.enter(foe, 'strike');
          this.emit({ type: 'strike', foe });
          if (breed.attack === 'orb') this.throwOrbs(foe);
          else if (breed.attack !== 'charge' && this.inMark(foe, fighter.position)) this.hurt(this.power(foe), foe.at, fighter);
        }
        break;
      case 'strike':
        if (breed.attack === 'charge') {
          foe.at.set(foe.at.x + Math.sin(foe.heading) * CHARGE_SPEED * dt, 0, foe.at.z + Math.cos(foe.heading) * CHARGE_SPEED * dt);
          keepClear(foe.at, breed.girth);
          if (distance < breed.girth + 0.9) this.hurt(this.power(foe), foe.at, fighter);
        }
        if (foe.time > (breed.attack === 'charge' ? CHARGE_TIME : STRIKE_TIME)) this.enter(foe, 'rest');
        break;
      case 'rest':
        if (foe.time > breed.rest) this.enter(foe, 'chase');
        break;
      case 'reel':
        if (foe.time > 0.32) this.enter(foe, 'chase');
        break;
      case 'dying':
        if (foe.time > DYING_TIME) this.foes.splice(this.foes.indexOf(foe), 1);
        break;
    }
  }

  private burrow(foe: Foe, near: THREE.Vector3): void {
    foe.at.copy(this.ambush(near, 4.5, BREEDS[foe.kind].girth));
    foe.lost = 0;
    this.enter(foe, 'rise');
    this.emit({ type: 'spawn', foe });
  }

  private approach(foe: Foe, dt: number, toward: number, distance: number): void {
    const breed = BREEDS[foe.kind];
    // Strzelec trzyma dystans, a reszta zachodzi z boku, gdy ktoś inny właśnie bije.
    const near = breed.attack === 'orb' ? 5.5 : breed.attack === 'charge' ? 3.4 : 1.5;
    const side = foe.id % 2 ? 1 : -1;
    const drift = distance < near + 0.6 ? side * 1.5 : side * 0.25;
    this.stride(foe, dt, toward + (distance < near - 0.8 ? Math.PI - side * 0.5 : drift), breed.speed * (distance < near + 0.6 ? 0.55 : 1), toward);
  }

  /** Psotnik krąży koło areny i ucieka przed rycerzem. */
  private prank(foe: Foe, dt: number, toward: number, distance: number): void {
    const { speed } = BREEDS[foe.kind];
    if (distance < 3.6) return this.stride(foe, dt, toward + Math.PI + Math.sin(foe.time * 3) * 0.5, speed * 0.92);
    const home = Math.atan2(HAUNT.x - foe.at.x, HAUNT.z - foe.at.z);
    const far = Math.hypot(HAUNT.x - foe.at.x, HAUNT.z - foe.at.z);
    const course = far > 4 ? home : home + (foe.id % 2 ? 1.4 : -1.4) + Math.sin(foe.time * 0.9 + foe.id) * 0.7;
    // Co jakiś czas przystaje i się rozgląda.
    if (Math.sin(foe.time * 0.8 + foe.id * 2) < 0.45) this.stride(foe, dt, course, speed * 0.5);
  }

  private stride(foe: Foe, dt: number, course: number, speed: number, face = course): void {
    foe.at.set(foe.at.x + Math.sin(course) * speed * dt, 0, foe.at.z + Math.cos(course) * speed * dt);
    keepClear(foe.at, BREEDS[foe.kind].girth);
    foe.heading += angleDelta(foe.heading, face) * (1 - Math.exp(-9 * dt));
  }

  private aim(foe: Foe, toward: number, target: THREE.Vector3): void {
    this.enter(foe, 'wind');
    this.aimAt(foe, toward, target, 1);
    this.emit({ type: 'wind', foe });
  }

  private aimAt(foe: Foe, toward: number, target: THREE.Vector3, dt: number): void {
    const { attack, reach, girth } = BREEDS[foe.kind];
    foe.heading += angleDelta(foe.heading, toward) * (1 - Math.exp(-12 * dt));
    if (attack === 'orb') return;
    if (attack === 'charge') foe.mark = { at: foe.at.clone(), angle: foe.heading, radius: girth + 0.5, length: CHARGE_SPEED * CHARGE_TIME + girth };
    else if (attack === 'slam') foe.mark = { at: foe.at.clone().lerp(target, 0.45), angle: 0, radius: 3.1, length: 0 };
    else foe.mark = { at: foe.at.clone().add(new THREE.Vector3(Math.sin(foe.heading), 0, Math.cos(foe.heading)).multiplyScalar(reach * 0.62)), angle: 0, radius: 1.35, length: 0 };
  }

  private inMark({ mark }: Foe, position: THREE.Vector3): boolean {
    return mark !== null && Math.hypot(position.x - mark.at.x, position.z - mark.at.z) < mark.radius + 0.35;
  }

  private throwOrbs(foe: Foe): void {
    // Smok pluje wachlarzem.
    const fan = foe.kind === 'dragon' ? [-0.56, -0.28, 0, 0.28, 0.56] : [0];
    for (const off of fan) {
      const angle = foe.heading + off;
      const direction = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const orb: Orb = { id: this.nextId++, from: foe.kind, at: foe.at.clone().addScaledVector(direction, BREEDS[foe.kind].girth + 0.6).setY(1.3), velocity: direction.multiplyScalar(ORB_SPEED), damage: this.power(foe), life: 2.6 };
      this.orbs.push(orb);
      this.emit({ type: 'orb', orb });
    }
  }

  private power(foe: Foe): number {
    return BREEDS[foe.kind].damage * (1 + 0.07 * (this.wave - 1));
  }

  private wound(foe: Foe, damage: number, crit: boolean, blow: Blow['kind'] | 'flame' | 'thunder'): void {
    if (foe.state === 'dying') return;
    foe.health -= damage;
    this.emit({ type: 'hit', foe, damage, crit, blow });
    if (foe.health > 0) return;
    this.enter(foe, 'dying');
    if (!foe.raider) this.kills++;
    this.emit({ type: 'kill', foe });
  }

  private callThunder(target: Foe): void {
    const power = 26 + 12 * (this.talents.thunder ?? 1);
    this.emit({ type: 'thunder', at: target.at.clone() });
    for (const foe of [...this.foes]) {
      const distance = foe.at.distanceTo(target.at);
      if (foe.state !== 'dying' && foe.state !== 'rise' && distance < 4.5) this.wound(foe, foe === target ? power : power / 2, false, 'thunder');
    }
  }

  private hurt(damage: number, from: THREE.Vector3, fighter: Fighter): void {
    if (!this.active || this.mercy > 0) return;
    this.mercy = fighter.untouchable ? 0.3 : MERCY;
    if (fighter.untouchable) return this.emit({ type: 'dodge' });
    this.health -= damage;
    this.emit({ type: 'hurt', damage, from: from.clone() });
    if (this.health > 0) return;
    this.health = 0;
    const { wave, kills } = this;
    this.end();
    this.emit({ type: 'fallen', wave, kills });
  }

  /** Wrogowie nie stoją w sobie nawzajem. */
  private spread(): void {
    for (const [i, a] of this.foes.entries()) {
      for (const b of this.foes.slice(i + 1)) {
        const [dx, dz] = [b.at.x - a.at.x || 0.01, b.at.z - a.at.z];
        const distance = Math.hypot(dx, dz);
        const room = BREEDS[a.kind].girth + BREEDS[b.kind].girth + 0.25;
        if (distance >= room) continue;
        const push = (room - distance) / 2 / distance;
        a.at.set(a.at.x - dx * push, 0, a.at.z - dz * push);
        b.at.set(b.at.x + dx * push, 0, b.at.z + dz * push);
      }
    }
  }
}
