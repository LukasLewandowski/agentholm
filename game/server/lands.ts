import { execFile } from 'node:child_process';
import { appendFile, readFile, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { getSessionMessages, listSessions } from '@anthropic-ai/claude-agent-sdk';
import { tr } from '../../shared/lang.ts';
import { suggest } from '../../server/launcher.ts';
import type { Changes, FileChange, Project, Survey, Worktree } from '../shared/protocol.ts';

const run = promisify(execFile);
const MAX_PROJECTS = 40;
const MAX_TALKS = 30;
const MAX_FILES = 50_000;
const MAX_CHANGED = 200;
const MAX_PATCH = 120_000;

export interface Place {
  /** Folder, w którym pracuje agent. */
  path: string;
  /** Główna kopia repo; null poza gitem. */
  root: string | null;
  name: string;
  branch: string | null;
  worktree: boolean;
}
export type PastMessage = Awaited<ReturnType<typeof getSessionMessages>>[number];

/** Świat poza obozem: foldery, git i zapisane rozmowy. Demo ma własny, zmyślony. */
export interface Lands {
  locate(path: string): Promise<Place>;
  projects(known: { cwd: string; at: number }[]): Promise<Project[]>;
  folders(typed: string): Promise<string[]>;
  survey(path: string): Promise<Survey>;
  /** Zakłada worktree dla gałęzi i oddaje jego folder. Nowa gałąź wyrasta z `from` albo z głównej. */
  fork(path: string, branch: string, from?: string | null): Promise<string>;
  /** Usuwa worktree. Git odmówi, gdy są w nim niezapisane zmiany. */
  unfork(path: string): Promise<void>;
  /** Ostatni commit. */
  tip(cwd: string): Promise<{ hash: string; subject: string; at: number }>;
  files(cwd: string): Promise<string[]>;
  changes(cwd: string): Promise<Changes>;
  history(sessionId: string, cwd: string): Promise<PastMessage[]>;
}

export const expand = (path: string) => resolve(/^~(?=\/|$)/.test(path) ? join(homedir(), path.slice(1)) : path);
export const shorten = (path: string) => (path === homedir() || path.startsWith(`${homedir()}/`) ? `~${path.slice(homedir().length)}` : path);

export async function git(cwd: string, ...args: string[]): Promise<string> {
  try {
    const { stdout } = await run('git', args, { cwd, timeout: 60_000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' } });
    return stdout;
  } catch (error) {
    const { stderr, message } = error as Error & { stderr?: string };
    throw new Error(stderr?.trim().replace(/^(fatal|error): /, '') || message, { cause: error });
  }
}

/** Repo i gałąź prosto z plików .git: bez uruchamiania gita dla każdego z kilkudziesięciu folderów. */
export async function locate(path: string): Promise<Place> {
  for (let folder = path; ; folder = dirname(folder)) {
    const dot = join(folder, '.git');
    const info = await stat(dot).catch(() => null);
    if (info) {
      let gitDir = dot;
      let root = folder;
      if (info.isFile()) {
        gitDir = resolve(folder, /^gitdir: (.+)$/m.exec(await readFile(dot, 'utf8'))?.[1] ?? '');
        const common = await readFile(join(gitDir, 'commondir'), 'utf8').catch(() => null);
        if (common) root = dirname(resolve(gitDir, common.trim()));
      }
      const head = await readFile(join(gitDir, 'HEAD'), 'utf8').catch(() => '');
      return { path, root, name: basename(root), branch: /^ref: refs\/heads\/(.+)$/m.exec(head)?.[1] ?? null, worktree: root !== folder };
    }
    if (dirname(folder) === folder) return { path, root: null, name: basename(path) || path, branch: null, worktree: false };
  }
}

export function parseWorktrees(porcelain: string): Worktree[] {
  return porcelain.split(/\n\n+/).filter((block) => block.startsWith('worktree ') && !/^(bare|prunable)/m.test(block)).map((block, i) => ({
    path: /^worktree (.+)$/m.exec(block)![1]!, branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? null, main: i === 0,
  }));
}

/** Dzieli `git diff` na pliki. */
export function parsePatch(diff: string): FileChange[] {
  return diff.split(/^(?=diff --git )/m).filter((part) => part.startsWith('diff --git ')).map((part) => {
    const at = part.search(/^@@ /m);
    const head = at < 0 ? part : part.slice(0, at);
    const patch = at < 0 ? '' : part.slice(at).trimEnd();
    const name = (label: string) => new RegExp(`^${label} (?:[ab]/)?(.+?)\\t?$`, 'm').exec(head)?.[1];
    const [from, to] = [name('---'), name('\\+\\+\\+')];
    const path = name('rename to') ?? (to && to !== '/dev/null' ? to : from && from !== '/dev/null' ? from : /^diff --git a\/(.+) b\//.exec(head)?.[1] ?? '?');
    const lines = patch.split('\n');
    return {
      path, patch: patch.length > MAX_PATCH ? `${patch.slice(0, MAX_PATCH)}\n… (${tr('skrócono', 'shortened')})` : patch || (/^Binary files/m.test(head) ? tr('Plik binarny.', 'Binary file.') : ''),
      state: /^new file/m.test(head) ? 'new' : /^deleted file/m.test(head) ? 'deleted' : /^rename to/m.test(head) ? 'renamed' : 'edited',
      added: lines.filter((l) => l.startsWith('+')).length, removed: lines.filter((l) => l.startsWith('-')).length,
    };
  });
}

/** Zmiany w folderze: na gałęzi od miejsca, w którym wyrosła, na głównej od ostatniego commita. */
export async function changes(cwd: string): Promise<Changes> {
  const branch = (await git(cwd, 'branch', '--show-current')).trim() || null;
  const born = await git(cwd, 'rev-parse', '--verify', '-q', 'HEAD').then(() => true, () => false);
  const root = born ? await rootOf(cwd, branch) : null;
  const fork = root?.fork ?? '';
  const base = fork || (born ? 'HEAD' : '4b825dc642cb6eb9a060e54bf8d69288fbee4904');
  const [diff, log, loose] = await Promise.all([
    git(cwd, '-c', 'core.quotepath=off', 'diff', '--no-color', '--no-ext-diff', '-M', base),
    fork ? git(cwd, 'log', '--format=%h%x09%s', '-n', '100', `${fork}..HEAD`) : '',
    git(cwd, 'ls-files', '-z', '--others', '--exclude-standard', '--full-name', ':/'),
  ]);
  const top = (await git(cwd, 'rev-parse', '--show-toplevel')).trim();
  const fresh = loose.split('\0').filter(Boolean);
  const known = parsePatch(diff);
  const files = [...known, ...await Promise.all(fresh.slice(0, MAX_CHANGED).map((path) => untracked(top, path)))];
  return {
    branch, base: root ? tr(`od gałęzi ${root.name}`, `since branch ${root.name}`) : tr('od ostatniego commita', 'since the last commit'),
    commits: log.split('\n').filter(Boolean).map((line) => ({ hash: line.split('\t')[0]!, subject: line.slice(line.indexOf('\t') + 1) })),
    files: files.slice(0, MAX_CHANGED), hidden: Math.max(0, known.length + fresh.length - MAX_CHANGED),
  };
}

const exists = (cwd: string, ref: string) => git(cwd, 'rev-parse', '--verify', '-q', ref).then(() => true, () => false);

/** Skąd wyrosła gałąź: commit rozwidlenia i nazwa gałęzi, z którą warto ją porównać. null: to główna albo nie ma z czym. */
async function rootOf(cwd: string, branch: string | null): Promise<{ name: string; fork: string } | null> {
  const main = await mainBranch(cwd);
  if (branch && branch === main?.replace(/^origin\//, '')) return null;
  let found: { name: string; fork: string; commits: number } | null = null;
  // Rodzic może być już scalony z główną albo gałąź mogła się na nią przenieść, więc wygrywa bliższe rozwidlenie, a przy remisie rodzic.
  for (const ref of [branch && await parentOf(cwd, branch), main]) {
    const fork = ref ? (await git(cwd, 'merge-base', ref, 'HEAD').catch(() => '')).trim() : '';
    if (!ref || !fork) continue;
    const commits = Number(await git(cwd, 'rev-list', '--count', `${fork}..HEAD`));
    if (!found || commits < found.commits) found = { name: ref.replace(/^origin\//, ''), fork, commits };
  }
  return found;
}

/** Gałąź, od której założono tę. Git zapisuje to tylko w dzienniku, a po `git switch -c` trzeba zajrzeć jeszcze do dziennika HEAD. */
async function parentOf(cwd: string, branch: string): Promise<string | null> {
  /** Najstarszy wpis, który tak się zaczyna i kończy, bez tych końców. */
  const first = async (ref: string, start: string, end: string) => {
    const log = await git(cwd, 'reflog', 'show', '--format=%gs', ref, '--').catch(() => '');
    return log.split('\n').findLast((line) => line.startsWith(start) && line.endsWith(end))?.slice(start.length, end ? -end.length : undefined);
  };
  let from = await first(`refs/heads/${branch}`, 'branch: Created from ', '');
  if (from === 'HEAD') from = await first('HEAD', 'checkout: moving from ', ` to ${branch}`);
  const name = from?.replace(/^refs\/(heads|remotes)\//, '');
  if (!name || name === branch) return null;
  return await exists(cwd, `refs/heads/${name}`) || await exists(cwd, `refs/remotes/${name}`) ? name : null;
}

async function mainBranch(cwd: string): Promise<string | null> {
  const remote = (await git(cwd, 'symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD').catch(() => '')).trim();
  if (remote) return remote;
  for (const name of ['main', 'master', 'trunk', 'develop']) if (await exists(cwd, `refs/heads/${name}`)) return name;
  return null;
}

/** Główna gałąź i ta, na której stoi główny folder. Druga liczy się tylko wtedy, gdy ktoś chce kontynuować jej pracę. */
async function bases(root: string): Promise<string[]> {
  if (!await exists(root, 'HEAD')) return [];
  const main = (await mainBranch(root))?.replace(/^origin\//, '');
  const { branch } = await locate(root);
  return [...new Set([main, branch])].filter((name) => name != null);
}

/** Gałąź bywa świeższa u Ciebie albo na serwerze. Bierzemy tę wersję, która zawiera drugą. */
async function tipOf(root: string, branch: string): Promise<string> {
  const [local, remote] = [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`];
  if (!await exists(root, remote)) return local;
  if (!await exists(root, local)) return remote;
  return git(root, 'merge-base', '--is-ancestor', local, remote).then(() => remote, () => local);
}

/** Pliku, którego git jeszcze nie zna, nie ma w diffie. Pokazujemy go jako same dodane linie. */
async function untracked(top: string, path: string): Promise<FileChange> {
  const file = join(top, path);
  const unread = (patch: string): FileChange => ({ path, state: 'new', added: 0, removed: 0, patch });
  // Rozmiar sprawdzamy przed wczytaniem: kilkadziesiąt filmów naraz zapchałoby pamięć.
  if (await stat(file).then(({ size }) => size > MAX_PATCH, () => false)) return unread(tr('Duży plik, bez podglądu.', 'Large file, no preview.'));
  const data = await readFile(file).catch(() => Buffer.alloc(0));
  if (data.subarray(0, 8000).includes(0)) return unread(tr('Plik binarny.', 'Binary file.'));
  const lines = data.toString('utf8').replace(/\n$/, '').split('\n');
  return { path, state: 'new', added: lines.length, removed: 0, patch: `@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join('\n')}` };
}

/** Pierwsze pasujące pliki: najpierw trafienie w nazwę, potem w ścieżkę, na końcu same kolejne litery. */
export function searchFiles(files: string[], query: string, limit = 12): string[] {
  const wanted = query.toLowerCase();
  if (!wanted) return files.slice(0, limit);
  const score = (path: string): number => {
    const low = path.toLowerCase();
    const name = low.slice(low.lastIndexOf('/', low.length - 2) + 1);
    if (name.startsWith(wanted)) return 0;
    if (name.includes(wanted)) return 1;
    if (low.includes(wanted)) return 2;
    let at = -1;
    for (const letter of wanted) if ((at = low.indexOf(letter, at + 1)) < 0) return 9;
    return 3;
  };
  return files.map((path) => ({ path, rank: score(path) })).filter((f) => f.rank < 9)
    .toSorted((a, b) => a.rank - b.rank || a.path.length - b.path.length || (a.path < b.path ? -1 : 1)).slice(0, limit).map((f) => f.path);
}

export const realLands: Lands = {
  locate,
  changes,
  folders: suggest,

  async projects(known) {
    const sessions = await listSessions({ limit: 400 }).catch(() => []);
    const visits = [...known, ...sessions.filter((s) => s.cwd).map((s) => ({ cwd: s.cwd!, at: s.lastModified }))];
    const latest = new Map<string, number>();
    for (const { cwd, at } of visits) latest.set(cwd, Math.max(at, latest.get(cwd) ?? 0));
    const found = new Map<string, Project>();
    await Promise.all([...latest].map(async ([cwd, at]) => {
      if (!(await stat(cwd).catch(() => null))?.isDirectory()) return;
      const place = await locate(cwd);
      const path = place.root ?? cwd;
      const other = found.get(path);
      const branch = place.root && place.root !== cwd ? (await locate(place.root)).branch : place.branch;
      if (!other || other.at < at) found.set(path, { name: basename(path), path: shorten(path), branch, at });
    }));
    return [...found.values()].toSorted((a, b) => b.at - a.at).slice(0, MAX_PROJECTS);
  },

  async survey(path) {
    const { root, name } = await locate(path);
    const [worktrees, starts, talks] = await Promise.all([
      root ? git(root, 'worktree', 'list', '--porcelain').then(parseWorktrees) : null,
      root ? bases(root) : [],
      listSessions({ dir: path, limit: MAX_TALKS }).catch(() => []),
    ]);
    return {
      name, path: shorten(root ?? path), worktrees: worktrees?.map((w) => ({ ...w, path: shorten(w.path) })) ?? null, bases: starts,
      talks: talks.map((s) => ({ id: s.sessionId, title: s.customTitle ?? s.summary, branch: s.gitBranch ?? null, at: s.lastModified })),
    };
  },

  async fork(path, branch, from = null) {
    const { root } = await locate(path);
    if (!root) throw new Error(tr('Ten folder nie jest repozytorium git, więc nie ma czego rozgałęzić.', 'This folder is not a git repository, so there is nothing to branch.'));
    await git(root, 'check-ref-format', '--branch', branch).catch(() => { throw new Error(tr(`Git nie przyjmie takiej nazwy gałęzi: ${branch}`, `Git does not accept this branch name: ${branch}`)); });
    // Tam, gdzie zakłada je samo Claude Code.
    const folder = join('.claude/worktrees', branch.replace(/[^\p{L}\p{N}._-]+/gu, '-'));
    const target = join(root, folder);
    if (await stat(target).catch(() => null)) throw new Error(tr(`Folder ${shorten(target)} już istnieje. Wybierz istniejący worktree albo inną nazwę.`, `The folder ${shorten(target)} already exists. Choose the existing worktree or another name.`));
    if (await exists(root, `refs/heads/${branch}`)) await git(root, 'worktree', 'add', target, branch);
    else {
      const base = from ?? (await bases(root))[0];
      if (!base) throw new Error(tr('W tym repo nie ma jeszcze żadnego commita, więc nie ma od czego założyć worktree.', 'This repo has no commits yet, so there is nothing to create a worktree from.'));
      // Bez --no-track nowa gałąź wysyłałaby zmiany prosto na główną.
      await git(root, 'worktree', 'add', '--no-track', '-b', branch, target, await tipOf(root, base));
    }
    // Wykluczenie tylko na tym komputerze, żeby worktree nie wyglądał w głównej kopii na nowe pliki.
    const ignored = await git(root, 'check-ignore', '-q', folder).then(() => true, () => false);
    if (!ignored) await appendFile(resolve(root, (await git(root, 'rev-parse', '--git-path', 'info/exclude')).trim()), '\n/.claude/worktrees/\n');
    return target;
  },

  async unfork(path) {
    const { root, worktree } = await locate(path);
    if (!root || !worktree) throw new Error(tr('To nie jest dodatkowy worktree.', 'This is not an additional worktree.'));
    await git(root, 'worktree', 'remove', path);
  },

  async tip(cwd) {
    const [hash, at, subject] = (await git(cwd, 'log', '-1', '--format=%h%n%ct%n%s')).split('\n');
    return { hash: hash!, subject: subject!, at: Number(at) * 1000 };
  },

  async files(cwd) {
    const listed = await git(cwd, 'ls-files', '-z', '--cached', '--others', '--exclude-standard').then((out) => out.split('\0').filter(Boolean), () => null);
    return (listed ?? await walk(cwd)).slice(0, MAX_FILES);
  },

  history: (sessionId, cwd) => getSessionMessages(sessionId, { dir: cwd }),
};

/** Folder bez gita: płytki spis, z pominięciem ukrytych i node_modules. */
async function walk(folder: string, prefix = '', depth = 4): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const found = await Promise.all(entries.filter((e) => !e.name.startsWith('.') && e.name !== 'node_modules').map(async (e) => {
    if (!e.isDirectory()) return [prefix + e.name];
    return depth ? walk(join(folder, e.name), `${prefix}${e.name}/`, depth - 1) : [];
  }));
  return found.flat().slice(0, 5000);
}

/** Folder podany przez człowieka: musi istnieć i mieć pełną ścieżkę. */
export async function checkFolder(typed: string): Promise<string> {
  if (!isAbsolute(typed) && !/^~(\/|$)/.test(typed)) throw new Error(tr('Podaj pełną ścieżkę, na przykład ~/moj-projekt.', 'Give the full path, for example ~/my-project.'));
  const path = expand(typed);
  if (!(await stat(path).catch(() => null))?.isDirectory()) throw new Error(tr(`Nie ma takiego folderu: ${typed}`, `No such folder: ${typed}`));
  return path;
}
