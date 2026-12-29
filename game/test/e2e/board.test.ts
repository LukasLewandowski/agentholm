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
