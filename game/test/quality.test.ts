import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUALITIES, QUALITY, type Quality } from '../../src/world/render/quality.ts';
import { KNOBS } from '../src/ui/menu.ts';

test('każdy poziom grafiki da się pokazać w menu bez zaokrąglania', () => {
  for (const level of QUALITIES) for (const { key, steps } of KNOBS) assert.ok(steps.some(([value]) => value === QUALITY[level][key]), `${level}: ${key} = ${QUALITY[level][key]}`);
});

test('wyższy poziom niczego nie pogarsza', () => {
  for (const [i, level] of QUALITIES.entries()) {
    if (!i) continue;
    const [lower, higher] = [QUALITY[QUALITIES[i - 1]!], QUALITY[level]];
    for (const key of Object.keys(higher) as (keyof Quality)[]) assert.ok(Number(higher[key]) >= Number(lower[key]), `${level}: ${key}`);
  }
});
