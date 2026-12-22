import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { type AgentState, type LocationId, SPECIES_LABEL, type Species } from '../shared/protocol.ts';
import { buildCreature } from '../src/world/creatures/index.ts';
import type { Action } from '../src/world/creatures/rig.ts';
import { ModelLibrary } from '../src/world/models.ts';
import type { Figure } from '../src/world/figure.ts';
import { keepClear } from '../src/world/layout.ts';
import type { Stage } from '../src/world/stage.ts';
import { Village } from '../src/world/village.ts';

// Teren maluje mapę dróg na płótnie 2D. W Node wystarczy atrapa, bo test nie patrzy na kolory.
const nothing: unknown = new Proxy(() => {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : nothing), apply: () => nothing, set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => nothing }) } });

const SPECIES = Object.keys(SPECIES_LABEL) as Species[];

/** Świat bez karty graficznej: Village potrzebuje tylko sceny, kamery i wysokości płótna. */
function world() {
  const scene = new THREE.Scene();
  const stage = { scene, camera: new THREE.PerspectiveCamera(), renderer: { domElement: { height: 900 } } } as unknown as Stage;
  const village = new Village(stage, new ModelLibrary());
  let t = 0;
  const run = (seconds: number, each?: () => void) => {
    for (const end = t + seconds; t < end; t += 1 / 30) {
      village.update(1 / 30, t);
      each?.();
    }
  };
  return { scene, village, run };
}

const agent = (id: string, location: LocationId, extra: Partial<AgentState> = {}): AgentState => ({
  id, sessionId: id, kind: 'hero', name: id, species: 'knight', color: 0, status: location === 'tavern' ? 'idle' : 'working',
  location, tool: null, detail: null, attention: false, message: null, lastEventAt: 0, ...extra,
});

test('błąd składni w manifest.json zostawia modele proceduralne, a nie pustą stronę', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{ "creatures": {}, }'));
  const warn = t.mock.method(console, 'warn', () => {});
  const models = await ModelLibrary.load();
  assert.equal(models.building('forge'), undefined);
  assert.ok(models.creature('knight', 0).height > 1);
  assert.match(String(warn.mock.calls[0]?.arguments[0]), /manifest\.json/);
});

for (const species of SPECIES) {
  test(`${SPECIES_LABEL[species]}: ma poprawną bryłę i zadaje ciosy w każdej pracy`, () => {
    const view = buildCreature(species, 3);
    const box = new THREE.Box3().setFromObject(view.root);
    const size = box.getSize(new THREE.Vector3());
    assert.ok([size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0.3), `rozmiar ${size.toArray()}`);
    assert.ok(size.y < 6 && view.height > 1.5 && view.height < 6, `wysokość ${view.height}`);

    const strikes = (action: Action) => {
      let count = 0;
      for (let i = 0; i < 180; i++) if (view.animate(action, i / 30, 1 / 30)) count++;
      return count;
    };
    for (const action of ['hammer', 'slash', 'cast', 'summon'] as const) assert.ok(strikes(action) >= 2, action);
    for (const action of ['idle', 'walk'] as const) assert.equal(strikes(action), 0, action);
    view.root.updateMatrixWorld(true);
    view.root.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite), `${species}: NaN w stawie`));
  });
}

test('bohater idzie z portalu do kuźni, pracuje, a potem wraca do ogniska', () => {
  const { village, run } = world();
  village.upsert(agent('a', 'forge'));
  const figure = village.figures.get('a')!;
  const start = figure.root.position.clone();
  run(0.5);
  assert.equal(figure.isWorking, false);
  run(12);
  assert.equal(figure.berth?.location, 'forge');
  assert.equal(figure.isWorking, true);
  assert.ok(figure.root.position.distanceTo(start) > 8);

  village.upsert(agent('a', 'tavern'));
  run(12);
  assert.equal(figure.berth?.location, 'tavern');
  assert.equal(figure.isWorking, false);
});

test('droga nie prowadzi przez ognisko ani skokami', () => {
  const { village, run } = world();
  village.upsert(agent('a', 'library'));
  const { root } = village.figures.get('a')!;
  const last = root.position.clone();
  let nearest = Infinity;
  let longest = 0;
  const watch = () => {
    nearest = Math.min(nearest, Math.hypot(root.position.x, root.position.z));
    longest = Math.max(longest, root.position.distanceTo(last));
    last.copy(root.position);
  };
  for (const place of ['library', 'forge', 'arena', 'library', 'portal'] as const) {
    village.upsert(agent('a', place));
    run(9, watch);
  }
  assert.ok(nearest > 1.8, `najbliżej ognia ${nearest.toFixed(2)}`);
  assert.ok(longest < 0.6, `skok o ${longest.toFixed(2)}`);
});

test('wykrzyknik świeci tylko wtedy, gdy agent czeka na człowieka', () => {
  const { village, run } = world();
  village.upsert(agent('a', 'arena'), true);
  const mark = () => (village.figures.get('a') as unknown as { mark: THREE.Object3D }).mark.visible;
  run(0.2);
  assert.equal(mark(), false);
  village.upsert(agent('a', 'arena', { attention: true, status: 'waiting' }));
  run(0.2);
  assert.equal(mark(), true);
  village.upsert(agent('a', 'arena'));
  run(0.2);
  assert.equal(mark(), false);
});

test('tłum w jednym miejscu: każdy ma własne pole', () => {
  const { village } = world();
  for (const place of ['library', 'forge', 'arena', 'tavern', 'portal'] as const) {
    const spots = Array.from({ length: 14 }, () => village.claim(place).position);
    for (let i = 0; i < spots.length; i++) for (let j = 0; j < i; j++) {
      assert.ok(spots[i]!.distanceTo(spots[j]!) > 0.7, `${place}: ${j} i ${i} stoją ${spots[i]!.distanceTo(spots[j]!).toFixed(2)} od siebie`);
    }
  }
});

test('odchodzący agent znika w portalu i zwalnia miejsce', () => {
  const { scene, village, run } = world();
  village.upsert(agent('a', 'forge'), true);
  const { root, berth } = village.figures.get('a')!;
  run(3);
  village.remove('a');
  assert.equal(village.figures.size, 0);
  run(15);
  assert.equal(scene.children.includes(root), false);
  assert.equal(village.claim('forge').index, berth!.index);
});

test('w grze towarzysz idzie za graczem, wezwany przybiega od pracy, a budynki omija', () => {
  const { village } = world();
  const player = new THREE.Vector3(0, 0, 9);
  const step = (seconds: number, t0 = 0) => {
    for (let t = t0; t < t0 + seconds; t += 1 / 30) {
      village.update(1 / 30, t, player);
      for (const f of village.figures.values()) assert.ok(Math.hypot(f.root.position.x, f.root.position.z) > 1.4, 'nikt nie wchodzi w ognisko');
    }
  };
  village.upsert({ ...agent('towarzysz', 'tavern'), location: 'player' }, true);
  village.upsert(agent('smok', 'forge', { kind: 'unit' }), true);
  const [friend, dragon] = ['towarzysz', 'smok'].map((id) => village.figures.get(id)!) as [Figure, Figure];
  step(6);
  assert.ok(friend.root.position.distanceTo(player) < 3.6);
  assert.equal(dragon.berth?.location, 'forge');

  player.set(-9, 0, -4);
  dragon.calling = true;
  step(8);
  assert.ok(friend.root.position.distanceTo(player) < 3.6);
  assert.ok(dragon.root.position.distanceTo(player) < 3.6);
  assert.ok(friend.root.position.distanceTo(dragon.root.position) > 1.2, 'nie stoją w sobie');

  dragon.calling = false;
  step(8);
  assert.equal(dragon.berth?.location, 'forge');
});

test('granica osady nie wpycha nikogo z powrotem w ścianę budynku', () => {
  for (let x = -20; x <= 20; x += 0.5) {
    for (let z = -20; z <= 20; z += 0.5) {
      const once = new THREE.Vector3(x, 0, z);
      keepClear(once);
      const twice = once.clone();
      keepClear(twice);
      assert.ok(once.length() < 18.01, `${x}, ${z} wychodzi z osady`);
      assert.ok(twice.distanceTo(once) < 0.01, `${x}, ${z} kończy w ścianie`);
    }
  }
});
