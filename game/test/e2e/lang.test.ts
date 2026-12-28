import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openGame } from './open.ts';

const POLISH = /[ąćęłńóśźż]/i;

/** Angielska przeglądarka: żadne okno gry nie pokazuje polskiego tekstu. Menu przełącza język i pamięta wybór. */
test('gra po angielsku, z przełączeniem na polski w menu', { timeout: 100_000 }, async (t) => {
  const { page, embark, problems, base, token } = await openGame(t, { xp: 4000, relics: ['cloak-moss', 'aura-fireflies'] }, 'en-US');
  await embark('/demo/shop', 'Cart total is NaN', 'Fix the total');
  await page.goto(`${base}#${token}`);
  await page.getByRole('button', { name: 'New quest' }).waitFor();
  await page.locator('.petition', { hasText: 'asks for approval' }).waitFor();

  const clean = async (what: string) => {
    // Nazwa przełącznika jest w obu językach celowo.
    const text = (await page.evaluate(() => document.body.innerText)).replaceAll('Język / Language', '');
    assert.doesNotMatch(text, POLISH, what);
  };
  await clean('prośba o zgodę');
  await page.keyboard.press('t');
  for (const [key, sign] of [['c', 'Talents'], ['b', 'Main folder'], ['r', 'Conversation'], ['g', 'since the last commit']] as const) {
    await page.keyboard.press(key);
    if (key === 'b') await page.locator('.projects button', { hasText: 'shop' }).click();
    await page.getByText(sign).filter({ visible: true }).first().waitFor();
    await clean(sign);
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('Escape');
  for (const tab of ['Sound and text', 'Claude Code', 'Controls', 'Graphics', 'Sound and text']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await clean(tab);
  }

  await page.getByLabel('Język / Language').selectOption('pl');
  await page.getByRole('button', { name: 'Nowa wyprawa' }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Nowa wyprawa' }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'pl');
  assert.deepEqual(problems, []);
});
