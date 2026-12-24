import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SPECIES_LABEL, type Species } from '../shared/protocol.ts';
import { buildCreature } from '../src/world/creatures/index.ts';
import type { Action } from '../src/world/creatures/rig.ts';

const SPECIES = Object.keys(SPECIES_LABEL) as Species[];
const ACTIONS: Action[] = ['idle', 'walk', 'hammer', 'slash', 'backhand', 'whirl', 'cast', 'summon', 'dash', 'fall'];

/** Postać, którą można prowadzić po świecie klatka po klatce. */
function stage(species: Species) {
  const view = buildCreature(species, 1);
  let t = 0;
  const step = (action: Action, speed = 0, dt = 1 / 60) => {
    view.root.position.z += speed * dt;
    view.animate(action, t, dt);
    view.root.updateMatrixWorld(true);
    t += dt;
  };
  const at = (bone: string) => view.root.getObjectByName(bone)!.getWorldPosition(new THREE.Vector3());
  return { view, step, at };
}

test('stopa, która stoi na ziemi, nie ślizga się: ani w chodzie, ani w biegu', () => {
  for (const speed of [1.5, 3, 6.2]) {
    const { step, at } = stage('knight');
    for (let i = 0; i < 120; i++) step('walk', speed);
    // Kostka stojącej stopy: 9% nogi nad ziemią, w skali rycerza.
    const ground = 0.98 * 0.09 * 1.52 + 0.004;
    let [planted, slid, last] = [0, 0, at('legL-foot')];
    for (let i = 0; i < 120; i++) {
      step('walk', speed);
      const now = at('legL-foot');
      // Najniżej, jak się da, w dwóch kolejnych klatkach: stopa niesie ciężar.
      if (now.y < ground && last.y < ground) {
        planted++;
        slid = Math.max(slid, Math.abs(now.z - last.z) * 60);
      }
      last = now;
    }
    assert.ok(planted > 10, `przy ${speed} stopa prawie nie dotyka ziemi (${planted})`);
    assert.ok(slid < speed * 0.25, `przy ${speed} stopa jedzie ${slid.toFixed(2)} na sekundę`);
  }
});

test('kolana i łokcie się zginają', () => {
  const { view, step } = stage('knight');
  let [knee, elbow] = [0, 0];
  for (let i = 0; i < 90; i++) {
    step('walk', 6.2);
    const bend = (name: string) => 2 * Math.acos(Math.min(1, Math.abs(view.root.getObjectByName(name)!.quaternion.w)));
    knee = Math.max(knee, bend('legL-shin'));
    elbow = Math.max(elbow, bend('foreL'));
  }
  assert.ok(knee > 1 && elbow > 0.8, `kolano ${knee.toFixed(2)}, łokieć ${elbow.toFixed(2)}`);
});

test('przejście z biegu w cios nie szarpie', () => {
  const { step, at } = stage('knight');
  for (let i = 0; i < 100; i++) step('walk', 6.2);
  let last = at('head');
  for (const action of ['slash', 'idle', 'walk', 'dash', 'hammer'] as const) for (let i = 0; i < 25; i++) {
    step(action);
    const now = at('head');
    // Tylko samo przejście: potem głowę niesie już zamach, a młot sam z siebie rusza nią o 0.17 na klatkę.
    if (i < 10) assert.ok(now.distanceTo(last) < 0.16, `${action}: głowa skoczyła o ${now.distanceTo(last).toFixed(2)}`);
    last = now;
  }
});

test('peleryna zostaje w tyle za biegnącym, a na postoju wisi', () => {
  const { view, step } = stage('knight');
  const hem = () => {
    const mesh = view.root.children.find((o) => o instanceof THREE.SkinnedMesh) as THREE.SkinnedMesh;
    const bone = mesh.skeleton.bones.at(-2)!;
    return -bone.position.z;
  };
  /** Średnia z dwóch sekund, bo peleryna łopocze, a krok zaczyna się w losowej chwili. */
  const usual = (action: Action, speed?: number) => {
    let sum = 0;
    for (let i = 0; i < 120; i++) {
      step(action, speed);
      sum += hem();
    }
    return sum / 120;
  };
  for (let i = 0; i < 180; i++) step('idle');
  const still = usual('idle');
  for (let i = 0; i < 120; i++) step('walk', 6.2);
  const running = usual('walk', 6.2);
  assert.ok(still < 0.6, `na postoju odstaje o ${still.toFixed(2)}`);
  assert.ok(running > still + 0.25, `w biegu odstaje o ${running.toFixed(2)}, a na postoju o ${still.toFixed(2)}`);
});

for (const species of SPECIES) {
  test(`${SPECIES_LABEL[species]}: znosi każdy ruch, rwane klatki, trafienia i przeniesienie w inne miejsce`, () => {
    const { view, step } = stage(species);
    ACTIONS.forEach((action, n) => {
      for (let i = 0; i < 24; i++) {
        if (i === 5) view.jolt!(new THREE.Vector3(20, 0, -12));
        if (i === 9) view.root.position.set(n * 7, 0, -n * 5);
        view.root.rotation.y += 0.3;
        step(action, 6, [1 / 144, 1 / 60, 0.1, 0][i % 4]);
      }
    });
    view.root.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite), `NaN w ${o.name}`));
    const size = new THREE.Box3().setFromObject(view.root).getSize(new THREE.Vector3());
    assert.ok(Math.max(size.x, size.y, size.z) < 9, `rozciągnięta do ${size.toArray().map((n) => n.toFixed(1))}`);
  });
}
