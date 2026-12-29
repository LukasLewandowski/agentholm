import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { checkFolder, parsePatch, parseWorktrees, realLands, searchFiles } from '../server/lands.ts';

async function repo(t: TestContext) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'agentholm-git-')));
  t.after(() => rm(base, { recursive: true, force: true }));
  const cwd = join(base, 'sklep');
  await mkdir(join(cwd, 'src'), { recursive: true });
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  await writeFile(join(cwd, 'src/koszyk.ts'), 'raz\ndwa\ntrzy\n');
  git('add', '.');
  git('commit', '-q', '-m', 'Start');
  return { base, cwd, git };
}

test('worktree: gra go zakłada, poznaje i usuwa, a w głównej kopii go nie widać', async (t) => {
  const { cwd, git } = await repo(t);
  const path = await realLands.fork(join(cwd, 'src'), 'feat/zażółć csv'.replace(' ', '-'));
  assert.equal(path, join(cwd, '.claude/worktrees/feat-zażółć-csv'));
  assert.equal(git('status', '--porcelain'), '', 'worktree nie wygląda na nowe pliki');
  assert.deepEqual(await realLands.locate(join(path, 'src')), { path: join(path, 'src'), root: cwd, name: 'sklep', branch: 'feat/zażółć-csv', worktree: true });
  assert.deepEqual(await realLands.locate(cwd), { path: cwd, root: cwd, name: 'sklep', branch: 'main', worktree: false });
  assert.deepEqual((await realLands.survey(path)).worktrees?.map((w) => [w.branch, w.main]), [['main', true], ['feat/zażółć-csv', false]]);

  await assert.rejects(realLands.fork(cwd, 'feat/zażółć-csv'), /już istnieje/);
  await assert.rejects(realLands.fork(cwd, 'zła nazwa'), /nie przyjmie/);
  await assert.rejects(realLands.fork(cwd, '--force'), /nie przyjmie/);

  await writeFile(join(path, 'nowy.txt'), 'x');
  await assert.rejects(realLands.unfork(path), 'niezapisana praca zostaje');
  assert.equal(await readFile(join(path, 'nowy.txt'), 'utf8'), 'x');
  await rm(join(path, 'nowy.txt'));
  await realLands.unfork(path);
  await assert.rejects(realLands.unfork(cwd), /nie jest dodatkowy/);
  assert.match(git('branch', '--list'), /feat\/zażółć-csv/, 'gałąź zostaje');
});

test('nowa gałąź wyrasta z głównej, nawet gdy główny folder stoi na innej', async (t) => {
  const { cwd, git } = await repo(t);
  const subjects = (branch: string) => git('log', '--format=%s', branch).trim().split('\n');
  git('switch', '-q', '-c', 'cudza');
  git('commit', '-q', '--allow-empty', '-m', 'Cudza praca');
  assert.deepEqual((await realLands.survey(cwd)).bases, ['main', 'cudza']);
  await realLands.fork(cwd, 'nowa');
  assert.deepEqual(subjects('nowa'), ['Start']);
  await realLands.fork(cwd, 'dalsza', 'cudza');
  assert.deepEqual(subjects('dalsza'), ['Cudza praca', 'Start']);
  await assert.rejects(realLands.fork(cwd, 'od-niczego', 'nie-ma-takiej'));

  git('branch', 'dawna', 'cudza');
  assert.equal((await realLands.locate(await realLands.fork(cwd, 'dawna'))).branch, 'dawna');
  assert.deepEqual(subjects('dawna'), ['Cudza praca', 'Start'], 'istniejącą gałąź tylko otwiera');
});

test('nowa gałąź zaczyna od świeższej głównej: z serwera albo z Twojej', async (t) => {
  const { base, cwd, git } = await repo(t);
  const subjects = (branch: string) => git('log', '--format=%s', branch).trim().split('\n');
  execFileSync('git', ['clone', '-q', '--bare', cwd, join(base, 'serwer.git')]);
  git('remote', 'add', 'origin', join(base, 'serwer.git'));
  git('switch', '-q', '-c', 'tmp');
  git('commit', '-q', '--allow-empty', '-m', 'Z serwera');
  git('push', '-q', 'origin', 'tmp:main');
  git('fetch', '-q', 'origin');
  git('switch', '-q', 'main');
  await realLands.fork(cwd, 'swieza');
  assert.deepEqual(subjects('swieza'), ['Z serwera', 'Start']);
  assert.equal(git('for-each-ref', '--format=%(upstream)', 'refs/heads/swieza').trim(), '', 'push nie trafi prosto na główną');

  git('merge', '-q', '--ff-only', 'origin/main');
  git('commit', '-q', '--allow-empty', '-m', 'Tylko u mnie');
  const tip = await realLands.tip(cwd);
  assert.deepEqual([tip.subject, git('rev-parse', '--short', 'HEAD').trim()], ['Tylko u mnie', tip.hash]);
  assert.ok(Math.abs(tip.at - Date.now()) < 60_000);
  await realLands.fork(cwd, 'moja');
  assert.deepEqual(subjects('moja'), ['Tylko u mnie', 'Z serwera', 'Start']);
});

test('zmiany: na głównej od commita, na gałęzi od jej początku, razem z nowymi plikami', async (t) => {
  const { cwd, git } = await repo(t);
  await writeFile(join(cwd, 'src/koszyk.ts'), 'raz\nDWA\ntrzy\n');
  await writeFile(join(cwd, 'ąę nowy.txt'), 'a\nb\n');
  const now = await realLands.changes(join(cwd, 'src'));
  assert.deepEqual([now.branch, now.base, now.commits], ['main', 'od ostatniego commita', []]);
  assert.deepEqual(now.files.map(({ path, state, added, removed }) => [path, state, added, removed]), [['src/koszyk.ts', 'edited', 1, 1], ['ąę nowy.txt', 'new', 2, 0]]);
  assert.match(now.files[0]!.patch, /^@@ [\s\S]*\n-dwa\n\+DWA\n/);

  git('switch', '-q', '-c', 'feat');
  git('add', '.');
  git('commit', '-q', '-m', 'Zmień\ti dodaj');
  const branch = await realLands.changes(cwd);
  assert.deepEqual([branch.base, branch.commits.map((c) => c.subject), branch.files.length], ['od gałęzi main', ['Zmień\ti dodaj'], 2]);
});

test('zmiany: gałąź porównujemy z tą, od której wyrosła', async (t) => {
  const { cwd, git } = await repo(t);
  const commit = (subject: string) => git('commit', '-q', '--allow-empty', '-m', subject);
  const seen = async (path = cwd) => { const { base, commits } = await realLands.changes(path); return [base, ...commits.map((c) => c.subject)]; };
  git('switch', '-q', '-c', 'feat/a+b');
  commit('Praca A');
  const tree = await realLands.fork(cwd, 'z-gry', 'feat/a+b');
  assert.deepEqual(await seen(tree), ['od gałęzi feat/a+b']);
  git('switch', '-q', '-c', 'fix/z-terminala');
  commit('Praca B');
  assert.deepEqual(await seen(), ['od gałęzi feat/a+b', 'Praca B']);

  git('switch', '-q', 'main');
  git('merge', '-q', '--ff-only', 'feat/a+b');
  git('switch', '-q', 'fix/z-terminala');
  assert.deepEqual(await seen(), ['od gałęzi feat/a+b', 'Praca B'], 'przy remisie wygrywa rodzic');
  git('switch', '-q', 'main');
  commit('Dalej na głównej');
  git('switch', '-q', 'fix/z-terminala');
  git('rebase', '-q', 'main');
  assert.deepEqual(await seen(), ['od gałęzi main', 'Praca B'], 'po przeniesieniu liczy się nowe miejsce');
  git('reset', '-q', '--hard', 'feat/a+b');
  git('branch', '-q', '-D', 'feat/a+b');
  assert.deepEqual(await seen(), ['od gałęzi main'], 'rodzica już nie ma');
});

test('zmian ponad miarę gra nie pokazuje, ale liczy wszystkie', async (t) => {
  const { cwd, git } = await repo(t);
  git('switch', '-q', '-c', 'feat');
  await Promise.all(Array.from({ length: 150 }, (_, i) => writeFile(join(cwd, `a${i}.txt`), 'x\n')));
  git('add', '.');
  git('commit', '-q', '-m', 'Dużo');
  await Promise.all(Array.from({ length: 100 }, (_, i) => writeFile(join(cwd, `b${i}.txt`), 'x\n')));
  const { files, hidden } = await realLands.changes(cwd);
  assert.deepEqual([files.length, files.length + hidden], [200, 250]);
});

test('wielkiego nowego pliku gra nie wczytuje, tylko o nim mówi', async (t) => {
  const { cwd } = await repo(t);
  // Dziurawy plik: 3 GB na papierze, na dysku nic. Node nie wczytałby go w całości.
  await writeFile(join(cwd, 'film.mp4'), '');
  await truncate(join(cwd, 'film.mp4'), 3 * 1024 ** 3);
  const { files } = await realLands.changes(cwd);
  assert.deepEqual(files, [{ path: 'film.mp4', state: 'new', added: 0, removed: 0, patch: 'Duży plik, bez podglądu.' }]);
});

test('puste repo i folder bez gita też działają', async (t) => {
  const { base } = await repo(t);
  const empty = join(base, 'puste');
  await mkdir(empty);
  execFileSync('git', ['init', '-q'], { cwd: empty });
  await writeFile(join(empty, 'a.txt'), 'a');
  assert.deepEqual((await realLands.changes(empty)).files.map((f) => f.path), ['a.txt']);
  assert.deepEqual(await realLands.files(empty), ['a.txt']);
  assert.deepEqual((await realLands.survey(empty)).bases, []);
  await assert.rejects(realLands.fork(empty, 'x'), /żadnego commita/);

  const plain = join(base, 'zwykly');
  await mkdir(join(plain, 'node_modules'), { recursive: true });
  await Promise.all([writeFile(join(plain, 'b.txt'), 'b'), writeFile(join(plain, 'node_modules/c.txt'), 'c')]);
  assert.deepEqual(await realLands.files(plain), ['b.txt']);
  assert.equal((await realLands.survey(plain)).worktrees, null);
  await assert.rejects(realLands.fork(plain, 'x'), /nie jest repozytorium/);
});

test('diff: zmiana nazwy, usunięcie i plik binarny', () => {
  const files = parsePatch(`diff --git a/stary.ts b/nowy.ts
similarity index 90%
rename from stary.ts
rename to nowy.ts
--- a/stary.ts
+++ b/nowy.ts
@@ -1 +1 @@
-a
+b
diff --git a/zbedny.ts b/zbedny.ts
deleted file mode 100644
--- a/zbedny.ts
+++ /dev/null
@@ -1 +0,0 @@
--- to jest treść, a nie nagłówek
diff --git a/logo.png b/logo.png
new file mode 100644
Binary files /dev/null and b/logo.png differ
`);
  assert.deepEqual(files.map(({ path, state, added, removed }) => [path, state, added, removed]), [['nowy.ts', 'renamed', 1, 1], ['zbedny.ts', 'deleted', 0, 1], ['logo.png', 'new', 0, 0]]);
  assert.equal(files[2]!.patch, 'Plik binarny.');
});

test('lista worktree pomija gołe repo i te, których folder zniknął', () => {
  assert.deepEqual(parseWorktrees('worktree /a\nHEAD 1\nbranch refs/heads/main\n\nworktree /b\nHEAD 2\ndetached\n\nworktree /c\nHEAD 3\nbranch refs/heads/x\nprunable gitdir file points to non-existent location\n\n'), [
    { path: '/a', branch: 'main', main: true }, { path: '/b', branch: null, main: false },
  ]);
});

test('szukanie plików: nazwa przed ścieżką, a na końcu rozrzucone litery', () => {
  const files = ['docs/koszyk/opis.md', 'src/koszyk.ts', 'src/moj-koszyk.ts', 'src/kosz/yk.ts', 'README.md'];
  assert.deepEqual(searchFiles(files, 'koszyk'), ['src/koszyk.ts', 'src/moj-koszyk.ts', 'docs/koszyk/opis.md', 'src/kosz/yk.ts']);
  assert.deepEqual(searchFiles(files, 'xyz'), []);
  assert.equal(searchFiles(files, '', 2).length, 2);
});

test('folder od człowieka: tylko istniejący i z pełną ścieżką', async (t) => {
  const { cwd } = await repo(t);
  assert.equal(await checkFolder(`${cwd}/`), cwd);
  await assert.rejects(checkFolder('sklep'), /pełną ścieżkę/);
  await assert.rejects(checkFolder(join(cwd, 'src/koszyk.ts')), /Nie ma takiego folderu/);
});
