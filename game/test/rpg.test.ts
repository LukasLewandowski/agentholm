import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promise } from '../src/ui/finish.ts';
import { RELICS, TALENTS, canLearn, growthOf, levelOf, newHero, pickRelic, rankOf, rarityFor, rarityLeft, talentPoints, xpForLevel } from '../shared/rpg.ts';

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

test('koniec wyprawy obiecuje relikt, który gracz naprawdę dostanie', () => {
  const all = (...rarities: string[]) => Object.keys(RELICS).filter((id) => rarities.includes(RELICS[id]!.rarity));
  for (const owned of [[], all('epic'), all('epic', 'rare'), all('common', 'rare', 'epic')]) {
    for (const xp of [0, 120, 300, 900]) {
      const given = pickRelic(owned, rarityFor(xp), 0.5);
      assert.equal(rarityLeft(owned, rarityFor(xp)), given && RELICS[given]!.rarity);
    }
  }
  assert.match(promise(300, []), /jeszcze \d+ i relikt \(epicki\)\.$/);
  assert.match(promise(300, all('epic')), /relikt \(rzadki\)/);
  assert.match(promise(300, all('common', 'rare', 'epic')), /Wszystkie relikty, na które stać tę wyprawę, już masz\.$/);
  assert.match(promise(0, all('common')), /doświadczenia, o ile/);
});
