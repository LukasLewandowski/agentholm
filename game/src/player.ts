import * as THREE from 'three';
import type { CreatureView } from '../../src/world/creatures/rig.ts';
import { angleDelta, keepClear } from '../../src/world/layout.ts';

const SPEED = 7.2;
const MOVES: Record<string, [x: number, z: number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

/** Bohater, którym chodzisz. Kierunki liczą się od strony kamery. */
export class Player {
  readonly root = new THREE.Group();
  private view: CreatureView;
  private held = new Set<string>();
  private heading = Math.PI;

  constructor(view: CreatureView, start: THREE.Vector3) {
    this.view = view;
    this.root.add(view.root);
    this.root.position.copy(start);
    addEventListener('keyup', (e) => this.held.delete(e.code));
    // Puszczenia klawisza w innym oknie nie widać, więc po powrocie bohater szedłby sam.
    addEventListener('blur', () => this.held.clear());
  }

  /** Zwraca true, gdy klawisz służy do chodzenia. */
  press(code: string): boolean {
    if (!MOVES[code]) return false;
    this.held.add(code);
    return true;
  }

  halt(): void {
    this.held.clear();
  }

  update(dt: number, t: number, camera: THREE.Camera): void {
    let [x, z] = [0, 0];
    for (const code of this.held) {
      x += MOVES[code]![0];
      z += MOVES[code]![1];
    }
    const moving = x !== 0 || z !== 0;
    if (moving) {
      const { position } = this.root;
      const yaw = Math.atan2(camera.position.x - position.x, camera.position.z - position.z);
      const to = Math.atan2(x, z) + yaw;
      position.set(position.x + Math.sin(to) * SPEED * dt, 0, position.z + Math.cos(to) * SPEED * dt);
      keepClear(position);
      this.heading += angleDelta(this.heading, to) * (1 - Math.exp(-12 * dt));
    }
    this.view.root.rotation.y = this.heading;
    this.view.animate(moving ? 'walk' : 'idle', t, dt);
  }
}
