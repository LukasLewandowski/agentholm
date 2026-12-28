import assert from 'node:assert/strict';
import { test } from 'node:test';
import { along, turn } from '../src/eyes.ts';

/** Patrzy w stronę -Z, jak rycerz na początku gry, więc prawa strona to +X. */
const ahead = { yaw: Math.PI, pitch: 0 };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} zamiast ${expected}`);

test('widok z oczu: ruch w prawo obraca w prawo, a w górę podnosi wzrok', () => {
  const right = along(turn(ahead, Math.PI / 2, 0, 60));
  near(right.x, 1);
  near(right.z, 0);
  const up = along(turn(ahead, 0, Math.PI / 6, 60));
  near(up.y, 0.5);
  assert.ok(up.z < 0, 'nadal patrzy przed siebie');
});

test('widok z oczu: wzrok nie przewraca się przez głowę ani nie zagląda do hełmu', () => {
  const top = turn(ahead, 0, 99, 60).pitch;
  near(top, Math.PI / 3);
  assert.ok(turn(ahead, 0, 99, 100).pitch < top, 'szerszy kadr zatrzymuje się niżej');
  const bottom = turn(ahead, 0, -99, 60).pitch;
  assert.ok(bottom < -1 && bottom > -Math.PI / 2);
});
