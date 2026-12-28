import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_IMAGE_BYTES } from '../../shared/protocol.ts';
import { openGame } from './open.ts';

/** Cała praca z klawiatury: prompt, zwój, zgoda, druga wyprawa z tablicy i relikt na koniec. */
test('od promptu przez zwój i zgodę do nagrody', { timeout: 100_000 }, async (t) => {
  const { page, state, embark, problems, base, token } = await openGame(t);
  await embark('/demo/sklep', 'Suma w koszyku to NaN');

  await page.goto(`${base}#zly-token`);
  await page.getByText('Ta karta ma stary klucz').waitFor();
  await page.goto('about:blank');
  await page.goto(`${base}#${token}`);
  const quests = page.locator('.quests li');
  await quests.filter({ hasText: 'Suma w koszyku to NaN' }).waitFor();
  assert.equal(new URL(page.url()).hash, '', 'token znika z paska adresu');

  await page.keyboard.press('Enter');
  const prompt = page.getByLabel('Prompt');
  await prompt.pressSequentially('@');
  await page.locator('#hints li', { hasText: 'README.md' }).waitFor();
  // Reszta nazwy i Tab w jednej chwili: serwer nie zdąży odpowiedzieć, a i tak musi wejść ten plik.
  await prompt.evaluate((field: HTMLTextAreaElement) => {
    field.setRangeText('tabela', 1, 1, 'end');
    field.dispatchEvent(new InputEvent('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }));
  });
  assert.equal(await prompt.inputValue(), '@src/tabela.tsx ');
  // Po komendzie zostaje sam pasek, więc nowy poziom musi być widać właśnie na nim.
  await page.locator('.box .effort', { hasText: 'effort: high' }).waitFor();
  await prompt.fill('/effort xhigh');
  await page.keyboard.press('Enter');
  await page.locator('.bar .effort', { hasText: 'effort: xhigh' }).waitFor();
  await page.keyboard.press('r');
  await page.locator('.knobs .effort', { hasText: 'effort: xhigh' }).waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await prompt.fill('Suma w koszyku to NaN, napraw');
  // Zrzut ekranu cięższy niż limit i Enter tuż po wklejeniu: gra go zmniejsza i wysyła razem z tekstem.
  const weight = await prompt.evaluate(async (field: HTMLTextAreaElement) => {
    const canvas = new OffscreenCanvas(3024, 1964);
    const context = canvas.getContext('2d')!;
    const pixels = context.createImageData(canvas.width, canvas.height);
    const words = new Uint32Array(pixels.data.buffer);
    // Szum, bo gładki obrazek PNG ściska prawie do zera.
    for (let i = 0, seed = 1; i < words.length; i++) words[i] = (seed = Math.imul(seed, 1664525) + 1013904223) | 0xff_f0_f0_f0;
    context.putImageData(pixels, 0, 0);
    const files = new DataTransfer();
    files.items.add(new File([await canvas.convertToBlob({ type: 'image/png' })], 'zrzut.png', { type: 'image/png' }));
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: files, cancelable: true }));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    return files.files[0]!.size;
  });
  assert.ok(weight > MAX_IMAGE_BYTES, `obrazek próbny waży tylko ${weight}`);
  await page.getByRole('button', { name: /Nowe zwoje: 1/ }).waitFor();
  await page.keyboard.press('r');
  await page.locator('.parchment h3', { hasText: 'Pętla wychodzi o krok za daleko' }).waitFor();
  assert.ok(await page.locator('.parchment .hljs-keyword').count() > 0, 'kod jest pokolorowany');
  await page.keyboard.press('Escape');

  const petition = page.locator('.petition');
  await petition.getByText('Claude prosi o zgodę: Edit').waitFor();
  assert.match(await petition.locator('.del').innerText(), /<= ceny\.length/);
  assert.match(await petition.locator('.scope').innerText(), /wszystkie edycje plików w tej sesji/);
  await page.waitForTimeout(600);

  // Litery w polu promptu nie mogą niczego zatwierdzić.
  await page.keyboard.press('Enter');
  await page.keyboard.type('tnt');
  assert.equal(state().petitions.length, 1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await petition.waitFor({ state: 'hidden' });

  // Zielone testy dają doświadczenie i pierwszą rozbudowę areny, a bohater czeka ze zwojem.
  await page.locator('.toast', { hasText: 'Testy przechodzą' }).waitFor();
  await page.locator('.toast', { hasText: 'Obóz rośnie' }).getByText('Arena').waitFor();
  await page.locator('.bubble', { hasText: 'Mam zwój dla Ciebie' }).waitFor();
  await page.keyboard.press('r');
  await page.locator('.parchment', { hasText: 'testy przechodzą: 12 z 12' }).waitFor();
  await page.getByRole('button', { name: 'Rozmowa', exact: true }).click();
  await page.locator('.talk .tool', { hasText: 'npm test' }).waitFor();
  await page.keyboard.press('Escape');

  // Druga wyprawa z tablicy, w innym projekcie.
  await page.keyboard.press('b');
  await page.getByLabel('Projekt').fill('dok');
  await page.keyboard.press('Enter');
  await page.getByLabel('Zadanie').fill('Skróć przewodnik');
  await page.keyboard.press('ControlOrMeta+Enter');
  await quests.nth(1).filter({ hasText: 'dokumentacja' }).waitFor();
  await petition.getByText('Claude pyta').waitFor();
  await petition.getByLabel('Klient').check();
  await petition.getByRole('button', { name: 'Odpowiedz' }).click();
  await page.locator('.toast', { hasText: 'Pull request' }).waitFor();
  await page.locator('.toast', { hasText: 'Awans' }).getByText('Poziom 2').waitFor();

  await page.keyboard.press('r');
  await page.getByRole('button', { name: 'Zakończ wyprawę' }).click();
  await page.getByRole('button', { name: 'Ukończona' }).click();
  await page.locator('dialog.reward').getByRole('button', { name: 'Załóż' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.quests li').length === 1);
  const { hero } = state();
  assert.equal(Object.keys(hero.worn).length, 1);
  assert.deepEqual([hero.tally.tests, hero.tally.pr, hero.tally.quest], [1, 1, 1]);

  // Po odświeżeniu karta pamięta token, a serwer rozmowę.
  await page.reload();
  await quests.first().waitFor();
  await page.keyboard.press('r');
  await page.getByRole('button', { name: 'Rozmowa', exact: true }).click();
  await page.locator('.talk .prompt', { hasText: 'Ty, obrazków: 1' }).getByText('Suma w koszyku to NaN, napraw').waitFor();
  assert.deepEqual(problems, []);
});
