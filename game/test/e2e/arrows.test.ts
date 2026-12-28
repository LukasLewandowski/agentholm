import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VIEWS } from '../../src/prefs.ts';
import { openGame } from './open.ts';

for (const [view, name] of Object.entries(VIEWS)) {
  test(`sama klawiatura, widok ${name}: strzałka w bok obraca, a w górę prowadzi`, { timeout: 60_000 }, async (t) => {
    const { page, embark, reach, problems, base, token } = await openGame(t);
    await page.addInitScript((saved) => localStorage.setItem('agentholm-gra', JSON.stringify({ muted: true, view: saved })), view);
    await embark('/demo/sklep', 'Suma w koszyku to NaN');
    await page.goto(`${base}#${token}`);
    await page.locator('.quests li').waitFor();
    assert.equal(await page.locator('.sight i').isVisible(), view === 'within', 'celownik nie czeka na mysz, a zza pleców go nie ma');

    // Tablica stoi po lewej, ćwierć obrotu od rycerza. Idąc bokiem, byłby już przy niej.
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(590);
    await page.keyboard.up('ArrowLeft');
    assert.equal(await page.locator('.sign').isVisible(), false, 'sam obrót nie rusza rycerza z miejsca');
    await page.keyboard.down('ArrowUp');
    await reach('Nowa wyprawa');
    await page.keyboard.up('ArrowUp');
    assert.deepEqual(problems, []);
  });
}
