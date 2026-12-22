import * as THREE from 'three';
import { BANNERS } from '../shared/protocol.ts';
import type { Figure } from './world/figure.ts';

const point = new THREE.Vector3();

/** Tabliczki z imionami nad postaciami, rzutowane z 3D na ekran. */
export class Labels {
  readonly root = document.createElement('div');
  private nodes = new Map<string, HTMLSpanElement>();

  constructor() {
    this.root.className = 'labels';
    this.root.ariaHidden = 'true';
  }

  update(figures: Map<string, Figure>, camera: THREE.PerspectiveCamera): void {
    for (const [id, node] of this.nodes) {
      if (figures.has(id)) continue;
      node.remove();
      this.nodes.delete(id);
    }
    for (const [id, figure] of figures) {
      let node = this.nodes.get(id);
      if (!node) {
        node = document.createElement('span');
        node.style.setProperty('--banner', BANNERS[figure.agent.color % BANNERS.length]!);
        this.nodes.set(id, node);
        this.root.append(node);
      }
      if (node.textContent !== figure.agent.name) node.textContent = figure.agent.name;
      point.copy(figure.root.position).setY(-0.35).project(camera);
      node.hidden = point.z > 1;
      node.style.transform = `translate(${((point.x + 1) / 2) * innerWidth}px, ${((1 - point.y) / 2) * innerHeight}px) translate(-50%, 0)`;
    }
  }
}
