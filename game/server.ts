#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { WebSocket } from 'ws';
import { followSystem, tr } from '../shared/lang.ts';
import { openBrowser } from '../server/guard.ts';
import type { Ask } from './server/acts.ts';
import { demoAgent, demoLands, openDemo } from './server/demo.ts';
import { findEngines } from './server/engine.ts';
import { macAwake } from './server/awake.ts';
import { createGame } from './server/game.ts';
import { realLands } from './server/lands.ts';
import { Store } from './server/store.ts';

followSystem();
/** Stały port, bo przeglądarka trzyma ustawienia gry osobno dla każdego. Demo ma swój, żeby nie zająć go prawdziwej grze. */
const GAME_PORT = Number(process.env.AGENTHOLM_GAME_PORT ?? 4060);
const HELP = tr(`Użycie: node server.ts [folder projektu] [opcje]

Bez folderu gra wraca do zapisanych wypraw. Z folderem otwiera w nim wyprawę.

  --resume <id>   podejmij rozmowę z Claude Code, także zaczętą w terminalu
  --port <numer>  domyślnie ${GAME_PORT}, demo ${GAME_PORT + 1}, a gdy zajęty, pierwszy wolny
  --no-open       nie otwieraj przeglądarki
  --demo          udawani agenci: niczego nie uruchamiają i nie zużywają limitu

Zapis gry leży w ~/.agentholm (zmienisz to przez AGENTHOLM_HOME).`, `Usage: node server.ts [project folder] [options]

Without a folder the game returns to your saved quests. With one, it opens a quest there.

  --resume <id>    pick up a Claude Code conversation, also one started in the terminal
  --port <number>  ${GAME_PORT} by default, ${GAME_PORT + 1} for the demo, or any free one when taken
  --no-open        do not open the browser
  --demo           scripted agents: they run nothing and use no plan limit

The game is saved in ~/.agentholm (change it with AGENTHOLM_HOME).`);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    resume: { type: 'string' }, port: { type: 'string' },
    'no-open': { type: 'boolean', default: false }, demo: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const folder = positionals[0] ? resolve(positionals[0]) : values.resume ? process.cwd() : null;
const staticDir = join(import.meta.dirname, 'dist');
if (!existsSync(join(staticDir, 'index.html'))) fail(tr(`Najpierw zbuduj grę: npm run build --prefix ${import.meta.dirname}`, `Build the game first: npm run build --prefix ${import.meta.dirname}`));

const home = resolve(process.env.AGENTHOLM_HOME ?? join(homedir(), '.agentholm'));
const lock = join(home, 'gra.json.lock');

/** Dwie gry naraz nadpisywałyby sobie zapis, więc druga tylko przekazuje folder pierwszej i znika. */
async function joinRunning(): Promise<void> {
  let running: { pid: number; url: string };
  try {
    running = JSON.parse(readFileSync(lock, 'utf8')) as typeof running;
    process.kill(running.pid, 0);
  } catch {
    return; // Nic nie działa albo poprzednia gra padła i zostawiła po sobie plik.
  }
  const { origin, hash } = new URL(running.url);
  const answered = await new Promise<boolean>((done) => {
    const socket = new WebSocket(`${origin.replace('http', 'ws')}/ws`, { origin, handshakeTimeout: 3000 });
    socket.on('error', () => done(false));
    // Na tym porcie jest już ktoś inny i nie zna naszego tokenu.
    socket.on('close', () => done(false));
    socket.on('open', () => socket.send(JSON.stringify({ type: 'hello', token: hash.slice(1) })));
    socket.on('message', (data) => {
      const message = JSON.parse(String(data)) as { type: string; error?: string };
      if (message.type === 'reply' && message.error) fail(message.error);
      if (message.type === 'snapshot' && folder) return socket.send(JSON.stringify({ type: 'ask', id: 1, act: { act: 'welcome', path: folder, resume: values.resume ?? null } satisfies Ask }));
      if (message.type !== 'snapshot' && message.type !== 'reply') return;
      socket.close();
      done(true);
    });
  });
  if (!answered) return;
  console.log(tr(`Gra już działa: ${running.url}`, `The game is already running: ${running.url}`));
  if (!values['no-open']) openBrowser(running.url);
  if (process.send) await new Promise<void>((sent) => { process.send!({ url: running.url }, () => sent()); });
  process.exit(0);
}
if (!values.demo) await joinRunning();

const store = new Store(values.demo ? null : join(home, 'gra.json'));
if (store.trouble) console.error(store.trouble);
const { app, guild } = createGame({
  staticDir, store, demo: values.demo, engines: await findEngines(store.data.engine),
  ...(values.demo ? { run: demoAgent(), lands: demoLands } : { run: query, lands: realLands, awake: macAwake() }),
});
if (!values.demo && !guild.engines.installed && !guild.engines.bundled) console.error(tr('Nie widzę Claude Code. Zainstaluj je albo uruchom npm install w folderze gry.', 'Claude Code not found. Install it or run npm install in the game folder.'));

app.server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') fail(String(error));
  if (values.port !== undefined) fail(tr(`Port ${values.port} jest zajęty. Podaj inny albo pomiń --port.`, `Port ${values.port} is taken. Try another one or leave out --port.`));
  app.server.listen(0, '127.0.0.1');
});
app.server.on('listening', async () => {
  const url = `http://localhost:${(app.server.address() as AddressInfo).port}/#${app.token}`;
  if (values.demo) await openDemo(guild);
  else {
    mkdirSync(home, { recursive: true });
    writeFileSync(lock, JSON.stringify({ pid: process.pid, url }), { mode: 0o600 });
    if (folder) await guild.welcome(folder, values.resume ?? null).catch((error: Error) => fail(error.message));
  }
  console.log(tr(`${values.demo ? 'Demo gry' : 'Gra'}: ${url}\nLink zawiera token, który pozwala sterować agentami. Nie udostępniaj go.`, `${values.demo ? 'Game demo' : 'Game'}: ${url}\nThe link contains a token that can control your agents. Do not share it.`));
  if (!values['no-open']) openBrowser(url);
  process.send?.({ url }); // Ekran startowy czeka na link.
});
app.server.listen(Number(values.port ?? (values.demo ? GAME_PORT + 1 : GAME_PORT)), '127.0.0.1');

let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  guild.close();
  if (!values.demo) rmSync(lock, { force: true });
  void app.close().then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// Ekran startowy zniknął bez pożegnania: agent nie może zostać bez opieki.
process.on('disconnect', stop);
