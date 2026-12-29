import * as THREE from 'three';
import { tr } from '../../../shared/lang.ts';
import type { Figure } from '../../../src/world/figure.ts';
import type { Actor } from '../../shared/protocol.ts';
import type { ViewName } from '../prefs.ts';
import { type State, backgroundOf, bannerOf, scrollOf } from '../state.ts';
import { type Box, type Wish, arrange } from './bubbles.ts';
import { el, write } from './dom.ts';

const point = new THREE.Vector3();
/** Tyle wisi dymek postaci, która skończyła. Pracującym wisi cały czas. */
const FAREWELL_MS = 12_000;
/** Tak szybko dymek dochodzi na nowe miejsce. */
const GLIDE_MS = 90;
const MARGIN = 8;

interface Spot { left: number; top: number }

interface Tag {
  name: HTMLButtonElement;
  bubble: HTMLDivElement;
  text: string | null;
  since: number;
  /** O ile dymek jest odsunięty od swojego miejsca nad głową; null, gdy go nie widać. */
  shift: { x: number; y: number } | null;
}

/** Imię pod postacią i dymek nad głową, rzutowane z 3D na ekran. */
export class Labels {
  readonly root = el('div', 'labels');
  /** W bliskich widokach nogi rozmówcy są często poza kadrem, więc imię wisi nad głową. */
  view: ViewName = 'above';
  private tags = new Map<string, Tag>();
  private sign = el('div', 'sign');
  private onPick: (id: string) => void;
  /** Panele, które leżą na scenie: dymek nie może pod nie wejść. */
  private walls: () => Iterable<Element>;
  private drawn = 0;
  /** Wolny środek ekranu: podpisy nie wchodzą pod wyprawy po lewej ani pod otwartą rozmowę po prawej. */
  private free = { left: 0, below: 0, right: Infinity };

  constructor(onPick: (id: string) => void, walls: () => Iterable<Element>) {
    this.onPick = onPick;
    this.walls = walls;
    this.sign.append(el('kbd', '', 'E'), el('span'));
    this.root.append(this.sign);
  }

  /** `left` i `below`: prawy i dolny brzeg panelu wypraw. */
  fit(left: number, below: number, right: number): void {
    this.free = { left, below, right };
  }

  /** `spot`: co zrobi klawisz E w miejscu, w którym stoisz. */
  update(figures: Map<string, Figure>, state: State, nearest: string | null, spot: { at: THREE.Vector3; label: string } | null, camera: THREE.PerspectiveCamera): void {
    this.sign.hidden = !spot;
    if (spot) {
      write(this.sign.lastElementChild!, spot.label);
      const { view, free } = this;
      const seen = view !== 'within' && this.pin(this.sign, spot.at.x, spot.at.y, spot.at.z, camera, 'translate(-50%, -50%)');
      // W bliskich widokach to, co jest tuż obok, bywa poza kadrem. Znak wisi wtedy pod celownikiem albo nad głową rycerza.
      if (!seen && view !== 'above') {
        this.sign.hidden = false;
        this.sign.style.transform = `translate(${(free.left + Math.min(free.right, innerWidth)) / 2}px, ${innerHeight * (view === 'within' ? 0.62 : 0.34)}px) translate(-50%, -50%)`;
      }
    }
    for (const [id, tag] of this.tags) {
      if (figures.has(id)) continue;
      tag.name.remove();
      tag.bubble.remove();
      this.tags.delete(id);
    }
    const now = performance.now();
    const speakers: { tag: Tag; id: string; x: number; y: number; rank: number }[] = [];
    const close = this.view !== 'above';
    for (const [id, figure] of figures) {
      const actor = state.actors.get(id);
      if (!actor) continue;
      const quest = actor.role === 'hero' && !actor.attention && actor.status === 'idle' ? state.quests.get(actor.quest) : null;
      const courier = !!quest && scrollOf(state, quest) !== null;
      const background = quest ? backgroundOf(state, quest) : null;
      const tag = this.tags.get(id) ?? this.create(id, actor);
      write(tag.name, actor.name);
      const text = background ?? (courier ? tr('Mam zwój dla Ciebie', 'I have a scroll for you') : actor.bubble);
      if (text !== tag.text) {
        tag.text = text;
        tag.since = now;
        tag.bubble.textContent = text;
      }
      const tired = actor.status === 'idle' && !courier && !background && now - tag.since > FAREWELL_MS;
      tag.bubble.classList.toggle('attention', actor.attention);
      tag.name.classList.toggle('near', nearest === id);
      tag.name.classList.toggle('active', actor.quest === state.active);
      const { x, z } = figure.root.position;
      const { height } = figure.view;
      if (close) this.pin(tag.name, x, height + 0.15, z, camera, 'translate(-50%, -100%)');
      else this.pin(tag.name, x, -0.35, z, camera, 'translate(-50%, 0)');
      const tip = text && !tired ? this.project(x, height + (actor.attention ? 2.2 : close ? 0.25 : 0.5), z, camera) : null;
      // Gdy głowa chowa się za listą wypraw, a reszta postaci nie, dymek staje obok listy.
      if (tip && (this.shows(tip) || this.shows(this.project(x, height * 0.25, z, camera)))) speakers.push({ tag, id, x: tip.left, y: tip.top - (close ? 34 : 0), rank: actor.attention ? 0 : actor.quest === state.active ? 1 : 2 });
      else this.hush(tag);
    }
    this.speak(speakers, 1 - Math.exp((this.drawn - now) / GLIDE_MS));
    this.drawn = now;
  }

  /** Dymki czekają na siebie: najpierw wszystkie dostają tekst i rozmiar, potem dzielą się miejscem. */
  private speak(speakers: { tag: Tag; id: string; x: number; y: number; rank: number }[], pace: number): void {
    if (!speakers.length) return;
    for (const { tag } of speakers) tag.bubble.hidden = false;
    const wishes = speakers.map(({ tag, id, x, y, rank }): Wish => ({ id, x, y, rank, width: tag.bubble.offsetWidth, height: tag.bubble.offsetHeight, last: tag.shift }));
    const boxes = (nodes: Iterable<Element>): Box[] => [...nodes].map((node) => node.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
    const area = { left: MARGIN, top: MARGIN, width: Math.min(this.free.right, innerWidth) - 2 * MARGIN, height: innerHeight - 2 * MARGIN };
    const places = arrange(wishes, area, boxes(this.walls()), boxes([this.sign, ...[...this.tags.values()].map((tag) => tag.name)]));
    for (const [i, { tag, id, x, y }] of speakers.entries()) {
      const place = places.get(id);
      if (!place) {
        this.hush(tag);
        continue;
      }
      const { width, height } = wishes[i]!;
      const goal = { x: place.left + width / 2 - x, y: place.top + height - y };
      const shift = tag.shift ? { x: tag.shift.x + (goal.x - tag.shift.x) * pace, y: tag.shift.y + (goal.y - tag.shift.y) * pace } : goal;
      tag.shift = shift;
      tag.bubble.style.transform = `translate(${x + shift.x - width / 2}px, ${y + shift.y - height}px)`;
      // Ogonek zostaje przy tym, kto mówi, także gdy dymek odsunął się w bok.
      tag.bubble.style.setProperty('--tail', `${Math.max(14, Math.min(width / 2 - shift.x, width - 14)) - 5}px`);
      tag.bubble.classList.toggle('low', shift.y > height / 2);
    }
  }

  private hush(tag: Tag): void {
    tag.bubble.hidden = true;
    tag.shift = null;
  }

  private create(id: string, actor: Actor): Tag {
    const name = el('button', 'name', actor.name);
    name.type = 'button';
    name.tabIndex = -1;
    name.onclick = () => this.onPick(id);
    name.style.setProperty('--banner', bannerOf(actor));
    const tag: Tag = { name, bubble: el('div', 'bubble'), text: null, since: 0, shift: null };
    tag.bubble.style.setProperty('--banner', bannerOf(actor));
    this.tags.set(id, tag);
    this.root.append(name, tag.bubble);
    return tag;
  }

  /** Miejsce ze sceny w pikselach; null, gdy jest za kamerą. */
  private project(x: number, y: number, z: number, camera: THREE.Camera): Spot | null {
    point.set(x, y, z).project(camera);
    return point.z > 1 ? null : { left: ((point.x + 1) / 2) * innerWidth, top: ((1 - point.y) / 2) * innerHeight };
  }

  /** Lewy brzeg wolnego miejsca na tej wysokości: obok listy wypraw albo pod nią. */
  private from(top: number): number {
    return top < this.free.below + 12 ? this.free.left : 0;
  }

  private shows(spot: Spot | null): boolean {
    return !!spot && spot.top < innerHeight && spot.left >= this.from(spot.top) && spot.left <= this.free.right;
  }

  /** Zwraca false, gdy tego miejsca nie ma na ekranie. */
  private pin(node: HTMLElement, x: number, y: number, z: number, camera: THREE.Camera, anchor: string): boolean {
    const spot = this.project(x, y, z, camera);
    const { right } = this.free;
    node.hidden = !spot || spot.left < this.from(spot.top) || spot.left > right;
    if (!spot || node.hidden) return false;
    const half = node.offsetWidth / 2 + 6;
    const left = Math.max(this.from(spot.top) + half, Math.min(spot.left, right - half));
    node.style.transform = `translate(${left}px, ${spot.top}px) ${anchor}`;
    return spot.top > 0 && spot.top < innerHeight;
  }
}
