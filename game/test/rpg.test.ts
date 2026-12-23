import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RELICS, TALENTS, canLearn, growthOf, levelOf, newHero, pickRelic, rankOf, rarityFor, talentPoints, xpForLevel } from '../shared/rpg.ts';

test('poziomy: pasek zaczyna od zera i każdy następny wymaga więcej', () => {
  assert.deepEqual(levelOf(0), { level: 1, into: 0, needed: 120 });
  assert.deepEqual(levelOf(119).level, 1);
  assert.deepEqual(levelOf(120), { level: 2, into: 0, needed: xpForLevel(2) });
  for (let level = 1; level < 60; level++) assert.ok(xpForLevel(level + 1) > xpForLevel(level));
  assert.deepEqual([rankOf(1), rankOf(4), rankOf(99)], ['Przybysz', 'Giermek', 'Legenda Agentholm']);
});

test('punkt talentu za poziom, a zaawansowane talenty dopiero później', () => {
  const hero = newHero();
  assert.equal(canLearn(hero, 'blade'), false);
  hero.xp = xpForLevel(1) + xpForLevel(2);
  assert.equal(talentPoints(hero), 2);
  assert.deepEqual([canLearn(hero, 'whirl'), canLearn(hero, 'thunder')], [true, false]);
  hero.talents = { blade: 2 };
  assert.equal(canLearn(hero, 'blade'), false, 'punkty wydane');
  hero.xp = 1e6;
  hero.talents = { blade: TALENTS.blade.max };
  assert.equal(canLearn(hero, 'blade'), false, 'talent rozwinięty do końca');
});

test('relikty: rzadkość rośnie z pracą, nic się nie powtarza, a na końcu nie ma czego dać', () => {
  assert.deepEqual([rarityFor(0), rarityFor(120), rarityFor(300), rarityFor(900)], ['common', 'rare', 'epic', 'legendary']);
  const owned: string[] = [];
  for (let id = pickRelic(owned, 'legendary', 0.99); id; id = pickRelic(owned, 'legendary', 0.99)) owned.push(id);
  assert.deepEqual(owned.toSorted(), Object.keys(RELICS).toSorted());
  assert.equal(RELICS[owned[0]!]!.rarity, 'legendary');
  assert.equal(RELICS[pickRelic([], 'common', 0)!]!.rarity, 'common');
});

test('obóz rośnie od ukończonej pracy', () => {
  const hero = newHero();
  assert.deepEqual(growthOf(hero), { forge: 0, arena: 0, portal: 0, library: 0, tavern: 0 });
  Object.assign(hero.tally, { commit: 12, tests: 30, mended: 20, pr: 1 });
  assert.deepEqual(growthOf(hero), { forge: 2, arena: 3, portal: 1, library: 0, tavern: 0 });
});
