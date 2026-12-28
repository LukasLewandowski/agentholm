import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { along, helmet, stoop, turn } from '../src/view.ts';

/** Patrzy w stronę -Z, jak rycerz na początku gry, więc prawa strona to +X. */
const ahead = { yaw: Math.PI, pitch: 0 };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} zamiast ${expected}`);

test('widok z oczu: ruch w prawo obraca w prawo, a w górę podnosi wzrok', () => {
  const right = along(turn(ahead, Math.PI / 2, 0, helmet(60)));
  near(right.x, 1);
  near(right.z, 0);
  const up = along(turn(ahead, 0, Math.PI / 6, helmet(60)));
  near(up.y, 0.5);
  assert.ok(up.z < 0, 'nadal patrzy przed siebie');
});

test('widok z oczu: wzrok nie przewraca się przez głowę ani nie zagląda do hełmu', () => {
  const top = turn(ahead, 0, 99, helmet(60)).pitch;
  near(top, Math.PI / 3);
  assert.ok(turn(ahead, 0, 99, helmet(100)).pitch < top, 'szerszy kadr zatrzymuje się niżej');
  const bottom = turn(ahead, 0, -99, helmet(60)).pitch;
  assert.ok(bottom < -1 && bottom > -Math.PI / 2);
});

test('widok z oczu: przy strzałkach wzrok opada na bliskiego wroga z przodu, ale horyzont zostaje w kadrze', () => {
  const near = stoop(ahead.yaw, new THREE.Vector3(0, 0, -2));
  const far = stoop(ahead.yaw, new THREE.Vector3(0, 0, -4));
  assert.ok(near < far && far < 0, 'im bliżej, tym niżej');
  assert.ok(near > -Math.PI / 6, 'horyzont mieści się w kadrze o wysokości 60 stopni');
  assert.equal(stoop(ahead.yaw, new THREE.Vector3(0, 0, 2)), 0, 'za tym, kto stoi z tyłu, wzrok nie idzie');
});
