import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.ts';

async function start(t: TestContext) {
  const received: unknown[] = [];
  const app = createApp({ staticDir: import.meta.dirname, snapshot: () => ({ type: 'gone', id: 'stan' }), onMessage: (m) => received.push(m) });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(() => app.close());
  const { port } = app.server.address() as AddressInfo;
  const dial = (origin: string | undefined = `http://localhost:${port}`) => new WebSocket(`ws://localhost:${port}/ws`, { origin, family: 4 });
  return { app, port, received, dial };
}

test('z tokenem: stan, a potem polecenia', async (t) => {
  const { app, dial, received } = await start(t);
  const socket = dial();
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'hello', token: app.token }));
  const [data] = await once(socket, 'message');
  assert.deepEqual(JSON.parse(String(data)), { type: 'gone', id: 'stan' });
  for (const bad of ['{', 'null', '{"type":"prompt","text":" ","to":null}', '{"type":"verdict","id":"1","verdict":{"decision":"hm"}}']) socket.send(bad);
  socket.send(JSON.stringify({ type: 'prompt', text: 'Hej', to: null }));
  while (!received.length) await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual(received, [{ type: 'prompt', text: 'Hej', to: null }]);
});

test('bez tokenu polecenia nie działają, a nic nie wycieka', async (t) => {
  const { app, dial, received } = await start(t);
  const socket = dial();
  const heard: unknown[] = [];
  socket.on('message', (m) => heard.push(m));
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'prompt', text: 'rm -rf', to: null }));
  app.broadcast({ type: 'gone', id: 'sekret' });
  socket.send(JSON.stringify({ type: 'hello', token: 'zgaduję' }));
  const [code] = await once(socket, 'close');
  assert.equal(code, 4401);
  assert.deepEqual([received, heard], [[], []]);
});

test('odrzuca obcą stronę, inny port na localhost, brak Origin i cudzy Host', async (t) => {
  const { port, dial } = await start(t);
  for (const origin of ['https://evil.example', 'http://localhost:3000', '']) {
    const socket = dial(origin);
    const [error] = await once(socket, 'error');
    assert.match(String(error), /403/, origin);
  }
  const status = await new Promise((done) => request({ port, host: '127.0.0.1', headers: { host: 'evil.example' } }, (res) => done(res.statusCode)).end());
  assert.equal(status, 403);
});
