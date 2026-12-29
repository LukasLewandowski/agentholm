import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { type AddressInfo, type Server, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { chromium } from 'playwright-core';

const ROOT = join(import.meta.dirname, '../..');
const ready = existsSync(join(ROOT, 'game/dist/index.html')) && existsSync(join(ROOT, 'game/node_modules'));

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, 'close');
  return port;
}

const listening = (port: number) => new Promise<Server | null>((done) => {
  const server = createServer();
  server.once('error', () => done(null)).listen(port, '127.0.0.1', () => done(server));
});

/** Prawdziwe `npm start`: ekran startowy, podgląd i gra w osobnych procesach. */
async function npmStart(t: TestContext, env: Record<string, string>): Promise<{ app: ChildProcess; link: string }> {
  const app = spawn(process.execPath, ['start.ts', '--no-open'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, AGENTHOLM_LANG: 'pl', ...env } });
  t.after(() => app.kill('SIGKILL'));
  let output = '';
  const link = await new Promise<string>((found) => app.stdout!.on('data', (data) => {
    output += data;
    const url = /Agentholm: (http\S+)/.exec(output)?.[1];
    if (url) found(url);
  }));
  return { app, link };
}

/** Porty na jeden test, żeby nie wejść w drogę grze, która działa na tym komputerze. */
async function ownPorts(): Promise<{ AGENTHOLM_PORT: string; AGENTHOLM_START_PORT: string; AGENTHOLM_GAME_PORT: string }> {
  return { AGENTHOLM_PORT: String(await freePort()), AGENTHOLM_START_PORT: String(await freePort()), AGENTHOLM_GAME_PORT: String(await freePort()) };
}

test('z ekranu startowego do podglądu i do gry', { timeout: 60_000, skip: ready ? false : 'gra nie jest zbudowana' }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'agentholm-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const ports = await ownPorts();
  const viewerPort = ports.AGENTHOLM_PORT;
  const { app, link } = await npmStart(t, { ...ports, AGENTHOLM_HOME: home });

  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pl-PL' });
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });

  await page.goto(link);
  await page.getByRole('button', { name: /^Oglądaj/ }).click();
  await page.getByText('Agentholm jest pusty').waitFor();
  assert.equal(new URL(page.url()).port, viewerPort);

  await page.getByRole('link', { name: 'Menu startowe' }).click();
  await page.getByRole('button', { name: /^Graj/ }).click();
  await page.getByLabel('Folder projektu').fill('/nie/ma/takiego');
  await page.keyboard.press('Enter');
  await page.getByText('Nie ma takiego folderu').waitFor();
  problems.length = 0; // Chrome wypisuje w konsoli każdą odpowiedź 400, także tę zamierzoną.

  await page.getByRole('button', { name: 'Najpierw demo' }).click();
  await page.locator('.quests li', { hasText: 'Suma w koszyku to NaN' }).waitFor();
  const game = new URL(page.url()).origin;
  assert.equal(new URL(page.url()).hash, '', 'token nie zostaje w adresie');

  // Z gry wraca się do wyboru trybu, a stamtąd do tej samej gry.
  const leave = async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Wyjdź do menu startowego' }).click();
    await page.getByRole('button', { name: /^Graj/ }).click();
    await page.getByLabel('Folder projektu').waitFor();
    assert.equal(new URL(page.url()).origin, new URL(link).origin);
  };
  await leave();
  await page.getByRole('button', { name: 'Najpierw demo' }).click();
  await page.locator('.quests li', { hasText: 'Suma w koszyku to NaN' }).waitFor();
  assert.equal(new URL(page.url()).origin, game);
  await page.reload();
  await page.locator('.quests li', { hasText: 'Suma w koszyku to NaN' }).waitFor();
  await leave();

  // Język wybrany na ekranie startowym obowiązuje też w grze, mimo innego portu, a demo opowiada wtedy angielską historię.
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('button', { name: /^Play/ }).click();
  await page.getByRole('button', { name: 'Demo first' }).click();
  await page.locator('.quests li', { hasText: 'Cart total is NaN' }).waitFor();
  await page.getByRole('button', { name: 'New quest' }).waitFor();
  assert.deepEqual(problems, []);

  // Koniec ekranu startowego kończy też podgląd i grę.
  app.kill('SIGTERM');
  assert.deepEqual(await once(app, 'exit'), [0, null]);
  for (const url of [game, `http://localhost:${viewerPort}`]) await assert.rejects(fetch(url), url);
});

/** Przeglądarka trzyma ustawienia osobno dla każdego portu, więc gra musi wracać na ten sam. */
test('ustawienia przeżywają zamknięcie gry, a zajęty port jej nie zatrzymuje', { timeout: 60_000, skip: ready ? false : 'gra nie jest zbudowana' }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'agentholm-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const env = { ...await ownPorts(), AGENTHOLM_HOME: home };
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pl-PL' });
  const counter = page.getByRole('switch', { name: 'Licznik klatek' });
  const enter = async () => {
    const { app, link } = await npmStart(t, env);
    await page.goto(link);
    await page.getByRole('button', { name: /^Graj/ }).click();
    await page.getByRole('button', { name: 'Najpierw demo' }).click();
    await page.locator('.quests li', { hasText: 'Suma w koszyku to NaN' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Grafika' }).click();
    await counter.waitFor();
    return app;
  };
  const leave = async (app: ChildProcess) => {
    app.kill('SIGTERM');
    await once(app, 'exit');
  };

  const first = await enter();
  assert.equal(await counter.isChecked(), false);
  await counter.check();
  const { port } = new URL(page.url());
  await leave(first);

  const second = await enter();
  assert.equal(await counter.isChecked(), true, 'ustawienie wróciło po starcie');
  await leave(second);

  const intruder = await listening(Number(port));
  assert.ok(intruder, 'gra zwolniła port');
  t.after(() => intruder.close());
  await enter();
  assert.notEqual(new URL(page.url()).port, port);
});
