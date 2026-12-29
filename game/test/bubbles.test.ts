import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Box, type Wish, arrange, overlap } from '../src/ui/bubbles.ts';

const AREA: Box = { left: 8, top: 8, width: 1264, height: 704 };
const wish = (id: string, x: number, y: number, more: Partial<Wish> = {}): Wish => ({ id, x, y, width: 200, height: 48, rank: 1, last: null, ...more });

function readable(placed: Map<string, Box>, walls: Box[] = []): void {
  const boxes = [...placed];
  for (const [i, [id, box]] of boxes.entries()) {
    assert.ok(box.left >= AREA.left && box.top >= AREA.top && box.left + box.width <= AREA.left + AREA.width && box.top + box.height <= AREA.top + AREA.height, `${id} wystaje poza ekran`);
    for (const wall of walls) assert.ok(!overlap(box, wall), `${id} leży pod panelem`);
    for (const [other, its] of boxes.slice(i + 1)) assert.ok(!overlap(box, its), `${id} i ${other} leżą na sobie`);
  }
}

test('dymek, któremu nic nie przeszkadza, wisi nad głową', () => {
  assert.deepEqual(arrange([wish('a', 600, 300)], AREA, []).get('a'), { left: 500, top: 252, width: 200, height: 48 });
});

test('trzej w tym samym miejscu mówią naraz i każdego da się przeczytać', () => {
  const placed = arrange([wish('a', 600, 300), wish('b', 600, 300), wish('c', 610, 304)], AREA, []);
  assert.equal(placed.size, 3);
  readable(placed);
});

test('przy krawędzi i pod listą wypraw dymki wychodzą na wolne miejsce', () => {
  const hud = { left: 16, top: 16, width: 304, height: 400 };
  const placed = arrange([wish('a', 40, 440), wish('b', 60, 450), wish('c', 330, 200), wish('d', 640, 20)], AREA, [hud]);
  assert.equal(placed.size, 4);
  readable(placed, [hud]);
});

test('gdy nie ma miejsca, zostaje prośba o zgodę, a nie stos', () => {
  const crowd = Array.from({ length: 60 }, (_, i) => wish(String(i), 600 + (i % 3), 300));
  const placed = arrange([...crowd, wish('prośba', 600, 300, { rank: 0 })], AREA, []);
  assert.ok(placed.size < 61);
  assert.deepEqual(placed.get('prośba'), { left: 500, top: 252, width: 200, height: 48 });
  readable(placed);
});

test('dymek omija cudze imię, a gdy obok jest ciasno, woli je zasłonić niż zniknąć', () => {
  const name = { left: 560, top: 280, width: 100, height: 22 };
  const aside = arrange([wish('a', 600, 300)], AREA, [], [name]).get('a')!;
  assert.ok(!overlap(aside, name) && Math.abs(aside.top - 252) < 40, 'krok w górę wystarczy');
  const cell = [{ left: 0, top: 0, width: 1280, height: 245 }, { left: 0, top: 310, width: 1280, height: 400 }];
  assert.ok(overlap(arrange([wish('a', 600, 300)], { ...AREA, left: 480, width: 240 }, cell, [name]).get('a')!, name));
});

test('drgnięcie postaci nie przerzuca dymka na drugą stronę', () => {
  const wall = { left: 500, top: 8, width: 200, height: 500 };
  const at = (x: number, last: Wish['last']) => arrange([wish('a', x, 320, { last })], AREA, [wall]).get('a')!.left;
  assert.equal(at(596, null), 294, 'bliżej w lewo');
  assert.equal(at(604, null), 706, 'bliżej w prawo');
  assert.equal(at(604, { x: 294 - 496, y: 0 }), 294, 'ale kto już wisi po lewej, zostaje');
});
