import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Actor, ServerMessage } from '../../shared/protocol.ts';
import { openGame } from './open.ts';

test('trzy wyprawy w jednym miejscu: dymki nie leżą na sobie ani pod panelami', { timeout: 60_000 }, async (t) => {
  const { page, embark, problems, base, token } = await openGame(t);
  const says = ['Testy: koszyk i zamówienia', 'Buduje: wersja produkcyjna sklepu', 'Wysyła: gałąź z eksportem do CSV'];
  const lines = new Map<string, string>();
  // Prawdziwe demo, tylko bohaterowie nie schodzą z areny i mówią bez przerwy.
  const hold = (actor: Actor): Actor => {
    if (actor.role !== 'hero') return actor;
    if (!lines.has(actor.id)) lines.set(actor.id, says[lines.size]!);
    return { ...actor, location: 'arena', status: 'working', attention: false, bubble: lines.get(actor.id)! };
  };
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((data) => {
      const message = JSON.parse(String(data)) as ServerMessage;
      if (message.type === 'actor') message.actor = hold(message.actor);
      if (message.type === 'snapshot') message.actors = message.actors.map(hold);
      socket.send(JSON.stringify(message));
    });
  });
  for (const title of ['Suma w koszyku to NaN', 'Eksport zamówień do CSV', 'Nowy przewodnik']) await embark('/demo/sklep', title);
  await page.goto(`${base}#${token}`);
  await page.locator('.quests li').nth(2).waitFor();

  /** Ile dymków widać i co na czym leży. */
  const look = () => page.evaluate(() => {
    const boxes = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter((node) => node.offsetWidth > 0).map((node) => ({ says: node.className === 'hud' ? 'panel' : node.textContent!, box: node.getBoundingClientRect() }));
    const bubbles = boxes('.bubble');
    const clashes = bubbles.flatMap((one, i) => [...boxes('.hud, .composer'), ...bubbles.slice(i + 1)]
      .filter(({ box }) => one.box.left < box.right - 1 && box.left < one.box.right - 1 && one.box.top < box.bottom - 1 && box.top < one.box.bottom - 1)
      .map((other) => `${one.says} × ${other.says}`));
    return { shown: bubbles.length, clashes: clashes.concat(bubbles.filter(({ box }) => box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight).map(({ says }) => `${says} poza ekranem`)) };
  });

  await page.keyboard.down('a');
  await page.waitForTimeout(700);
  await page.keyboard.up('a');
  let x = 1200;
  await page.mouse.move(x, 450);
  await page.waitForTimeout(800);
  const above = await look();
  assert.deepEqual(above, { shown: 3, clashes: [] }, 'z góry');

  // Zza pleców i z pierwszej osoby obrót przesuwa bohaterów przez cały ekran, także za listę wypraw.
  for (const view of ['zza pleców', 'z pierwszej osoby']) {
    await page.keyboard.press('v');
    await page.locator('.sight.aiming').waitFor({ state: 'attached' });
    let most = 0;
    for (const turn of view === 'zza pleców' ? [0.9, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15] : [0, -0.15, -0.15, -0.15, -0.15, -0.15, -0.15]) {
      x -= turn / 0.0022;
      await page.mouse.move(x, 450, { steps: 5 });
      await page.waitForTimeout(700);
      const { shown, clashes } = await look();
      assert.deepEqual(clashes, [], view);
      most = Math.max(most, shown);
    }
    assert.equal(most, 3, `${view}: wszyscy trzej mówią naraz`);
  }
  assert.deepEqual(problems, []);
});
