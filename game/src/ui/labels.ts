import * as THREE from 'three';
import type { Figure } from '../../../src/world/figure.ts';
import { type Actor, BANNERS } from '../../shared/protocol.ts';
import { el } from './dom.ts';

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
  private tags = new Map<string, Tag>();
  private onPick: (id: string) => void;

  constructor(onPick: (id: string) => void) {
    this.onPick = onPick;
  }

  update(figures: Map<string, Figure>, actors: Map<string, Actor>, couriers: Set<string>, nearest: string | null, camera: THREE.PerspectiveCamera): void {
    for (const [id, tag] of this.tags) {
      if (figures.has(id)) continue;
      tag.name.remove();
      tag.bubble.remove();
      this.tags.delete(id);
    }
    const now = performance.now();
    for (const [id, figure] of figures) {
      const actor = actors.get(id);
      if (!actor) continue;
      const tag = this.tags.get(id) ?? this.create(id, actor);
      const text = couriers.has(id) && !actor.attention ? 'Mam zwój dla Ciebie' : actor.bubble;
      if (text !== tag.text) {
        tag.text = text;
        tag.since = now;
        tag.bubble.textContent = text;
      }
      const tired = actor.status === 'idle' && !couriers.has(id) && now - tag.since > FAREWELL_MS;
      tag.bubble.classList.toggle('attention', actor.attention);
      tag.name.classList.toggle('near', nearest === id);
      const { x, z } = figure.root.position;
      this.pin(tag.name, x, -0.35, z, camera, 'translate(-50%, 0)');
      this.pin(tag.bubble, x, figure.view.height + (actor.attention ? 2.2 : 0.5), z, camera, 'translate(-50%, -100%)');
      tag.bubble.hidden ||= !text || tired;
    }
  }

  private create(id: string, actor: Actor): Tag {
    const name = el('button', 'name', actor.name);
    name.type = 'button';
    name.tabIndex = -1;
    name.onclick = () => this.onPick(id);
    name.style.setProperty('--banner', BANNERS[actor.color % BANNERS.length]!);
    const tag = { name, bubble: el('div', 'bubble'), text: null, since: 0 };
    this.tags.set(id, tag);
    this.root.append(name, tag.bubble);
    return tag;
  }

  private pin(node: HTMLElement, x: number, y: number, z: number, camera: THREE.Camera, anchor: string): void {
    point.set(x, y, z).project(camera);
    node.hidden = point.z > 1;
    node.style.transform = `translate(${((point.x + 1) / 2) * innerWidth}px, ${((1 - point.y) / 2) * innerHeight}px) ${anchor}`;
  }
}
