import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { demoAgent } from '../../server/demo.ts';
import { createGame } from '../../server/game.ts';

/** Zbudowana gra w prawdziwym Chrome, tylko z klawiatury i z udawanym agentem. */
test('od promptu przez zwój i zgodę do odpowiedzi', { timeout: 90_000 }, async (t) => {
  const { app, world, session } = createGame({
    staticDir: join(import.meta.dirname, '../../dist'), cwd: import.meta.dirname, run: demoAgent(0.3), residents: async (agents) => agents,
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  await session.start();
  t.after(() => {
    session.close();
    return app.close();
  });
  const base = `http://localhost:${(app.server.address() as AddressInfo).port}/`;

  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });

  await page.goto(`${base}#zly-token`);
  await page.getByText('Ta karta ma stary klucz').waitFor();
  await page.goto('about:blank');
  await page.goto(`${base}#${app.token}`);
  await page.locator('.party', { hasText: 'code-reviewer' }).waitFor();
  assert.equal(new URL(page.url()).hash, '', 'token znika z paska adresu');

  await page.keyboard.press('Enter');
  await page.keyboard.type('Suma w koszyku to NaN, napraw');
  await page.keyboard.press('Enter');
  await page.locator('.bubble', { hasText: 'Mam zwój dla Ciebie' }).waitFor();

  await page.keyboard.press('r');
  await page.locator('.parchment h3', { hasText: 'Pętla wychodzi o krok za daleko' }).waitFor();
  assert.ok(await page.locator('.parchment .hljs-keyword').count() > 0, 'kod jest pokolorowany');
  await page.keyboard.press('Escape');
  await page.locator('.bubble', { hasText: 'Mam zwój' }).waitFor({ state: 'hidden' });

  const petition = page.locator('.petition');
  await petition.getByText('Claude prosi o zgodę: Edit').waitFor();
  assert.match(await petition.locator('.del').innerText(), /<= ceny\.length/);
  assert.match(await petition.locator('.scope').innerText(), /wszystkie edycje plików w tej sesji/);
  await page.waitForTimeout(600);

  // Litery w polu promptu nie mogą niczego zatwierdzić.
  await page.keyboard.press('Enter');
  await page.keyboard.type('tnt');
  assert.equal(world.snapshot().petitions.length, 1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await petition.waitFor({ state: 'hidden' });

  await page.getByRole('button', { name: /Nowe zwoje: 1/ }).waitFor();
  await page.keyboard.press('r');
  await page.locator('.parchment', { hasText: 'testy przechodzą: 12 z 12' }).waitFor();
  await page.getByRole('button', { name: 'Rozmowa', exact: true }).click();
  await page.locator('.talk .tool', { hasText: 'npm test' }).waitFor();

  // Po odświeżeniu karta pamięta token, a serwer rozmowę.
  await page.reload();
  await page.keyboard.press('r');
  await page.locator('.talk .prompt', { hasText: 'Suma w koszyku' }).waitFor();
  assert.deepEqual(problems, []);
});
