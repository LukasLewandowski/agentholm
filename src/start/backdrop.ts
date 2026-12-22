import * as THREE from 'three';
import type { LocationId, Species } from '../../shared/protocol.ts';
import { ModelLibrary } from '../world/models.ts';
import { Stage } from '../world/stage.ts';
import { Village } from '../world/village.ts';

export type View = 'watch' | 'play';

/** Pierwszy kadr każdego trybu, więc wejście wygląda jak ciąg dalszy, a nie jak nowa strona. */
const VIEWS: Record<View, { eye: THREE.Vector3; target: THREE.Vector3 }> = {
  watch: { eye: new THREE.Vector3(5, 21.5, 53), target: new THREE.Vector3(0, 4.5, 0) },
  play: { eye: new THREE.Vector3(3.5, 15, 35.5), target: new THREE.Vector3(1.5, 2, 8.5) },
};

const CAST: [species: Species, location: LocationId][] = [
  ['smith', 'forge'], ['lich', 'library'], ['demon', 'arena'], ['archangel', 'tavern'], ['treant', 'tavern'], ['golem', 'tavern'], ['eye', 'tavern'],
];

/** Żywa osada za wyborem trybu. Zwraca funkcję, która kieruje kamerę. */
export async function createBackdrop(canvas: HTMLCanvasElement): Promise<(view: View) => void> {
  const stage = new Stage(canvas);
  const models = await ModelLibrary.load();
  const village = new Village(stage, models);
  stage.controls.enabled = false;
  CAST.forEach(([species, location], color) => village.upsert({
    id: species, kind: ['treant', 'golem', 'eye'].includes(species) ? 'unit' : 'hero', name: '', species, color, location,
    status: location === 'tavern' ? 'idle' : 'working', attention: false,
  }, true));

  // Rycerz i mag stoją tam, gdzie zaczyna się gra.
  const party = [{ view: models.creature('knight', 1), x: 1.5, z: 8.5 }, { view: models.creature('mage', 2), x: 3.8, z: 8.9 }];
  for (const { view, x, z } of party) {
    view.root.position.set(x, 0, z);
    view.root.rotation.y = Math.PI;
    stage.scene.add(view.root);
  }

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let goal = VIEWS.watch;
  const eye = goal.eye.clone();
  const target = goal.target.clone();
  const timer = new THREE.Timer();
  timer.connect(document);
  stage.renderer.setAnimationLoop(() => {
    timer.update();
    const dt = THREE.MathUtils.clamp(timer.getDelta(), 0, 0.1);
    const t = timer.getElapsed();
    const pace = calm ? 1 : 1 - Math.exp(-2.2 * dt);
    eye.lerp(goal.eye, pace);
    target.lerp(goal.target, pace);
    stage.controls.target.copy(target);
    stage.camera.position.copy(eye);
    if (!calm) stage.camera.position.x += Math.sin(t * 0.12) * 2.5;
    village.update(dt, t);
    for (const { view } of party) view.animate('idle', t, dt);
    stage.render();
  });
  return (view) => { goal = VIEWS[view]; };
}
