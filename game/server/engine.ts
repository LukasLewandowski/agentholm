import { execFile } from 'node:child_process';
import { access, constants, readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { tr } from '../../shared/lang.ts';
import type { EngineKind, Engines } from '../shared/protocol.ts';

const run = promisify(execFile);
const NAMES = process.platform === 'win32' ? ['claude.exe'] : ['claude'];

/** Szuka Claude Code tak, jak zrobiłby to terminal, a potem w miejscach, gdzie kładzie go instalator. */
export async function findInstalled(env: NodeJS.ProcessEnv = process.env): Promise<Engines['installed']> {
  const folders = [...(env.PATH ?? '').split(delimiter).filter(Boolean), join(homedir(), '.local/bin'), join(homedir(), '.claude/local'), '/opt/homebrew/bin', '/usr/local/bin'];
  for (const path of new Set(folders.flatMap((folder) => NAMES.map((name) => join(folder, name))))) {
    if (!(await access(path, constants.X_OK).then(() => true, () => false))) continue;
    const version = await run(path, ['--version'], { timeout: 10_000 }).then(({ stdout }) => /^\d+\.\d+\.\d+\S*/.exec(stdout)?.[0], () => undefined);
    if (!version) continue;
    // Instalator podmienia cel dowiązania przy aktualizacji, więc zostajemy przy samym dowiązaniu.
    // Wyjątkiem jest wersja z npm: SDK pozna, że to skrypt, tylko po końcówce pliku.
    const target = await realpath(path);
    return { version, path: /\.[cm]?js$/.test(target) ? target : path };
  }
  return null;
}

/** Wersja wbudowana w SDK albo null, gdy zainstalowano grę bez niej (`npm install --omit=optional`). */
export async function findBundled(): Promise<string | null> {
  try {
    const folder = dirname(createRequire(import.meta.url).resolve('@anthropic-ai/claude-agent-sdk'));
    const { claudeCodeVersion } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8')) as { claudeCodeVersion?: string };
    const libc = process.platform === 'linux' ? ['', '-musl'] : [''];
    const found = await Promise.all(libc.map((suffix) => access(join(folder, `../claude-agent-sdk-${process.platform}-${process.arch}${suffix}`)).then(() => true, () => false)));
    return found.includes(true) ? (claudeCodeVersion ?? tr('nieznana', 'unknown')) : null;
  } catch {
    return null;
  }
}

/** Domyślnie Twoje Claude Code: aktualizuje się samo, niezależnie od gry. */
export async function findEngines(chosen: EngineKind): Promise<Engines> {
  const [installed, bundled] = await Promise.all([findInstalled(), findBundled()]);
  return { chosen, installed, bundled };
}

/** Co podać SDK: ścieżka do zainstalowanego programu albo undefined, czyli wbudowany. */
export const enginePath = ({ chosen, installed, bundled }: Engines): string | undefined =>
  installed && (chosen === 'installed' || !bundled) ? installed.path : undefined;
