import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { type AddressInfo, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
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

/** Prawdziwe `npm start`: ekran startowy, podgląd i gra w osobnych procesach. */
test('z ekranu startowego do podglądu i do gry', { timeout: 60_000, skip: ready ? false : 'gra nie jest zbudowana' }, async (t) => {
  const viewerPort = await freePort();
  const home = mkdtempSync(join(tmpdir(), 'agentholm-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const app: ChildProcess = spawn(process.execPath, ['start.ts', '--no-open'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, AGENTHOLM_PORT: String(viewerPort), AGENTHOLM_START_PORT: String(await freePort()), AGENTHOLM_HOME: home, AGENTHOLM_LANG: 'pl' },
  });
  t.after(() => app.kill('SIGKILL'));
  let output = '';
  const link = await new Promise<string>((found) => app.stdout!.on('data', (data) => {
    output += data;
    const url = /Agentholm: (http\S+)/.exec(output)?.[1];
    if (url) found(url);
  }));

  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pl-PL' });
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });

  await page.goto(link);
  await page.getByRole('button', { name: /^Oglądaj/ }).click();
  await page.getByText('Agentholm jest pusty').waitFor();
  assert.equal(new URL(page.url()).port, String(viewerPort));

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
