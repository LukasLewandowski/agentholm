import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import { demoLands } from '../../server/demo.ts';
import type { Lands } from '../../server/lands.ts';
import { openGame } from './open.ts';

/** Gra z otwartą tablicą i wybranym sklepem. */
async function openBoard(t: TestContext, own: Partial<Lands>) {
  const game = await openGame(t, {}, 'pl-PL', own);
  await game.page.goto(`${game.base}#${game.token}`);
  await game.page.locator('.projects button', { hasText: 'sklep' }).click();
  await game.page.getByText('Główny folder').waitFor();
  return game;
}

test('w drogę do nowego worktree: tablica mówi, co się dzieje, a po porażce oddaje zadanie', { timeout: 60_000 }, async (t) => {
  const forks: { resolve: () => void; reject: (error: Error) => void }[] = [];
  const { page, state, problems } = await openBoard(t, {
    fork: async (...args) => {
      await new Promise<void>((resolve, reject) => { forks.push({ resolve, reject }); });
      return demoLands.fork(...args);
    },
  });
  await page.getByLabel('Zadanie').fill('Dodaj eksport');
  await page.getByText('Nowy worktree').click();
  await page.locator('.plan .yes').click();
  const progress = page.getByRole('status').filter({ hasText: 'Zakładam worktree dodaj-eksport od gałęzi main… 1 s' });
  await progress.waitFor();
  assert.match(await page.locator('.plan .yes').innerText(), /^Wyruszam…/);
  forks[0]!.reject(new Error('Dysk pełny'));
  await page.getByRole('alert').filter({ hasText: 'Dysk pełny' }).waitFor();
  assert.equal(await page.locator('.progress').isVisible(), false);
  assert.match(await page.locator('.plan .yes').innerText(), /^Wyrusz/);
  assert.equal(await page.getByLabel('Zadanie').inputValue(), 'Dodaj eksport');

  await page.locator('.plan .yes').click();
  await progress.waitFor();
  forks[1]!.resolve();
  await page.locator('.board').waitFor({ state: 'hidden' });
  assert.equal(state().quests.length, 1);
  assert.deepEqual(problems, []);
});

test('na tablicy wygląda na wybrane tylko jedno miejsce', { timeout: 60_000 }, async (t) => {
  // Przy dwóch gałęziach jest lista „od której”, a jej wybrana pozycja też jest dla CSS zaznaczona.
  const { page, problems } = await openBoard(t, { survey: async (path) => ({ ...await demoLands.survey(path), bases: ['main', 'develop'] }) });
  const lit = () => page.locator('.places > label').evaluateAll((rows) => {
    const colors = rows.map((row) => getComputedStyle(row).backgroundColor);
    return rows.filter((_, i) => colors.filter((color) => color === colors[i]).length === 1).map((row) => row.querySelector('strong')!.textContent);
  });
  assert.ok(await page.locator('.places > label').count() > 2);
  assert.deepEqual(await lit(), ['Główny folder']);
  await page.getByText('Nowy worktree').click();
  assert.deepEqual(await lit(), ['Nowy worktree']);
  assert.deepEqual(problems, []);
});

test('nowa nazwa wyprawy: Enter zapisuje, Esc cofa, a strona nie zgłasza błędu', { timeout: 60_000 }, async (t) => {
  const { page, embark, state, problems, base, token } = await openGame(t);
  await embark('/demo/sklep', 'Suma koszyka to NaN');
  await page.goto(`${base}#${token}`);
  await page.locator('.quest').waitFor();
  await page.keyboard.press('r');
  const field = page.getByLabel('Nazwa wyprawy');
  for (const [text, key, title] of [['Koszyk', 'Enter', 'Koszyk'], ['Pomyłka', 'Escape', 'Koszyk'], ['Kasa', 'Tab', 'Kasa']] as const) {
    await page.getByRole('button', { name: 'Zmień nazwę wyprawy' }).click();
    await field.fill(text);
    await field.press(key);
    await page.locator('.quest strong', { hasText: title }).waitFor({ state: 'attached' });
    assert.equal(await field.count(), 0);
    assert.equal(state().quests[0]!.title, title);
  }
  assert.deepEqual(problems, []);
});

test('po kliknięciu myszą Enter otwiera pole do pisania, a z klawiatury naciska przycisk', { timeout: 60_000 }, async (t) => {
  const { page, embark, problems, base, token } = await openGame(t);
  await embark('/demo/sklep', 'Suma koszyka to NaN');
  await embark('/demo/dokumentacja', 'Krótszy przewodnik');
  await page.goto(`${base}#${token}`);
  await page.locator('.quest .face').nth(1).click();
  await page.locator('.quest.active', { hasText: 'Krótszy przewodnik' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
  // Zamknięte okno oddaje fokus temu, kto je otworzył. Po kliknięciu nie ma komu.
  await page.getByRole('button', { name: 'Nowa wyprawa' }).click();
  await page.locator('.board').waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await page.locator('.composer textarea').waitFor();
  assert.equal(await page.locator('.board').isVisible(), false);
  await page.keyboard.press('Escape');

  await page.locator('.quest .face').first().focus();
  await page.keyboard.press('Enter');
  await page.locator('.quest.active', { hasText: 'Suma koszyka to NaN' }).waitFor();
  assert.deepEqual(problems, []);
});
