import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { ModelLibrary } from '../../src/world/models.ts';
import type { Particles } from '../../src/world/particles.ts';
import { Player } from '../src/player.ts';

// Rycerz słucha puszczania klawiszy w oknie przeglądarki, którego tu nie ma.
globalThis.addEventListener ??= () => {};

const STEP = 1 / 60;

/** Rycerz na pustym placu, tyłem do kamery, która idzie za nim, więc jego prawa strona to +X. */
function knight() {
  const view = { root: new THREE.Group(), animate() {}, rush() {} };
  const start = new THREE.Vector3(-7, 0, -12);
  const player = new Player({ creature: () => view } as unknown as ModelLibrary, start);
  const camera = new THREE.PerspectiveCamera();
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += STEP) {
      camera.position.copy(player.position).add(new THREE.Vector3(0, 8, 17));
      player.update(STEP, t, camera, {} as Particles);
    }
  };
  run(STEP);
  const moved = () => player.position.clone().sub(start);
  return { player, camera, run, moved };
}

test('strzałka w bok obraca w miejscu, a D nadal prowadzi w bok', () => {
  const turning = knight();
  assert.ok(turning.player.press('ArrowRight'));
  turning.run(0.3);
  assert.equal(turning.player.turning, 1);
  assert.equal(turning.moved().length(), 0);

  const walking = knight();
  walking.player.press('KeyD');
  walking.run(0.3);
  assert.equal(walking.player.turning, 0);
  assert.ok(walking.moved().x > 1 && Math.abs(walking.moved().z) < 0.01);
});

test('strzałka w górę prowadzi tam, dokąd rycerz już się obrócił, zanim dogoni go kamera', () => {
  const { player, run, moved } = knight();
  player.veer = Math.PI / 2;
  run(0.6);
  assert.ok(Math.abs(player.heading - Math.PI / 2) < 0.01, 'ćwierć obrotu w prawo od -Z to +X');
  assert.equal(moved().length(), 0);
  player.press('ArrowUp');
  run(0.3);
  assert.ok(moved().x > 1 && Math.abs(moved().z) < 0.01);
});

test('zza pleców cios sam obraca rycerza ku wrogowi z boku, a z oczu nie, bo wroga nie widać', () => {
  const fight = (helmet: number) => {
    const { player, run } = knight();
    player.gaze = Math.PI;
    player.inhabit(helmet);
    player.aim = () => player.position.clone().add(new THREE.Vector3(2, 0, 0));
    player.attack();
    run(0.2);
    const struck = player.heading;
    run(0.6);
    return { struck, after: player.heading };
  };
  const behind = fight(0);
  assert.ok(Math.abs(behind.struck - Math.PI / 2) < 0.1, 'ćwierć obrotu w prawo, od -Z do +X');
  assert.ok(Math.abs(behind.after - Math.PI) < 0.01, 'po ciosie znowu stoi plecami do kamery');
  assert.ok(Math.abs(fight(1).struck - Math.PI) < 0.01);
});

test('Shift ze strzałką w bok odskakuje w bok, a widok w tym czasie stoi', () => {
  const { player, camera, run, moved } = knight();
  player.press('ArrowLeft');
  player.evade(camera);
  assert.equal(player.turning, 0);
  run(0.15);
  assert.ok(moved().x < -2 && Math.abs(moved().z) < 0.01);
  run(0.1);
  assert.equal(player.turning, -1, 'po uniku trzymana strzałka znowu obraca');
});
