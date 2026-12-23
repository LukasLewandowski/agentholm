import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { type AddressInfo, connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import type { ServerMessage } from '../shared/protocol.ts';
import { createApp } from '../server/app.ts';

const app = createApp({ staticDir: join(import.meta.dirname, 'fixtures') });
let base = '';

before(async () => {
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});
after(() => app.close());

const post = (path: string, body: string, headers: Record<string, string> = {}) =>
  fetch(base + path, { method: 'POST', body, headers });
const state = async () => (await (await fetch(`${base}/state`)).json()) as Extract<ServerMessage, { type: 'snapshot' }>;

function runHook(input: string, url: string): Promise<{ code: number | null; output: string; ms: number }> {
  const started = performance.now();
  const child = spawn(join(import.meta.dirname, '../hooks/send-event.sh'), { env: { ...process.env, AGENTHOLM_URL: url } });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  child.stdin.on('error', () => {});
  child.stdin.end(input);
  return new Promise((done) => child.on('close', (code) => done({ code, output, ms: performance.now() - started })));
}

test('POST /event trafia przez WebSocket do przeglądarki', async () => {
  const messages: ServerMessage[] = [];
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`);
  ws.on('message', (d) => messages.push(JSON.parse(String(d))));
  await once(ws, 'message');
  assert.equal(messages[0]!.type, 'snapshot');

  const res = await post('/event', JSON.stringify({ session_id: 'ws', hook_event_name: 'PreToolUse', tool_name: 'Bash' }));
  assert.equal(res.status, 202);
  while (!messages.some((m) => m.type === 'agent')) await once(ws, 'message');
  const update = messages.find((m) => m.type === 'agent')!;
  assert.equal(update.type === 'agent' && update.agent.location, 'arena');
  ws.close();
});

test('błędne żądania dostają 400, a serwer żyje dalej', async () => {
  assert.equal((await post('/event', '{')).status, 400);
  assert.equal((await post('/event', '{}')).status, 400);
  assert.equal((await fetch(`${base}/state`)).status, 200);
});

test('obce strony nie mogą słać zdarzeń ani podsłuchiwać', async () => {
  const event = JSON.stringify({ session_id: 'zly', hook_event_name: 'Stop' });
  assert.equal((await post('/event', event, { origin: 'https://evil.example' })).status, 403);
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { origin: 'https://evil.example' });
  const [error] = (await once(ws, 'error')) as [Error];
  assert.match(error.message, /403/);
  assert.ok(!(await state()).agents.some((a) => a.id === 'zly'));
});

test('pliki statyczne nie wychodzą poza katalog', async () => {
  assert.equal((await fetch(`${base}/%2e%2e%2f%2e%2e%2fpackage.json`)).status, 404);
  assert.equal((await fetch(`${base}/%`)).status, 400);
});

test('plik, którego nie da się odczytać, nie wywraca serwera', { timeout: 5000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agentholm-'));
  t.after(() => rmSync(dir, { recursive: true }));
  writeFileSync(join(dir, 'index.html'), '<h1>Agentholm</h1>');
  writeFileSync(join(dir, 'zamkniety.js'), 'x');
  chmodSync(join(dir, 'zamkniety.js'), 0o000);

  const site = createApp({ staticDir: dir });
  site.server.listen(0, '127.0.0.1');
  await once(site.server, 'listening');
  t.after(() => site.close());
  const url = `http://127.0.0.1:${(site.server.address() as AddressInfo).port}`;

  await fetch(`${url}/zamkniety.js`, { signal: AbortSignal.timeout(2000) }).then((r) => r.text()).catch(() => {});
  const page = await fetch(url);
  assert.equal(page.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(await page.text(), '<h1>Agentholm</h1>');
});

test('zerwane w trakcie odmowy połączenie WebSocket nie wywraca serwera', { timeout: 5000 }, async () => {
  const client = connect((app.server.address() as AddressInfo).port, '127.0.0.1');
  client.on('error', () => {});
  client.write('GET /ws HTTP/1.1\r\nHost: localhost\r\nOrigin: https://evil.example\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  const [, socket] = (await once(app.server, 'upgrade')) as [unknown, Socket];
  // Serwer już odmówił; udajemy, że w tej chwili przyszedł RST.
  socket.destroy(new Error('ECONNRESET'));
  await new Promise((done) => socket.once('close', done));
  client.destroy();
  assert.equal((await fetch(`${base}/state`)).status, 200);
});

test('POST /demo wprowadza Maga', async () => {
  assert.equal((await post('/demo', '')).status, 202);
  await new Promise((r) => setTimeout(r, 100));
  assert.ok((await state()).agents.some((a) => a.name === 'Mag' && a.species === 'mage'));
});

test('hook dostarcza zdarzenie z dużym wynikiem narzędzia i milczy', async () => {
  const event = {
    session_id: 'hook', hook_event_name: 'PostToolUse', tool_name: 'Read', tool_response: 'x'.repeat(3_000_000),
  };
  const run = await runHook(JSON.stringify(event), base);
  assert.deepEqual([run.code, run.output], [0, '']);
  assert.ok((await state()).agents.some((a) => a.id === 'hook'));
});

test('hook nie blokuje, gdy serwer nie działa albo wisi', async () => {
  const down = await runHook('{}', 'http://127.0.0.1:1');
  assert.deepEqual([down.code, down.output], [0, '']);
  assert.ok(down.ms < 500, `trwało ${down.ms} ms`);

  const { createServer } = await import('node:http');
  const hung = createServer(() => {}).listen(0, '127.0.0.1');
  await once(hung, 'listening');
  const stuck = await runHook('{}', `http://127.0.0.1:${(hung.address() as AddressInfo).port}`);
  hung.closeAllConnections();
  hung.close();
  assert.deepEqual([stuck.code, stuck.output], [0, '']);
  assert.ok(stuck.ms < 1600, `trwało ${stuck.ms} ms`);
});
