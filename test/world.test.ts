import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { type AgentState, type LocationId, SPECIES_LABEL, type Species } from '../shared/protocol.ts';
import { buildCreature } from '../src/world/creatures/index.ts';
import type { Action } from '../src/world/creatures/rig.ts';
import { ModelLibrary } from '../src/world/models.ts';
import type { Figure } from '../src/world/figure.ts';
import { LAMP_POSTS, keepClear, localTo, polar, roomFor, wayTo } from '../src/world/layout.ts';
import type { Stage } from '../src/world/stage.ts';
import { Village } from '../src/world/village.ts';

// Teren maluje mapę dróg na płótnie 2D. W Node wystarczy atrapa, bo test nie patrzy na kolory.
const nothing: unknown = new Proxy(() => {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : nothing), apply: () => nothing, set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => nothing }) } });

const SPECIES = Object.keys(SPECIES_LABEL) as Species[];

/** Świat bez karty graficznej: Village potrzebuje tylko sceny, kamery i wysokości płótna. */
function world() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const stage = { scene, camera, renderer: { domElement: { height: 900 } }, raining: 0, closeUp: 0, adopt() {} } as unknown as Stage;
  const village = new Village(stage, new ModelLibrary());
  let t = 0;
  const run = (seconds: number, each?: () => void) => {
    for (const end = t + seconds; t < end; t += 1 / 30) {
      village.update(1 / 30, t);
      each?.();
    }
  };
  return { scene, camera, stage, village, run };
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
    view.root.updateMatrixWorld(true);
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

test('towarzysz nie zasłania rycerza, a stojący rycerz nie wchodzi w nikogo', () => {
  const { village, camera } = world();
  const player = new THREE.Vector3(0, 0, 9);
  camera.position.set(1.2, 7, 26);
  village.upsert({ ...agent('towarzysz', 'tavern'), location: 'player' }, true);
  const friend = village.figures.get('towarzysz')!;
  for (let t = 0; t < 12; t += 1 / 30) {
    // Rycerz idzie w głąb obozu, więc towarzysz zostaje między nim a kamerą.
    if (t < 3) player.z -= 0.06;
    village.update(1 / 30, t, player);
    assert.ok(friend.root.position.distanceTo(player) > 0.9, 'postacie się przenikają');
  }
  const view = player.clone().sub(camera.position).setY(0).normalize();
  const gap = friend.root.position.clone().sub(player);
  const [along, aside] = [gap.dot(view), Math.abs(gap.z * view.x - gap.x * view.z)];
  assert.ok(along > 0.3 || aside > 1.4, `stoi przed rycerzem: ${along.toFixed(2)} w głąb, ${aside.toFixed(2)} w bok`);
});

test('zza pleców towarzysz idzie obok rycerza, a nie między nim a kamerą', () => {
  const { village, camera, stage } = world();
  stage.closeUp = 0.5;
  const player = new THREE.Vector3(3, 0, 14);
  village.upsert({ ...agent('towarzysz', 'tavern'), location: 'player' }, true);
  const friend = village.figures.get('towarzysz')!;
  let hidden = 0;
  for (let t = 0; t < 14; t += 1 / 30) {
    // Najpierw towarzysz dochodzi, a potem rycerz go mija i idzie dalej, więc ma go za plecami.
    if (t > 6 && t < 11) player.z -= 0.09;
    camera.position.set(player.x, 3.6, player.z + 5.3);
    village.update(1 / 30, t, player);
    const [aside, back] = [Math.abs(friend.root.position.x - player.x), friend.root.position.z - player.z];
    if (t > 8 && back > 0.3 && back < 5.3 && aside < 1) hidden++;
  }
  assert.ok(friend.root.position.distanceTo(player) < 3.6, 'towarzysz został w tyle');
  assert.ok(hidden < 30, `przez ${(hidden / 30).toFixed(1)} s idzie między rycerzem a kamerą`);
});

test('na arenę i z areny idzie się przez bramę', () => {
  const walk = (from: THREE.Vector3, to: THREE.Vector3) => {
    const at = from.clone();
    for (let step = 0; step < 900 && at.distanceTo(to) > 0.4; step++) {
      const way = wayTo(at, to).clone().sub(at).setY(0);
      at.add(way.setLength(Math.min(0.08, way.length())));
      keepClear(at, 0.45);
    }
    return at.distanceTo(to);
  };
  const yard = localTo('arena', 0, 1);
  for (let angle = 0.1; angle < 6.28; angle += 0.4) {
    const road = polar(6.6, angle);
    keepClear(road, 0.45);
    assert.ok(walk(yard, road) < 0.4, `z areny pod kąt ${angle.toFixed(1)}`);
    assert.ok(walk(road, yard) < 0.4, `na arenę spod kąta ${angle.toFixed(1)}`);
  }
});

test('kto wyszedł z areny, obchodzi ją z zewnątrz, zamiast w kółko wracać przez bramę', () => {
  const middle = localTo('arena', 0, 0);
  // Z tyłu areny jest las, więc na drugą stronę idzie się przodem. Między palisadą a tablicą nie ma przejścia: tam się staje.
  const [board, wagon] = [localTo('arena', -7, 0.5), localTo('arena', 7, 0.5)];
  for (const [name, from, to, arrives] of [['ze środka do wozu', middle, wagon, true], ['ze środka do tablicy', middle, board, false], ['zza tablicy do wozu', board, wagon, false], ['od wozu do środka', wagon, middle, true]] as const) {
    const at = from.clone();
    keepClear(at);
    let [inside, turns] = [at.distanceTo(middle) < 5, 0];
    for (let step = 0; step < 800 && at.distanceTo(to) > 0.1; step++) {
      at.add(wayTo(at, to).clone().sub(at).setY(0).clampLength(0, 0.05));
      keepClear(at);
      const now = at.distanceTo(middle) < 5;
      if (now !== inside) turns++;
      inside = now;
    }
    assert.ok(turns <= 1, `${name}: przeszedł przez bramę ${turns} razy`);
    if (arrives) assert.ok(at.distanceTo(to) < 0.2, `${name}: utknął w (${at.x.toFixed(1)}, ${at.z.toFixed(1)})`);
  }
});

test('latarnię, nagrobek i dom się obchodzi, a nie przenika', () => {
  world(); // Cmentarz powstaje razem ze sceną.
  // Prosto przez przeszkodę: trzeba się o nią otrzeć i mimo to dojść na drugą stronę.
  const through = (center: THREE.Vector3) => {
    const at = center.clone().add(new THREE.Vector3(1.5, 0, 0.05)).setY(0);
    const to = center.clone().add(new THREE.Vector3(-1.5, 0, 0)).setY(0);
    keepClear(to, 0.3); // Cel nie może wypaść w sąsiednim murze.
    let nearest = Infinity;
    for (let step = 0; step < 200 && at.distanceTo(to) > 0.1; step++) {
      at.add(to.clone().sub(at).setLength(Math.min(0.05, at.distanceTo(to))));
      keepClear(at, 0.3);
      nearest = Math.min(nearest, Math.hypot(at.x - center.x, at.z - center.z));
    }
    return { nearest, left: at.distanceTo(to) };
  };
  for (const post of LAMP_POSTS) {
    const { nearest, left } = through(post);
    assert.ok(nearest > 0.39 && left < 0.11, `latarnia: ${nearest.toFixed(2)} od słupa, ${left.toFixed(2)} do celu`);
  }
  const inGraveyard = polar(16, -2.2);
  let bumped = 0;
  for (let x = -4; x <= 4; x += 0.25) {
    for (let z = -4; z <= 4; z += 0.25) {
      const at = inGraveyard.clone().add(new THREE.Vector3(x, 0, z));
      if (at.length() > 17.9) continue;
      const before = at.clone();
      keepClear(at, 0);
      if (at.distanceTo(before) > 0.001) bumped++;
    }
  }
  assert.ok(bumped > 10, `na cmentarzu nic nie stoi na drodze (${bumped})`);
});

test('kamera za plecami: na placu ma całą odległość, a przed domem i lasem się zatrzymuje', () => {
  const turns = Array.from({ length: 36 }, (_, i) => (i / 36) * Math.PI * 2);
  const toward = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
  for (const yaw of turns) assert.equal(roomFor(new THREE.Vector3(2, 0, 1), yaw, 5), 5, 'przy ognisku nic nie stoi na drodze');

  const [tavern, tower] = [localTo('tavern', 0, -2.6), localTo('library', 0, -1.1)];
  const door = localTo('tavern', 0, 2.4);
  const room = roomFor(door, toward(door, tavern), 5);
  assert.ok(room > 0.3 && room < 1, `metr od karczmy zostaje ${room.toFixed(2)} m`);

  // Obrót obok wieży: kamera zbliża się, zanim wieża znajdzie się za plecami.
  const beside = localTo('library', 0, 3.9);
  const aside = (degrees: number) => roomFor(beside, toward(beside, tower) + THREE.MathUtils.degToRad(degrees), 5);
  assert.ok(aside(0) < aside(30) && aside(30) < aside(40) && aside(40) < 4.5, 'przy samej krawędzi już się zbliża');
  assert.equal(aside(75), 5, 'dalej od wieży wraca na swoje miejsce');

  for (let x = -18; x <= 18; x += 1.5) {
    for (let z = -18; z <= 18; z += 1.5) {
      const from = new THREE.Vector3(x, 0, z);
      keepClear(from);
      for (const yaw of turns) {
        const eye = from.clone().add(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(roomFor(from, yaw, 7)));
        assert.ok(eye.length() < 21.6, `z ${x}, ${z} kamera wchodzi w las`);
        assert.ok(eye.distanceTo(tavern) > 4 && eye.distanceTo(tower) > 2.6, `z ${x}, ${z} kamera wchodzi w ścianę`);
      }
    }
  }
});

test('granica obozu nie wpycha nikogo z powrotem w ścianę budynku', () => {
  for (let x = -20; x <= 20; x += 0.5) {
    for (let z = -20; z <= 20; z += 0.5) {
      const once = new THREE.Vector3(x, 0, z);
      keepClear(once);
      const twice = once.clone();
      keepClear(twice);
      assert.ok(once.length() < 18.01, `${x}, ${z} wychodzi z obozu`);
      assert.ok(twice.distanceTo(once) < 0.01, `${x}, ${z} kończy w ścianie`);
    }
  }
});
