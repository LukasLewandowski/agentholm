import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { rng } from '../../src/world/noise.ts';
import { BREEDS, Battle, type BattleEvent, type Fighter, type Foe, musterWave } from '../src/battle.ts';

const STEP = 1 / 60;

function arena(seed = 1) {
  const events: BattleEvent[] = [];
  const battle = new Battle((event) => events.push(event), rng(seed));
  const fighter: Fighter = { position: new THREE.Vector3(0, 0, 9), heading: 0, untouchable: false };
  const run = (seconds: number, each: () => void = () => {}) => {
    for (let t = 0; t < seconds; t += STEP) {
      each();
      battle.update(STEP, fighter);
    }
  };
  const face = (foe: Foe) => { fighter.heading = Math.atan2(foe.at.x - fighter.position.x, foe.at.z - fighter.position.z); };
  return { battle, events, fighter, run, face, of: <T extends BattleEvent['type']>(type: T) => events.filter((e) => e.type === type) as Extract<BattleEvent, { type: T }>[] };
}

test('fale rosną, nowy gatunek pokazuje się w swojej fali, a co piąta ma smoka', () => {
  const cost = (wave: number) => musterWave(wave, rng(wave)).reduce((sum, kind) => sum + BREEDS[kind].cost, 0);
  assert.ok(cost(1) < cost(4) && cost(4) < cost(9));
  for (const [kind, { from }] of Object.entries(BREEDS)) {
    if (from > 1) assert.ok(musterWave(from, rng(3)).includes(kind as keyof typeof BREEDS), `${kind} w fali ${from}`);
    for (let wave = 1; wave < from; wave++) assert.ok(!musterWave(wave, rng(5)).includes(kind as keyof typeof BREEDS), `${kind} za wcześnie, w fali ${wave}`);
  }
  assert.ok(musterWave(10, rng(2)).includes('dragon'));
});

test('kto stoi w miejscu, obrywa dopiero po zapowiedzi ciosu i w końcu pada', () => {
  const { battle, run, of, events } = arena();
  battle.begin();
  run(60);
  const first = events.findIndex((e) => e.type === 'hurt');
  assert.ok(first > 0 && events.slice(0, first).some((e) => e.type === 'wind'), 'cios bez zapowiedzi');
  assert.equal(of('fallen').length, 1);
  assert.equal(battle.active, false);
  assert.equal(battle.health, 0);
  assert.deepEqual(battle.orbs, []);
});

test('unik przepuszcza cios bez utraty zdrowia', () => {
  const { battle, fighter, run, of } = arena();
  fighter.untouchable = true;
  battle.begin();
  run(12);
  assert.equal(battle.health, 100);
  assert.equal(of('hurt').length, 0);
  assert.ok(of('dodge').length > 0);
});

test('kto bije, czyści falę, odzyskuje zdrowie i dostaje następną', () => {
  const { battle, fighter, run, face, of } = arena();
  battle.talents = { blade: 5, guard: 5, flame: 2, thunder: 3 };
  battle.begin();
  assert.equal(battle.health, 200);
  let next = 0;
  run(45, () => {
    const foe = battle.nearest(fighter.position, 3);
    next -= STEP;
    if (!foe || next > 0) return;
    face(foe);
    next = 0.3;
    battle.blow(fighter, { kind: 'cut', force: 1 });
  });
  assert.ok(of('cleared').length >= 1, `powalonych: ${battle.kills}`);
  assert.equal(of('wave').length, of('cleared').length + 1);
  assert.ok(of('hit').some((e) => e.blow === 'flame'));
  assert.ok(of('thunder').length > 0);
});

test('kto stoi w kącie między tablicą a palisadą, też doczeka się końca fali', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { battle, fighter, run, face, of } = arena(seed);
    battle.talents = { blade: 5, guard: 5 };
    fighter.position.set(-2.87, 0, 12.01);
    battle.begin();
    let next = 0;
    run(40, () => {
      const foe = battle.nearest(fighter.position, 3);
      next -= STEP;
      if (!foe || next > 0) return;
      face(foe);
      next = 0.3;
      battle.blow(fighter, { kind: 'heavy', force: 1.9 });
    });
    const stuck = battle.foes.map((f) => `${f.kind} ${f.state} (${f.at.x.toFixed(1)}, ${f.at.z.toFixed(1)})`);
    assert.ok(of('cleared').length > 0, `ziarno ${seed}: fala trwa bez końca, zostali: ${stuck}`);
  }
});

test('wróg wychodzi z ziemi tam, skąd ma do rycerza prostą drogę', () => {
  for (const [x, z] of [[8.6, 15.8], [-2.9, 12], [0, 9], [-8.8, 12.1]] as const) {
    const { battle, fighter, run, of } = arena(x + z);
    fighter.position.set(x, 0, z);
    fighter.untouchable = true;
    battle.begin();
    run(2.3);
    const spawned = of('spawn');
    assert.ok(spawned.length > 0);
    run(4.5);
    for (const { foe } of spawned) assert.ok(foe.at.distanceTo(fighter.position) < BREEDS[foe.kind].reach + 1, `rycerz (${x}, ${z}), ${foe.kind} utknął (${foe.at.x.toFixed(1)}, ${foe.at.z.toFixed(1)})`);
  }
});

test('cios trafia tylko to, co jest przed rycerzem, a wir wszystko dookoła', () => {
  const { battle, fighter, run, of } = arena();
  battle.begin();
  run(2.4);
  const foe = battle.foes.find((f) => f.state !== 'rise')!;
  foe.at.copy(fighter.position).add(new THREE.Vector3(0, 0, -2));
  const only = () => { battle.foes = [foe]; };
  only();
  assert.equal(battle.blow(fighter, { kind: 'cut', force: 1 }), 0);
  assert.equal(battle.blow(fighter, { kind: 'whirl', force: 1 }), 1);
  fighter.heading = Math.PI;
  foe.at.copy(fighter.position).add(new THREE.Vector3(0, 0, -2));
  assert.equal(battle.blow(fighter, { kind: 'cut', force: 1 }), 1);
  assert.equal(of('hit').length, 2);
});

test('psotnicy nikogo nie ranią, a zielone testy zmiatają ich piorunem', () => {
  const { battle, fighter, run, of } = arena();
  battle.setRaid(3);
  run(40);
  assert.equal(battle.foes.length, 3);
  assert.equal(of('hurt').length + of('wind').length, 0);
  assert.equal(battle.health, 100);
  battle.banish();
  assert.equal(of('thunder').length, 3);
  run(2);
  assert.deepEqual(battle.foes, []);
  assert.equal(battle.kills, 0, 'psotnicy nie liczą się do wyniku próby');
  assert.ok(fighter.position.z === 9);
});

test('koniec próby czyści pole, ale psotników zostawia', () => {
  const { battle, run } = arena();
  battle.setRaid(2);
  run(12);
  battle.begin();
  run(4);
  battle.end();
  run(1);
  assert.equal(battle.foes.length, 2);
  assert.ok(battle.foes.every((f) => f.raider));
});
