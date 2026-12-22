#!/usr/bin/env node
import { existsSync, statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { getSessionMessages, query } from '@anthropic-ai/claude-agent-sdk';
import { openBrowser } from '../server/guard.ts';
import { demoAgent } from './server/demo.ts';
import { createGame } from './server/game.ts';

const HELP = `Użycie: node server.ts [folder projektu] [opcje]

  --resume <id>   wznów sesję Claude Code, także zaczętą w terminalu
  --model <nazwa> model głównego agenta (domyślnie z Twoich ustawień)
  --port <numer>  domyślnie 4060
  --no-open       nie otwieraj przeglądarki
  --demo          udawany agent: niczego nie uruchamia i nie zużywa limitu`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    resume: { type: 'string' }, model: { type: 'string' }, port: { type: 'string', default: '4060' },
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

const cwd = resolve(positionals[0] ?? process.cwd());
if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) fail(`Nie ma takiego folderu: ${cwd}`);
const staticDir = join(import.meta.dirname, 'dist');
if (!existsSync(join(staticDir, 'index.html'))) fail(`Najpierw zbuduj grę: npm run build --prefix ${import.meta.dirname}`);

const { app, world, session } = createGame({
  staticDir, cwd, resume: values.resume, model: values.model,
  ...(values.demo ? { run: demoAgent(), residents: async (agents) => agents } : { run: query }),
});

if (values.resume && !values.demo) {
  for (const { type, message, parent_tool_use_id } of await getSessionMessages(values.resume, { dir: cwd })) {
    const { content } = message as { content: string | { type: string; text?: string }[] };
    const text = typeof content === 'string' ? content : content.filter((b) => b.type === 'text').map((b) => b.text).join('\n\n');
    // <command-name>, [Request interrupted…] i podobne to notatki Claude Code, nie słowa rozmowy.
    if (type !== 'system' && !parent_tool_use_id && text.trim() && !/^(<|\[Request interrupted)/.test(text)) world.recall(type, text);
  }
}

app.server.on('error', (error: NodeJS.ErrnoException) => {
  fail(error.code === 'EADDRINUSE' ? `Port ${values.port} jest zajęty. Podaj inny: --port 4061` : String(error));
});
app.server.listen(Number(values.port), '127.0.0.1', () => {
  const url = `http://localhost:${(app.server.address() as AddressInfo).port}/#${app.token}`;
  console.log(`${values.demo ? 'Demo' : 'Projekt'}: ${cwd}\nGra: ${url}\nLink zawiera token, który pozwala sterować agentem. Nie udostępniaj go.`);
  if (!values['no-open']) openBrowser(url);
  process.send?.({ url }); // Ekran startowy czeka na link.
  session.start().catch(() => {}); // Powód trafia do rozmowy w grze.
});

let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  const id = world.realm.sessionId;
  if (id && !values.demo) console.log(`\nWznowisz tę rozmowę przez --resume ${id}`);
  session.close();
  void app.close().then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// Ekran startowy zniknął bez pożegnania: agent nie może zostać bez opieki.
process.on('disconnect', stop);
