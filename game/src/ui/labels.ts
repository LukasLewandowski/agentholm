import * as THREE from 'three';
import { tr } from '../../../shared/lang.ts';
import type { Figure } from '../../../src/world/figure.ts';
import type { Actor } from '../../shared/protocol.ts';
import type { ViewName } from '../prefs.ts';
import { type State, backgroundOf, bannerOf, scrollOf } from '../state.ts';
import { el, write } from './dom.ts';

const point = new THREE.Vector3();
/** Tyle wisi dymek postaci, która skończyła. Pracującym wisi cały czas. */
const FAREWELL_MS = 12_000;

interface Tag {
  name: HTMLButtonElement;
  bubble: HTMLDivElement;
  text: string | null;
  since: number;
}

/** Imię pod postacią i dymek nad głową, rzutowane z 3D na ekran. */
export class Labels {
  readonly root = el('div', 'labels');
  /** W bliskich widokach nogi rozmówcy są często poza kadrem, więc imię wisi nad głową. */
  view: ViewName = 'above';
  private tags = new Map<string, Tag>();
  private sign = el('div', 'sign');
  private onPick: (id: string) => void;
  /** Wolny środek ekranu: podpisy nie wchodzą pod wyprawy po lewej ani pod otwartą rozmowę po prawej. */
  private free = { left: 0, below: 0, right: Infinity };

  constructor(onPick: (id: string) => void) {
    this.onPick = onPick;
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
      if (!text || tired) tag.bubble.hidden = true;
      else this.pin(tag.bubble, x, height + (actor.attention ? 2.2 : close ? 0.25 : 0.5), z, camera, close ? 'translate(-50%, calc(-100% - 34px))' : 'translate(-50%, -100%)');
    }
  }

  private create(id: string, actor: Actor): Tag {
    const name = el('button', 'name', actor.name);
    name.type = 'button';
    name.tabIndex = -1;
    name.onclick = () => this.onPick(id);
    name.style.setProperty('--banner', bannerOf(actor));
    const tag = { name, bubble: el('div', 'bubble'), text: null, since: 0 };
    this.tags.set(id, tag);
    this.root.append(name, tag.bubble);
    return tag;
  }

  /** Zwraca false, gdy tego miejsca nie ma na ekranie. */
  private pin(node: HTMLElement, x: number, y: number, z: number, camera: THREE.Camera, anchor: string): boolean {
    point.set(x, y, z).project(camera);
    const top = ((1 - point.y) / 2) * innerHeight;
    let left = ((point.x + 1) / 2) * innerWidth;
    const { free } = this;
    const from = top < free.below + 12 ? free.left : 0;
    node.hidden = point.z > 1 || left < from || left > free.right;
    if (node.hidden) return false;
    const half = node.offsetWidth / 2 + 6;
    left = Math.max(from + half, Math.min(left, free.right - half));
    node.style.transform = `translate(${left}px, ${top}px) ${anchor}`;
    return top > 0 && top < innerHeight;
  }
}
