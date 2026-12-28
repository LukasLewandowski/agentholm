import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openGame } from './open.ts';

test('V przełącza trzy widoki: mysz obraca rycerza, a okna dostają kursor z powrotem', { timeout: 60_000 }, async (t) => {
  const { page, embark, reach, problems, base, token } = await openGame(t);
  await embark('/demo/sklep', 'Suma w koszyku to NaN');
  await page.goto(`${base}#${token}`);
  await page.locator('.quests li').waitFor();
  const aiming = page.locator('.sight.aiming');
  const crosshair = page.locator('.sight i');
  const cursorBack = () => page.waitForFunction(() => document.pointerLockElement === null);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('agentholm-gra')!).view);

  await page.mouse.move(1200, 450);
  await page.keyboard.press('v');
  await aiming.waitFor({ state: 'attached' });
  assert.equal(await saved(), 'behind');
  assert.equal(await crosshair.isVisible(), false, 'na środku stoi rycerz');
  // Ćwierć obrotu w lewo i prosto przed siebie: tam stoi tablica.
  await page.mouse.move(1200 - Math.PI / 2 / 0.0022, 450, { steps: 10 });
  await page.keyboard.down('w');
  await reach('Nowa wyprawa');
  await page.keyboard.up('w');

  await page.keyboard.press('v');
  await crosshair.waitFor();
  assert.equal(await saved(), 'within');
  await aiming.waitFor({ state: 'attached' });
  await page.keyboard.press('e');
  await page.locator('dialog.board').waitFor();
  await cursorBack();
  assert.equal(await page.getByText('Kliknij, żeby rozglądać się myszą').isVisible(), false, 'przy tablicy ta podpowiedź tylko by myliła');
  await page.keyboard.press('Escape');
  await aiming.waitFor({ state: 'attached' });

  // Esc oddaje kursor i nic poza tym, a klik w scenę znowu go przejmuje.
  await page.keyboard.press('Escape');
  await page.getByText('Kliknij, żeby rozglądać się myszą').waitFor();
  assert.equal(await page.locator('dialog.menu').isVisible(), false);
  await page.mouse.click(900, 450);
  await aiming.waitFor({ state: 'attached' });

  await page.keyboard.press('v');
  await cursorBack();
  assert.equal(await saved(), 'above');
  assert.ok((await page.screenshot()).length > 60_000, 'scena nadal się rysuje');
  assert.deepEqual(problems, []);
});

test('widok z oczu zapisany w ustawieniach działa od startu i czeka na klik', { timeout: 60_000 }, async (t) => {
  const { page, embark, problems, base, token } = await openGame(t);
  await page.addInitScript(() => localStorage.setItem('agentholm-gra', '{"muted":true,"view":"within"}'));
  await embark('/demo/sklep', 'Suma w koszyku to NaN');
  await page.goto(`${base}#${token}`);
  await page.getByText('Kliknij, żeby rozglądać się myszą').waitFor();
  await page.mouse.click(900, 450);
  await page.locator('.sight.aiming').waitFor({ state: 'attached' });

  // Zmieniony w menu działa tak samo jak klawiszem.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const menu = page.locator('dialog.menu');
  await menu.getByRole('button', { name: 'Sterowanie' }).click();
  await menu.getByLabel('Widok').selectOption('z góry');
  await menu.getByRole('button', { name: 'Wróć do gry' }).click();
  await page.getByText('Kliknij, żeby rozglądać się myszą').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.pointerLockElement), null);
  assert.deepEqual(problems, []);
});
