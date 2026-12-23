import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { Store } from '../server/store.ts';

async function home(t: TestContext) {
  const folder = await mkdtemp(join(tmpdir(), 'agentholm-zapis-'));
  t.after(() => rm(folder, { recursive: true }));
  return { folder, file: join(folder, 'gleboko/gra.json') };
}

test('zapis wraca po ponownym uruchomieniu i czyta go tylko właściciel', async (t) => {
  const { file } = await home(t);
  const store = new Store(file);
  store.data.hero.xp = 500;
  store.data.engine = 'bundled';
  store.save();
  store.flush();
  const again = new Store(file);
  assert.deepEqual([again.data.hero.xp, again.data.engine, again.trouble], [500, 'bundled', null]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
});

test('starszy zapis bez nowych pól dostaje wartości domyślne', async (t) => {
  const { folder } = await home(t);
  const file = join(folder, 'gra.json');
  await writeFile(file, JSON.stringify({ version: 1, hero: { xp: 7, tally: { commit: 3 } }, quests: [] }));
  const { hero, engine } = new Store(file).data;
  assert.deepEqual([hero.xp, hero.tally.commit, hero.tally.pr, hero.relics, engine], [7, 3, 0, [], 'installed']);
});

test('uszkodzonego zapisu gra nie nadpisuje, tylko odkłada go na bok', async (t) => {
  const { folder } = await home(t);
  const file = join(folder, 'gra.json');
  await writeFile(file, '{"version":1,"hero":');
  const store = new Store(file);
  assert.match(store.trouble!, /nieczytelny/);
  store.flush();
  const aside = (await readdir(folder)).find((name) => name.includes('uszkodzony'))!;
  assert.equal(await readFile(join(folder, aside), 'utf8'), '{"version":1,"hero":');
  assert.equal(new Store(file).trouble, null);
});

test('bez pliku nic nie trafia na dysk', () => {
  const store = new Store(null);
  store.save();
  store.flush();
  assert.equal(store.data.hero.xp, 0);
});
