import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createApp } from '../../server/app.ts';

/** Zbudowana aplikacja w prawdziwym Chrome: scena, panel, demo i wykrzyknik. */
test('od kliknięcia „Symuluj ruch” do wykrzyknika i zamknięcia sesji', { timeout: 60_000 }, async (t) => {
  const app = createApp({ staticDir: join(import.meta.dirname, '../../dist') });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const event = (body: Record<string, unknown>) => fetch(`${base}/event`, { method: 'POST', body: JSON.stringify(body) });

  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pl-PL' });
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });

  await page.goto(base);
  assert.equal(await page.title(), 'Agentholm');
  await page.getByText('Agentholm jest pusty').waitFor();
  const empty = await page.screenshot();
  assert.ok(empty.length > 200_000, `scena wygląda na pustą (${empty.length} B)`);

  await page.getByRole('button', { name: 'Symuluj ruch' }).click();
  for (const name of ['Mag', 'Kowal', 'Rycerz']) await page.locator('.roster strong', { hasText: name }).waitFor();
  await page.locator('.roster', { hasText: 'Grep: zaklęcie ognia' }).waitFor();

  await event({ session_id: 'obcy', hook_event_name: 'PermissionRequest', tool_name: 'Bash', message: 'Mogę usunąć dist?', demo_species: 'demon', demo_name: 'Demon' });
  const demon = page.locator('.roster li', { hasText: 'Demon' });
  await demon.waitFor();
  assert.match(await demon.innerText(), /czeka na Ciebie[\s\S]*Mogę usunąć dist\?/);
  assert.match(await demon.locator('img').getAttribute('src') ?? '', /^data:image\/png/);
  assert.equal(await page.title(), '(1!) Agentholm');

  await event({ session_id: 'obcy', hook_event_name: 'SessionEnd' });
  await demon.waitFor({ state: 'detached' });
  assert.equal(await page.title(), 'Agentholm');

  // Po odświeżeniu strona odtwarza stan z serwera.
  await page.reload();
  await page.locator('.roster strong', { hasText: 'Kowal' }).waitFor();

  // Przycisk przestawia panel i serwer na angielski, a wybór przetrwa odświeżenie.
  await page.getByRole('button', { name: 'English' }).click();
  await page.locator('.roster strong', { hasText: 'Smith' }).or(page.getByText('Chronicle')).first().waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Simulate activity' }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  await event({ session_id: 'obcy', hook_event_name: 'PermissionRequest', tool_name: 'Bash', demo_species: 'demon', demo_name: 'Demon' });
  await page.locator('.log li', { hasText: 'Asks for approval' }).first().waitFor();

  await page.setViewportSize({ width: 390, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(problems, []);
});
