import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openGame } from './open.ts';

test('obóz: znak E przy tablicy, próba na arenie i pokrętła grafiki', { timeout: 100_000 }, async (t) => {
  const { page, state, embark, problems, base, token } = await openGame(t, { xp: 9000, talents: { blade: 5, guard: 5, whirl: 3 } });
  await embark('/demo/sklep', 'Suma w koszyku to NaN');
  await page.goto(`${base}#${token}`);
  await page.locator('.quests li').waitFor();

  // Kilka kroków w lewo i stoi się przy tablicy.
  await page.keyboard.down('a');
  await page.locator('.sign', { hasText: 'Nowa wyprawa' }).waitFor();
  await page.keyboard.up('a');
  await page.keyboard.press('e');
  await page.locator('dialog.board').waitFor();
  await page.keyboard.press('Escape');

  await page.keyboard.press('x');
  const tide = page.locator('.tide');
  await tide.getByText('Fala 1').waitFor();
  const deadline = Date.now() + 50_000;
  for (let i = 0; !(await tide.innerText()).includes('Fala 2'); i++) {
    assert.ok(Date.now() < deadline, 'pierwsza fala nie padła');
    await page.keyboard.press(i % 12 === 5 ? 'f' : ' ');
    await page.waitForTimeout(90);
  }
  await page.keyboard.press('Escape');
  await page.locator('.trial.active').waitFor({ state: 'detached' });
  assert.ok(state().hero.wave >= 1, 'rekord jest zapisany');

  // Druga próba czeka, gdy ktoś pisze.
  await page.keyboard.press('x');
  await page.keyboard.press('Enter');
  await tide.getByText('walka czeka na Ciebie').waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.keyboard.press('Escape');
  const menu = page.locator('dialog.menu');
  await menu.getByRole('button', { name: 'Średnia' }).click();
  await menu.getByLabel('Trawa').selectOption({ label: 'bez trawy' });
  const { quality, custom } = JSON.parse(await page.evaluate(() => localStorage.getItem('agentholm-scena')!));
  assert.deepEqual([quality, custom.grass, custom.shadow], ['custom', 0, 2048], 'własny zestaw zaczyna od wybranego poziomu');
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });

  await page.setViewportSize({ width: 390, height: 780 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'nic nie wystaje na telefonie');
  assert.ok((await page.screenshot()).length > 60_000, 'scena nadal się rysuje');
  assert.deepEqual(problems, []);
});
