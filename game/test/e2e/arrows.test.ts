import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openGame } from './open.ts';

for (const eyes of [false, true]) {
  test(`sama klawiatura, widok ${eyes ? 'z pierwszej osoby' : 'z góry'}: strzałka w bok obraca, a w górę prowadzi`, { timeout: 60_000 }, async (t) => {
    const { page, embark, problems, base, token } = await openGame(t);
    await page.addInitScript((on) => localStorage.setItem('agentholm-gra', JSON.stringify({ muted: true, eyes: on })), eyes);
    await embark('/demo/sklep', 'Suma w koszyku to NaN');
    await page.goto(`${base}#${token}`);
    await page.locator('.quests li').waitFor();
    assert.equal(await page.locator('.sight i').isVisible(), eyes, 'celownik nie czeka na mysz');

    // Tablica stoi po lewej, ćwierć obrotu od rycerza. Idąc bokiem, byłby już przy niej.
    const board = page.locator('.sign', { hasText: 'Nowa wyprawa' });
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(590);
    await page.keyboard.up('ArrowLeft');
    assert.equal(await board.isVisible(), false, 'sam obrót nie rusza rycerza z miejsca');
    await page.keyboard.down('ArrowUp');
    await board.waitFor();
    await page.keyboard.up('ArrowUp');
    assert.deepEqual(problems, []);
  });
}
