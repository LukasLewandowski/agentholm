import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { createLauncher } from '../server/launcher.ts';
import type { PlayRequest } from '../shared/start.ts';

async function start(t: TestContext, play: (request: PlayRequest) => Promise<string> = async () => 'http://localhost:1/#x') {
  const dir = await mkdtemp(join(tmpdir(), 'agentholm-start-'));
  t.after(() => rm(dir, { recursive: true }));
  await writeFile(join(dir, 'start.html'), 'EKRAN');
  const asked: PlayRequest[] = [];
  const launcher = createLauncher({
    staticDir: dir, viewer: () => 'http://localhost:4040', missing: () => null, folder: join(homedir(), 'projekt'),
    play: (request) => { asked.push(request); return play(request); },
  });
  launcher.server.listen(0, '127.0.0.1');
  await once(launcher.server, 'listening');
  t.after(() => launcher.close());
  const { port } = launcher.server.address() as AddressInfo;
  const base = `http://localhost:${port}`;
  const call = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'x-agentholm-token': launcher.token, ...headers } });
    return { status: response.status, data: await response.json() as Record<string, unknown> & string[] };
  };
  return { dir, base, port, call, asked };
}

test('pod adresem głównym jest ekran startowy', async (t) => {
  const { base } = await start(t);
  assert.equal(await (await fetch(base)).text(), 'EKRAN');
});

test('gry nie uruchomi nikt bez tokenu, z obcej strony ani z cudzym Host', async (t) => {
  const { call, port, asked } = await start(t);
  assert.equal((await call('/api/play', { folder: null }, { 'x-agentholm-token': 'zly-token' })).status, 401);
  for (const origin of ['https://evil.example', 'http://localhost:3000']) assert.equal((await call('/api/play', { folder: null }, { origin })).status, 403);
  const status = await new Promise((done) => request({ port, host: '127.0.0.1', path: '/api/start', headers: { host: 'evil.example' } }, (res) => done(res.statusCode)).end());
  assert.equal(status, 403);
  assert.deepEqual(asked, []);
});

test('gra dostaje sprawdzony folder, a bez niego wraca do zapisanych wypraw', async (t) => {
  const { call, dir, asked } = await start(t);
  assert.deepEqual((await call('/api/play', { folder: dir })).data, { url: 'http://localhost:1/#x' });
  await call('/api/play', { folder: ' ' });
  await call('/api/play', { folder: null, demo: true });
  await call('/api/play', { folder: '~' });
  assert.deepEqual(asked, [{ folder: dir, demo: false }, { folder: null, demo: false }, { folder: null, demo: true }, { folder: homedir(), demo: false }]);
  for (const folder of ['projekt', join(dir, 'nie-ma'), join(dir, 'start.html'), 7, undefined]) assert.equal((await call('/api/play', { folder })).status, 400, String(folder));
  assert.equal(asked.length, 4);
});

test('powód nieudanego startu trafia na ekran', async (t) => {
  const { call, dir } = await start(t, async () => { throw new Error('Port zajęty'); });
  assert.deepEqual(await call('/api/play', { folder: dir }), { status: 502, data: { error: 'Port zajęty' } });
});

test('podpowiada foldery i skraca domowy do ~', async (t) => {
  const { call, dir } = await start(t);
  await Promise.all(['sklep', 'Sklepik', 'inny', '.ukryty'].map((name) => mkdir(join(dir, name))));
  const suggest = async (path: string) => (await call(`/api/folders?path=${encodeURIComponent(path)}`)).data;
  assert.deepEqual((await suggest(join(dir, 'skl'))).toSorted(), [join(dir, 'Sklepik'), join(dir, 'sklep')].toSorted());
  assert.equal((await suggest(`${dir}/`)).length, 3, 'bez plików i ukrytych');
  assert.deepEqual(await suggest('wzgledna'), []);
  assert.equal((await call('/api/start')).data.folder, '~/projekt');
});
