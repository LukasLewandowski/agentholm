import * as THREE from 'three';
import type { LocationId, Species } from '../../shared/protocol.ts';
import { ModelLibrary } from '../world/models.ts';
import { Stage } from '../world/stage.ts';
import { Village } from '../world/village.ts';

export type View = 'watch' | 'play';

/** Pierwszy kadr każdego trybu, więc wejście wygląda jak ciąg dalszy, a nie jak nowa strona. `blur` rozmywa to, co za postaciami. */
const VIEWS: Record<View, { eye: THREE.Vector3; target: THREE.Vector3; fov: number; blur: number }> = {
  watch: { eye: new THREE.Vector3(5, 21.5, 53), target: new THREE.Vector3(0, 4.5, 0), fov: 31, blur: 0 },
  play: { eye: new THREE.Vector3(3.8, 8.6, 27.9), target: new THREE.Vector3(2.6, 1.7, 10.4), fov: 38, blur: 0.9 },
};

const CAST: [species: Species, location: LocationId][] = [
  ['smith', 'forge'], ['lich', 'library'], ['demon', 'arena'], ['archangel', 'tavern'], ['treant', 'tavern'], ['golem', 'tavern'], ['eye', 'tavern'],
];

/** Żywy obóz za wyborem trybu. Zwraca funkcję, która kieruje kamerę. */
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
  const party = [{ view: models.creature('knight', 1), x: 2.6, z: 10.4 }, { view: models.creature('mage', 2), x: 5.3, z: 9.5 }];
  for (const { view, x, z } of party) {
    view.root.position.set(x, 0, z);
    view.root.rotation.y = Math.PI;
    stage.scene.add(view.root);
  }

  let goal = VIEWS.watch;
  const eye = goal.eye.clone();
  const target = goal.target.clone();
  let { fov, blur } = goal;
  stage.loop((dt, t) => {
    const pace = stage.lively ? 1 - Math.exp(-2.2 * dt) : 1;
    eye.lerp(goal.eye, pace);
    target.lerp(goal.target, pace);
    if (Math.abs(goal.fov - fov) > 0.01) stage.setFov((fov += (goal.fov - fov) * pace));
    blur += (goal.blur - blur) * pace;
    stage.pipeline.bokeh.focus = eye.distanceTo(target) + 2;
    stage.pipeline.bokeh.aperture = stage.quality.lens ? blur : 0;
    stage.controls.target.copy(target);
    stage.camera.position.copy(eye);
    if (stage.lively) stage.camera.position.x += Math.sin(t * 0.12) * 2.5;
    village.update(dt, t);
    for (const { view } of party) view.animate('idle', t, dt);
  });
  return (view) => { goal = VIEWS[view]; };
}
