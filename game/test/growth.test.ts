import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { Particles } from '../../src/world/particles.ts';
import { Growth } from '../src/growth.ts';
import { rayToPost } from '../src/pointer.ts';

const NONE = { forge: 0, arena: 0, portal: 0, library: 0, tavern: 0 };

test('obóz rośnie po stopniu, od razu do zapisanego stanu i nigdy się nie cofa', () => {
  const emitted = { glow: 0, smoke: 0 };
  const particles = (kind: 'glow' | 'smoke') => ({ emit: () => { emitted[kind]++; } }) as unknown as Particles;
  const growth = new Growth({ glow: particles('glow'), smoke: particles('smoke') });
  const meshes = () => {
    let count = 0;
    growth.root.traverse((node) => { count += (node as THREE.Mesh).isMesh ? 1 : 0; });
    return count;
  };
  assert.deepEqual(growth.set(NONE), []);
  assert.equal(meshes(), 0);
  let before = 0;
  for (const id of ['forge', 'arena', 'portal', 'library', 'tavern'] as const) {
    for (const stage of [1, 2, 3]) {
      assert.deepEqual(growth.set({ ...NONE, [id]: stage }), [id], `${id}, stopień ${stage}`);
      assert.ok(meshes() > before, `${id}, stopień ${stage} nic nie dodał`);
      before = meshes();
    }
  }
  assert.deepEqual(growth.set(NONE), [], 'raz postawione zostaje');
  for (let t = 0; t < 1; t += 0.05) growth.update(0.05, t);
  growth.root.traverse((node) => assert.ok(node.scale.toArray().every((s) => s > 0) && node.position.toArray().every(Number.isFinite)));
  growth.celebrate('arena');
  assert.ok(emitted.glow > 50 && emitted.smoke > 10);

  const saved = new Growth({ glow: particles('glow'), smoke: particles('smoke') });
  assert.deepEqual(saved.set({ ...NONE, arena: 3, tavern: 2 }), ['arena', 'tavern']);
});

test('klik w postać: liczy się odległość od całej sylwetki, a nie od stóp', () => {
  const ray = new THREE.Ray(new THREE.Vector3(0, 2, 10), new THREE.Vector3(0, 0, -1));
  const { aside, far } = rayToPost(ray, new THREE.Vector3(0.5, 0, 0), 2.5);
  assert.ok(Math.abs(aside - 0.5) < 0.01);
  assert.ok(Math.abs(far - Math.hypot(0.5, 10)) < 0.1);
  assert.ok(rayToPost(ray, new THREE.Vector3(0, 0, 0), 1).aside > 0.9, 'nad głową niskiego');
});
