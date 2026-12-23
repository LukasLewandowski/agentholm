import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import { type TestContext, test } from 'node:test';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.ts';
import { MAX_IMAGES, MAX_IMAGE_BYTES } from '../shared/protocol.ts';

async function start(t: TestContext) {
  const received: unknown[] = [];
  const app = createApp({
    staticDir: import.meta.dirname, snapshot: () => ({ type: 'gone', id: 'stan' }),
    onAct: async (act) => {
      received.push(act);
      if (act.act === 'read') throw new Error('Nie ma takiej wyprawy');
      return 'zrobione';
    },
  });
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
  const replies: unknown[] = [];
  socket.on('message', (m) => replies.push(JSON.parse(String(m))));
  const ask = async (id: number, act: object) => {
    socket.send(JSON.stringify({ type: 'ask', id, act }));
    while (!replies.some((r) => (r as { id: number }).id === id)) await new Promise((done) => setTimeout(done, 5));
    return replies.find((r) => (r as { id: number }).id === id) as { data?: unknown; error?: string };
  };
  // Śmieci bez numeru zostają bez odpowiedzi, a złe polecenia dostają powód.
  for (const bad of ['{', 'null', '{"type":"ask","act":{"act":"projects"}}', '{"type":"hello","token":"x"}']) socket.send(bad);
  for (const act of [{ act: 'prompt', quest: 'a', text: ' ', to: null }, { act: 'verdict', id: 'a:1', verdict: { decision: 'hm' } }, { act: 'rm' }, { act: 'embark', path: ' ' }]) {
    assert.match((await ask(1 + replies.length, act)).error!, /nie zna/);
  }
  assert.deepEqual(received, []);
  assert.deepEqual(await ask(50, { act: 'prompt', quest: 'a', text: 'Hej', to: null }), { type: 'reply', id: 50, data: 'zrobione' });
  assert.deepEqual(received, [{ act: 'prompt', quest: 'a', text: 'Hej', to: null, images: [] }]);
  assert.deepEqual(await ask(51, { act: 'read', quest: 'a' }), { type: 'reply', id: 51, error: 'Nie ma takiej wyprawy' });
});

test('komplet największych obrazków i długi tekst dochodzą w jednej wiadomości', async (t) => {
  const { app, dial, received } = await start(t);
  const socket = dial();
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'hello', token: app.token }));
  await once(socket, 'message');
  const images = Array.from({ length: MAX_IMAGES }, () => ({ type: 'image/png', data: 'A'.repeat(Math.ceil(MAX_IMAGE_BYTES / 3) * 4) }));
  socket.send(JSON.stringify({ type: 'ask', id: 1, act: { act: 'prompt', quest: 'a', text: 'ż'.repeat(400_000), to: null, images } }));
  const [answer] = await Promise.race([once(socket, 'message'), once(socket, 'close')]);
  assert.equal(String(answer), '{"type":"reply","id":1,"data":"zrobione"}');
  assert.equal((received[0] as { images: unknown[] }).images.length, MAX_IMAGES);
});

test('bez tokenu polecenia nie działają, a nic nie wycieka', async (t) => {
  const { app, dial, received } = await start(t);
  const socket = dial();
  const heard: unknown[] = [];
  socket.on('message', (m) => heard.push(m));
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'ask', id: 1, act: { act: 'prompt', quest: 'a', text: 'rm -rf', to: null } }));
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

test('zerwane w pół słowa obce połączenie nie wywraca serwera', async (t) => {
  const { port, dial } = await start(t);
  // Tak może zrobić każda strona otwarta obok: zła Origin i natychmiastowe zamknięcie.
  for (let i = 0; i < 20; i++) {
    const raw = connect(port, '127.0.0.1');
    raw.on('error', () => {});
    await once(raw, 'connect');
    raw.write(`GET /ws HTTP/1.1\r\nHost: localhost:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nOrigin: http://evil.example\r\n\r\n`);
    setImmediate(() => raw.resetAndDestroy());
    await once(raw, 'close');
  }
  const socket = dial();
  await once(socket, 'open');
});
