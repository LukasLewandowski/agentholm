import * as THREE from 'three';
import { tr } from '../../shared/lang.ts';
import { angleDelta } from '../../src/world/layout.ts';
import type { Particles } from '../../src/world/particles.ts';
import type { Stage } from '../../src/world/stage.ts';
import type { Hero } from '../shared/rpg.ts';
import type { Cue } from './audio.ts';
import { BREEDS, Battle, type BattleEvent, type Foe } from './battle.ts';
import { Bolts } from './bolt.ts';
import { Foes, SOUL } from './foes.ts';
import type { Player } from './player.ts';
import { rayToPost } from './pointer.ts';
import { el, keyed, plural, write } from './ui/dom.ts';

export interface TrialActions {
  play: (cue: Cue, power?: number, at?: THREE.Vector3) => void;
  /** Ta fala jest za Tobą. */
  record: (wave: number) => void;
}

const FALL_TIME = 3.4;
const NUMBERS = 26;
const HURT = new THREE.Color('#8f1206');
const HEALED = new THREE.Color('#c98a2c');
const point = new THREE.Vector3();
const drift = new THREE.Vector3();

/** Próba na arenie: łączy zasady walki z obrazem, dźwiękiem i paskiem zdrowia. */
export class Trial {
  readonly root = el('section', 'trial');
  readonly group = new THREE.Group();
  readonly battle = new Battle((event) => this.react(event));
  private foes: Foes;
  private bolts = new Bolts();
  private stage: Stage;
  private player: Player;
  private actions: TrialActions;
  private best = 0;
  private red = 0;
  /** Zatrzymanie w chwili uderzenia i zwolnienia czasu, w sekundach prawdziwego zegara. */
  private freeze = 0;
  private drag = { left: 0, pace: 1 };
  private pace = 1;
  private pain = 0;
  private getUp = 0;
  private told = 0;

  private wave = el('strong');
  private left = el('span');
  private record = el('small');
  private herald = el('div', 'herald told', el('strong'), el('span'));
  private bar = el('div', 'health', el('i', 'was'), el('i', 'now'), el('b'));
  private dash = el('span', 'knack', el('kbd', '', 'Shift'), tr('Unik', 'Dodge'));
  private whirl = el('span', 'knack', el('kbd', '', 'F'), tr('Wir', 'Whirl'));
  /** Strzałki wokół środka: z której strony idzie ktoś, kogo w bliskim widoku nie widać. */
  private compass = el('div', 'compass');
  private numbers: HTMLElement[] = [];

  constructor(stage: Stage, player: Player, sparks: Particles, smoke: Particles, actions: TrialActions) {
    this.stage = stage;
    this.player = player;
    this.actions = actions;
    this.foes = new Foes(this.battle, sparks, smoke);
    this.group.add(this.foes.group, this.bolts.group);
    this.root.setAttribute('aria-label', tr('Próba na arenie', 'Arena trial'));
    this.herald.setAttribute('role', 'status');
    this.bar.setAttribute('role', 'meter');
    this.bar.setAttribute('aria-label', tr('Zdrowie', 'Health'));
    this.bar.setAttribute('aria-valuemin', '0');
    this.root.append(el('p', 'tide', this.wave, this.left, this.record), el('div', 'vitals', this.dash, this.bar, this.whirl), this.compass, this.herald);
    this.compass.setAttribute('aria-hidden', 'true');

    player.aim = () => this.battle.nearest(player.position, 4.4, player.heading)?.at ?? null;
    player.onBlow = (blow) => { this.battle.blow(player, blow); };
    player.onSwing = (kind) => actions.play(kind === 'cut' ? 'swing' : kind === 'heavy' ? 'heave' : 'whirl');
    player.onStep = () => actions.play('step');
    player.onDash = () => {
      this.foes.dust(player.position, 6, 0.9);
      actions.play('dash');
    };
  }

  get active(): boolean {
    return this.battle.active;
  }

  /** Jak gorąco jest: 1 w czasie próby, mniej, gdy po obozowisku tylko kręcą się psotnicy. Od tego zależy muzyka. */
  get heat(): number {
    if (this.active) return 1;
    return this.battle.foes.some((foe) => foe.raider && foe.at.distanceTo(this.player.position) < 9) ? 0.45 : 0;
  }

  /** Wróg pod kursorem. */
  under(ray: THREE.Ray): Foe | null {
    let best: Foe | null = null;
    let closest = Infinity;
    for (const foe of this.battle.foes) {
      if (foe.state === 'dying') continue;
      const { aside, far } = rayToPost(ray, foe.at, this.foes.crown(foe).y);
      if (aside < BREEDS[foe.kind].girth + 0.35 && far < closest) [best, closest] = [foe, far];
    }
    return best;
  }

  /** O ile kamera wychyla się w stronę wrogów, żeby było widać, skąd idą. */
  focus(): THREE.Vector3 {
    drift.set(0, 0, 0);
    if (!this.active) return drift;
    const near = this.battle.foes.filter((foe) => foe.state !== 'dying' && foe.at.distanceTo(this.player.position) < 12);
    for (const foe of near) drift.add(point.copy(foe.at).sub(this.player.position));
    return drift.multiplyScalar(0.3 / Math.max(near.length, 1)).setY(0).clampLength(0, 2.2);
  }

  /** Talenty i rekord z karty postaci. */
  equip({ talents, wave }: Hero): void {
    this.battle.talents = talents;
    this.player.stride = talents.stride ?? 0;
    this.player.whirl = talents.whirl ?? 0;
    this.best = wave;
  }

  begin(): void {
    if (this.active || this.player.fallen) return;
    this.battle.begin();
    this.whirl.hidden = !this.player.whirl;
  }

  leave(): void {
    if (!this.active) return;
    const { wave } = this.battle;
    this.battle.end();
    const waves = plural(wave - 1, ['fala', 'fale', 'fal'], ['wave', 'waves']);
    this.announce(tr('Koniec próby', 'End of the trial'), wave > 1 ? tr(`Za Tobą ${waves}.`, `You got through ${waves}.`) : tr('Arena poczeka.', 'The arena will wait.'));
  }

  /** Ile wypraw ma teraz czerwone testy. Nad obozem zbiera się burza i wychodzą psotnicy; zielone testy zmiatają ich piorunem. */
  setRed(red: number): void {
    if (red === this.red) return;
    if (red < this.red) this.battle.banish();
    this.red = red;
    this.battle.setRaid(red ? Math.min(2 + red, 6) : 0);
    this.stage.setStorm(red ? 1 : 0);
  }

  /** `waiting`: czytasz, piszesz albo decydujesz, więc walka stoi. Zwraca, ile czasu mija dla rycerza i wrogów. */
  update(dt: number, t: number, waiting: boolean): number {
    const { battle, player, stage } = this;
    this.freeze = Math.max(0, this.freeze - dt);
    this.drag.left = Math.max(0, this.drag.left - dt);
    const still = waiting && this.active;
    const goal = still ? 0 : this.drag.left > 0 ? this.drag.pace : 1;
    this.pace = Math.abs(goal - this.pace) < 0.01 ? goal : THREE.MathUtils.damp(this.pace, goal, goal < this.pace ? 16 : 6, dt);
    const step = dt * this.pace * (this.freeze > 0 ? 0.04 : 1);
    battle.update(step, player);
    this.foes.update(step, t, stage.camera);
    this.bolts.update(dt);

    if (this.getUp > 0) {
      this.getUp -= dt;
      if (this.getUp <= 0) player.fallen = false;
    }
    const weak = this.active && battle.health / battle.maxHealth < 0.3 ? 0.3 + 0.12 * Math.sin(t * 5) : 0;
    this.pain = Math.max(weak, this.pain - dt * 1.9);
    stage.pipeline.pulse.power = stage.lively ? this.pain : Math.min(this.pain, 0.3);
    if (this.pain <= weak) stage.pipeline.pulse.color.copy(HURT);
    this.draw(still);
    return step;
  }

  private draw(still: boolean): void {
    const { battle, player, root, bar } = this;
    root.classList.toggle('active', this.active);
    document.body.classList.toggle('fighting', this.active);
    this.warn();
    if (!this.active) return;
    root.classList.toggle('still', still);
    write(this.wave, tr(`Fala ${battle.wave}`, `Wave ${battle.wave}`));
    write(this.left, still ? tr('walka czeka na Ciebie', 'the fight is waiting for you') : battle.left ? tr(`zostało ${battle.left}`, `${battle.left} left`) : tr('odetchnij', 'catch your breath'));
    write(this.record, this.best ? tr(`rekord ${this.best}`, `record ${this.best}`) : '');
    const health = Math.ceil(battle.health);
    write(bar.lastElementChild!, String(health));
    bar.style.setProperty('--k', `${(battle.health / battle.maxHealth) * 100}%`);
    bar.setAttribute('aria-valuenow', String(health));
    bar.setAttribute('aria-valuemax', String(battle.maxHealth));
    bar.classList.toggle('weak', battle.health / battle.maxHealth < 0.3);
    this.dash.classList.toggle('ready', player.wait.dash <= 0);
    this.whirl.classList.toggle('ready', player.wait.whirl <= 0);
    this.whirl.style.setProperty('--k', String(player.wait.whirl / player.rechargeWhirl));
    this.dash.style.setProperty('--k', String(player.wait.dash / player.rechargeDash));
  }

  private warn(): void {
    const { player: { gaze, position }, stage: { camera, closeUp } } = this;
    const { x, z } = camera.getWorldDirection(drift);
    this.compass.classList.toggle('wide', closeUp < 1);
    const unseen = gaze === null || !this.active ? [] : this.battle.foes.filter((foe) => {
      if (foe.raider || foe.state === 'dying') return false;
      point.copy(foe.at).setY(1.2).project(camera);
      return point.z > 1 || Math.abs(point.x) > 0.95;
    });
    keyed(this.compass, unseen, (foe) => String(foe.id), () => el('i'), (node, foe) => {
      node.classList.toggle('winding', foe.state === 'wind' || foe.state === 'strike');
      node.style.rotate = `${-angleDelta(Math.atan2(x, z), Math.atan2(foe.at.x - position.x, foe.at.z - position.z))}rad`;
    });
  }

  /** Jeden cios to kilka drobnych odpowiedzi naraz. Ich siła zależy od wagi ciosu. */
  private react(event: BattleEvent): void {
    const { foes, stage, player } = this;
    const { play } = this.actions;
    switch (event.type) {
      case 'wave': {
        const fresh = event.news && BREEDS[event.news];
        this.announce(tr(`Fala ${event.wave}`, `Wave ${event.wave}`), fresh ? `${fresh.name}. ${fresh.hint}` : event.wave > 1 ? '' : player.gaze === null ? tr('Spacja: cios. Shift: unik. Esc: koniec.', 'Space: strike. Shift: dodge. Esc: end.') : tr('Klik albo spacja: cios. Shift: unik. Esc: kursor, a drugi raz koniec.', 'Click or space: strike. Shift: dodge. Esc: cursor, and again to end.'));
        play('wave', event.wave % 5 === 0 ? 1 : 0.6);
        break;
      }
      case 'cleared':
        this.actions.record(event.wave);
        stage.pipeline.pulse.color.copy(HEALED);
        this.pain = 0.34;
        play('cleared');
        break;
      case 'spawn': play('rise', 0.6, event.foe.at); break;
      case 'wind': play('warn', event.foe.kind === 'golem' || event.foe.kind === 'dragon' ? 1 : 0.5, event.foe.at); break;
      case 'hit': {
        const { foe, blow, crit, damage } = event;
        const heavy = blow === 'heavy' || crit;
        this.number(foes.crown(foe), String(Math.round(damage)), blow === 'flame' ? 'flame' : blow === 'thunder' ? 'spark' : crit ? 'crit' : heavy ? 'heavy' : '');
        if (blow === 'flame') break;
        foes.hit(foe, heavy ? 1.6 : 0.8);
        this.stop(heavy ? 0.085 : 0.04);
        stage.shake(heavy ? 0.34 : 0.15);
        play(heavy ? 'crush' : 'hit', heavy ? 1 : 0.7, foe.at);
        break;
      }
      case 'kill': {
        const huge = event.foe.kind === 'golem' || event.foe.kind === 'dragon';
        foes.kill(event.foe);
        stage.shake(huge ? 0.8 : 0.2);
        if (huge) this.slow(0.22, 0.9);
        play('kill', huge ? 1 : 0.6, event.foe.at);
        break;
      }
      case 'strike': this.land(event.foe); break;
      case 'orb': play('orb', 0.6, event.orb.at); break;
      case 'shatter':
        foes.burst(event.orb.at, SOUL[event.orb.from], 14);
        play('shatter', 0.6, event.orb.at);
        break;
      case 'thunder': this.thunder(event.at); break;
      case 'hurt':
        stage.pipeline.pulse.color.copy(HURT);
        this.pain = Math.min(0.8, 0.42 + event.damage / 70);
        player.flinch(event.from, event.damage);
        this.number(this.overhead(), `-${Math.round(event.damage)}`, 'pain');
        this.stop(0.07);
        stage.shake(0.3 + event.damage / 70);
        play('hurt', Math.min(1, event.damage / 24));
        break;
      case 'dodge':
        // Unik w ostatniej chwili zwalnia czas, żeby było widać, że się udał.
        this.slow(0.3, 0.32);
        this.number(this.overhead(), tr('Unik', 'Dodge'), 'spark');
        play('dodge');
        break;
      case 'fallen':
        player.fallen = true;
        this.getUp = FALL_TIME;
        this.slow(0.18, 1.5);
        this.pain = 0.9;
        this.announce(tr('Poległeś', 'You have fallen'), tr(`Fala ${event.wave}, pokonanych: ${event.kills}. Zaraz wstaniesz, a arena poczeka.`, `Wave ${event.wave}, ${event.kills} defeated. You will be up in a moment, and the arena will wait.`));
        play('fallen');
    }
  }

  private land(foe: Foe): void {
    const { play } = this.actions;
    const { attack } = BREEDS[foe.kind];
    if (attack === 'slam' && foe.mark) {
      this.foes.dust(foe.mark.at, 20, 2.6);
      this.foes.burst(foe.mark.at, SOUL.golem, 24);
      this.stage.shake(0.55);
      play('slam', 1, foe.at);
    } else if (attack === 'charge') {
      this.foes.dust(foe.at, 8, 1.4);
      play('charge', 0.8, foe.at);
    } else if (attack === 'swipe') {
      play('swipe', 0.5, foe.at);
    }
  }

  private thunder(at: THREE.Vector3): void {
    this.bolts.strike(at, this.stage.camera);
    this.foes.burst(at.clone().setY(0.4), '#a9c4ff', 26);
    this.stage.flash(0.6);
    this.stage.shake(0.36);
    this.actions.play('thunder', 0.9, at);
  }

  private stop(seconds: number): void {
    if (this.stage.lively) this.freeze = Math.max(this.freeze, seconds);
  }

  private slow(pace: number, seconds: number): void {
    if (this.stage.lively) this.drag = { left: seconds, pace };
  }

  private announce(title: string, text: string): void {
    const { herald } = this;
    write(herald.firstElementChild!, title);
    write(herald.lastElementChild!, text);
    // Wyjęcie i włożenie zaczyna animację od nowa, także gdy poprzedni napis jeszcze wisi.
    herald.remove();
    herald.classList.remove('told');
    this.root.append(herald);
    clearTimeout(this.told);
    this.told = window.setTimeout(() => herald.classList.add('told'), text ? 3600 : 1900);
  }

  /** Tu wyskakują liczby, które dotyczą rycerza: nad jego głową, a w widoku z oczu tuż pod celownikiem. */
  private overhead(): THREE.Vector3 {
    const { camera, closeUp } = this.stage;
    if (closeUp < 1) return this.player.position.clone().setY(2.9);
    return new THREE.Vector3(0, -0.45, -3).applyMatrix4(camera.matrixWorld);
  }

  private number(at: THREE.Vector3, text: string, tone: string): void {
    point.copy(at).project(this.stage.camera);
    if (point.z > 1) return;
    const node = el('b', `number ${tone}`, text);
    node.setAttribute('aria-hidden', 'true');
    node.style.left = `${((point.x + 1) / 2) * innerWidth + (Math.random() - 0.5) * 34}px`;
    node.style.top = `${((1 - point.y) / 2) * innerHeight}px`;
    node.style.setProperty('--drift', `${Math.round((Math.random() - 0.5) * 60)}px`);
    node.onanimationend = () => {
      node.remove();
      this.numbers = this.numbers.filter((n) => n !== node);
    };
    this.root.append(node);
    this.numbers.push(node);
    if (this.numbers.length > NUMBERS) this.numbers.shift()!.remove();
  }
}
