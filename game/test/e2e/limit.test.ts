import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openGame } from './open.ts';

test('próg z menu zatrzymuje wyprawy, a prompt wraca do pola, dopóki gracz nie każe pracować dalej', { timeout: 100_000 }, async (t) => {
  const { page, state, embark, problems, base, token } = await openGame(t);
  await embark('/demo/sklep/.claude/worktrees/feat-eksport-csv', 'Eksport zamówień', 'Dodaj eksport');
  await page.goto(`${base}#${token}`);
  await page.locator('.quest.work').waitFor();
  const line = page.locator('.limit');
  assert.equal(await line.isVisible(), false, 'bez progu gra nie zagaduje o limicie');

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Claude Code', exact: true }).click();
  await page.locator('.row', { hasText: 'Okno pięciogodzinne' }).getByText(/teraz 6\d%, odnowi się/).waitFor();
  await page.getByLabel('Zatrzymaj przy: Okno pięciogodzinne').selectOption('90');
  await line.getByText(/^Plan Claude: 6\d%, stop przy 90%$/).waitFor();
  const resume = page.getByRole('switch', { name: 'Pracuj dalej po odnowieniu' });
  assert.equal(await resume.isChecked(), true);
  await resume.uncheck();
  await resume.check();
  if (process.platform === 'darwin') {
    const awake = page.getByRole('switch', { name: 'Nie usypiaj Maca' });
    assert.equal(await awake.isChecked(), true);
    await awake.uncheck();
  }
  await page.getByLabel('Zatrzymaj przy: Okno pięciogodzinne').selectOption('60');
  assert.equal(await resume.isChecked(), true);
  await page.keyboard.press('Escape');

  await line.getByText(/^Zatrzymane\..*próg to 60%.*ruszą same/).waitFor();
  await page.locator('.quest .status', { hasText: 'zatrzymane na limicie, ruszy po odnowieniu' }).waitFor();
  assert.equal(state().quests[0]!.state, 'ready');
  assert.equal(await page.locator('.bubble', { hasText: 'Mam zwój' }).filter({ visible: true }).count(), 0);

  await page.keyboard.press('Enter');
  const field = page.locator('.composer textarea');
  await field.fill('Popraw testy, zanim pójdziesz dalej');
  await page.keyboard.press('Enter');
  await page.locator('.toast.bad', { hasText: 'Twój próg to 60%' }).waitFor();
  await field.waitFor();
  assert.equal(await field.inputValue(), 'Popraw testy, zanim pójdziesz dalej');
  await page.keyboard.press('Escape');

  await page.keyboard.press('b');
  await page.locator('.projects button', { hasText: 'sklep' }).click();
  await page.getByLabel('Zadanie').fill('Dodaj rabaty');
  await page.keyboard.press('ControlOrMeta+Enter');
  await page.locator('.board .trouble', { hasText: 'Twój próg to 60%' }).waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('b');
  await page.locator('.projects button', { hasText: 'sklep' }).click();
  assert.equal(await page.getByLabel('Zadanie').inputValue(), 'Dodaj rabaty', 'zadanie czeka na tablicy');
  await page.keyboard.press('Escape');

  await page.keyboard.press('l');
  await line.getByText(/próg 60% pominięty do/).waitFor();
  assert.equal(await line.getByRole('button').isVisible(), false);
  assert.equal(state().quests[0]!.state, 'ready', 'nikt nie rusza sam');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.locator('.quest.work').waitFor();
  assert.deepEqual(problems, []);
});
