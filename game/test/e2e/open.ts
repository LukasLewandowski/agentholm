import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { demoAgent, demoLands } from '../../server/demo.ts';
import { createGame } from '../../server/game.ts';
import type { Lands } from '../../server/lands.ts';
import { Store } from '../../server/store.ts';
import type { ServerMessage } from '../../shared/protocol.ts';
import type { Hero } from '../../shared/rpg.ts';

/** Zbudowana gra z udawanymi agentami w prawdziwym Chrome. `problems` zbiera błędy z konsoli. */
export async function openGame(t: TestContext, hero: Partial<Hero> = {}, locale = 'pl-PL', own: Partial<Lands> = {}) {
  const store = new Store(null);
  Object.assign(store.data.hero, hero);
  // Przy długiej historii lista projektów wczytuje się chwilę, a szybkie palce nie czekają.
  const lands = { ...demoLands, projects: (known: Parameters<typeof demoLands.projects>[0]) => sleep(400).then(() => demoLands.projects(known)), ...own };
  const { app, guild } = createGame({
    staticDir: join(import.meta.dirname, '../../dist'), store, demo: true, run: demoAgent(0.3), lands,
    engines: { chosen: 'installed', installed: { version: '2.1.356', path: '~/.local/bin/claude' }, bundled: '2.1.356' },
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(() => {
    guild.close();
    return app.close();
  });

  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale });
  page.setDefaultTimeout(15_000);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.addInitScript(() => {
    if (!location.protocol.startsWith('http')) return;
    localStorage.setItem('agentholm-scena', localStorage.getItem('agentholm-scena') ?? '{"quality":"low"}');
    localStorage.setItem('agentholm-gra', '{"muted":true}');
  });

  const embark = (path: string, title: string, task = '') => guild.act({ act: 'embark', path, title, task, branch: null, from: null, resume: null, model: null, effort: null, mode: 'default' });
  const state = () => guild.snapshot() as Extract<ServerMessage, { type: 'snapshot' }>;
  /** Czeka, aż rycerz stanie przy czymś, co otwiera klawisz E. Patrzy co klatkę, bo w biegu mija to w pół sekundy. */
  const reach = (what: string) => page.waitForFunction((text) => {
    const sign = document.querySelector<HTMLElement>('.sign');
    return sign !== null && !sign.hidden && sign.textContent!.includes(text);
  }, what);
  return { page, state, embark, reach, problems, base: `http://localhost:${(app.server.address() as AddressInfo).port}/`, token: app.token };
}
