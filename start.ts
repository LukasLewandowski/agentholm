import { type ChildProcess, type StdioOptions, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { type Lang, followSystem, lang, tr } from './shared/lang.ts';
import { openBrowser } from './server/guard.ts';
import { createLauncher } from './server/launcher.ts';
import type { Missing } from './shared/start.ts';

followSystem();
const HELP = tr(`Użycie: npm start                                ekran startowy z wyborem trybu
        npm start -- watch                       od razu podgląd
        npm start -- play [folder] [opcje gry]   od razu gra

  --no-open   nie otwieraj przeglądarki`, `Usage: npm start                                    the start screen, where you choose a mode
       npm start -- watch                           straight to Watch mode
       npm start -- play [folder] [game options]    straight to the game

  --no-open   do not open the browser`);

const ROOT = import.meta.dirname;
const GAME = join(ROOT, 'game/server.ts');
const VIEWER_PORT = Number(process.env.AGENTHOLM_PORT ?? 4040);
const START_PORT = Number(process.env.AGENTHOLM_START_PORT ?? 4042);
const GAME_START_MS = 20_000;
const STOP_MS = 5000;
/** npm przechodzi do folderu Agentholm. To jest folder, z którego naprawdę go wywołano. */
const CALLED_FROM = process.env.INIT_CWD ?? process.cwd();

const args = process.argv.slice(2);
const open = !args.includes('--no-open');
const children = new Set<ChildProcess>();

switch (args.find((a) => a !== '--no-open')) {
  case undefined: await startScreen(); break;
  case 'watch': await watch(); break;
  case 'play': play(args.slice(args.indexOf('play') + 1)); break;
  default:
    console.log(HELP);
    process.exit(args.includes('--help') || args.includes('-h') ? 0 : 1);
}

function run(script: string, params: string[], stdio: StdioOptions): ChildProcess {
  const child = spawn(process.execPath, [script, ...params], { stdio, cwd: CALLED_FROM, env: { ...process.env, AGENTHOLM_LANG: lang() } });
  children.add(child);
  child.once('exit', () => children.delete(child));
  return child;
}

/** Jeden tryb bez ekranu startowego: kończymy razem z nim i z jego kodem wyjścia. */
function follow(child: ChildProcess): void {
  child.once('exit', (code) => process.exit(code ?? 0));
  process.on('SIGINT', () => {}); // Ctrl+C dostaje też dziecko i samo sprząta.
  process.on('SIGTERM', () => child.kill('SIGTERM'));
}

async function watch(): Promise<void> {
  follow(run(join(ROOT, 'server.ts'), [], 'inherit'));
  if (open && (await viewerAnswers(5000))) openBrowser(`http://localhost:${VIEWER_PORT}`);
}

function play(params: string[]): void {
  const lack = missing();
  if (lack) {
    console.error(tr(`Gra nie jest gotowa. Uruchom w ${ROOT}:\n  ${lack === 'install' ? 'npm install --prefix game && ' : ''}npm run build --prefix game`, `The game is not ready. In ${ROOT} run:\n  ${lack === 'install' ? 'npm install --prefix game && ' : ''}npm run build --prefix game`));
    process.exit(1);
  }
  // Bez folderu gra wchodzi tam, skąd ją wywołano. Z samego repo Agentholm wraca do zapisanych wypraw.
  const folder = params.some((p) => !p.startsWith('-')) || CALLED_FROM === ROOT ? [] : [CALLED_FROM];
  follow(run(GAME, [...folder, ...params, ...(open || params.includes('--no-open') ? [] : ['--no-open'])], 'inherit'));
}

async function startScreen(): Promise<void> {
  const staticDir = join(ROOT, 'dist');
  if (!existsSync(join(staticDir, 'start.html'))) {
    console.error(tr('Najpierw zbuduj Agentholm: npm run build', 'Build Agentholm first: npm run build'));
    process.exit(1);
  }

  // Podgląd rusza od razu, żeby zbierał zdarzenia z hooków także przed wyborem. Działającego nie dublujemy.
  let watching = await viewerAnswers(0);
  if (!watching) {
    run(join(ROOT, 'server.ts'), [], ['ignore', 'inherit', 'inherit', 'ipc']).once('exit', () => { watching = false; });
    watching = await viewerAnswers(5000);
  }

  /** Demo opowiada swoją historię w języku, w którym ruszyło, więc każdy język ma własne. */
  const demos = new Map<Lang, Promise<string>>();
  const launcher = createLauncher({
    staticDir,
    missing,
    viewer: () => (watching ? `http://localhost:${VIEWER_PORT}` : null),
    folder: CALLED_FROM === ROOT ? null : CALLED_FROM,
    // Druga prawdziwa gra sama odda folder pierwszej i zwróci jej link, więc pilnujemy tylko demo.
    play: ({ folder, demo }) => {
      if (demo) {
        const language = lang();
        const running = demos.get(language) ?? startGame(['--demo'], () => demos.delete(language));
        demos.set(language, running);
        return running;
      }
      return startGame(folder ? [folder] : [], () => {});
    },
  });

  launcher.server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EADDRINUSE') throw error;
    launcher.server.listen(0, '127.0.0.1');
  });
  launcher.server.on('listening', () => {
    const url = `http://localhost:${(launcher.server.address() as AddressInfo).port}/#${launcher.token}`;
    console.log(tr(`Agentholm: ${url}\nLink zawiera token, który pozwala uruchomić agenta. Nie udostępniaj go.`, `Agentholm: ${url}\nThe link contains a token that can start an agent. Do not share it.`));
    if (open) openBrowser(url);
  });
  launcher.server.listen(START_PORT, '127.0.0.1');

  let stopping = false;
  const stop = () => {
    if (stopping) return; // npm powtarza Ctrl+C, które dostaliśmy już z terminala.
    stopping = true;
    const exits = [...children].map((child) => new Promise((done) => child.once('exit', done)));
    for (const child of children) child.kill('SIGTERM');
    setTimeout(() => process.exit(1), STOP_MS);
    void Promise.all([launcher.close(), ...exits]).then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

/** Gra sama wybiera wolny port, więc demo może działać obok prawdziwej. */
function startGame(params: string[], onExit: () => void): Promise<string> {
  const child = run(GAME, [...params, '--port', '0', '--no-open'], ['ignore', 'inherit', 'pipe', 'ipc']);
  let complaint = '';
  child.stderr!.on('data', (data: Buffer) => {
    complaint = (complaint + data).slice(-600);
    process.stderr.write(data);
  });
  return new Promise((ready, failed) => {
    const timeout = setTimeout(() => {
      child.kill('SIGTERM');
      failed(new Error(tr('Gra nie odpowiada. Powód może być w terminalu.', 'The game is not responding. The terminal may say why.')));
    }, GAME_START_MS);
    child.once('message', (message) => {
      clearTimeout(timeout);
      ready((message as { url: string }).url);
    });
    child.once('exit', () => {
      clearTimeout(timeout);
      onExit();
      failed(new Error(complaint.trim() || tr('Gra zamknęła się przy starcie.', 'The game closed while starting.')));
    });
  });
}

function missing(): Missing {
  if (!existsSync(join(ROOT, 'game/node_modules/@anthropic-ai/claude-agent-sdk'))) return 'install';
  return existsSync(join(ROOT, 'game/dist/index.html')) ? null : 'build';
}

/** Czy na porcie podglądu odpowiada Agentholm, a nie na przykład ngrok. */
async function viewerAnswers(waitMs: number): Promise<boolean> {
  const end = Date.now() + waitMs;
  do {
    const state = await fetch(`http://127.0.0.1:${VIEWER_PORT}/state`, { signal: AbortSignal.timeout(1000) }).then((r) => r.json()).catch(() => null) as { type?: string } | null;
    if (state?.type === 'snapshot') return true;
    if (waitMs) await new Promise((done) => setTimeout(done, 100));
  } while (Date.now() < end && (children.size > 0));
  return false;
}
