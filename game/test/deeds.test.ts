import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ledger, testVerdict } from '../server/deeds.ts';

test('rozpoznaje testy po komendzie, a wynik po kodzie wyjścia i słowach', () => {
  const cases: [command: string, output: string, failed: boolean, verdict: 'green' | 'red' | null][] = [
    ['npm test', 'ℹ tests 3\nℹ pass 3\nℹ fail 0', false, 'green'],
    ['npm test', 'ℹ pass 2\nℹ fail 1', true, 'red'],
    // Potok gubi kod wyjścia, więc rozstrzygają słowa, a gdy ich brak, nie zgadujemy.
    ['npm test 2>&1 | tail -5', 'Tests:       1 failed, 11 passed, 12 total', false, 'red'],
    ['npm test | tail -1', 'Done in 3s', false, null],
    ['cd app && pnpm run test:unit', 'Tests  12 passed (12)', false, 'green'],
    ['pytest -q', '3 passed, 1 warning in 0.12s', false, 'green'],
    ['python3 -m pytest', '1 failed, 3 passed', true, 'red'],
    ['go test ./...', 'ok  \texample.com/a\t0.01s', false, 'green'],
    ['go test ./... | cat', 'FAIL\texample.com/a\t0.01s', false, 'red'],
    ['cargo test', 'test result: ok. 12 passed; 0 failed; 0 ignored', false, 'green'],
    ['bundle exec rspec', '12 examples, 0 failures', false, 'green'],
    ['npx vitest run src', 'Tests  1 failed | 11 passed (12)', true, 'red'],
    ['node --test "test/*.test.ts"', '', false, 'green'],
    ['make test', '', false, 'green'],
    // To nie są testy, choć mają „test” w nazwie.
    ['cat test/a.ts', '3 passed', false, null],
    ['npm run testimonials', '', false, null],
    ['echo "npm-test"', '', false, null],
    ['git commit -m "Fix 3 failing tests"', '', false, null],
  ];
  for (const [command, output, failed, verdict] of cases) assert.equal(testVerdict(command, output, failed), verdict, command);
});

test('testy dają punkty tylko po zmianie w kodzie albo po czerwonych', () => {
  const ledger = new Ledger();
  const run = (output: string, failed = false) => ledger.observe('Bash', { command: 'npm test' }, output, failed).map((f) => f.kind);
  assert.deepEqual(run('ℹ pass 3'), [], 'samo uruchomienie');
  ledger.observe('Edit', {}, 'ok', false);
  assert.deepEqual(run('ℹ pass 3'), ['tests']);
  assert.deepEqual(run('ℹ pass 3'), [], 'drugi raz to już nie praca');
  ledger.observe('Edit', {}, 'odmowa', true);
  assert.deepEqual(run('ℹ pass 3'), [], 'odrzucona edycja niczego nie zmieniła');
  assert.deepEqual([run('ℹ fail 2', true), ledger.tests], [[], 'red']);
  assert.deepEqual([run('ℹ pass 5'), ledger.tests], [['mended'], 'green']);
  ledger.observe('Write', {}, 'ok', false);
  assert.deepEqual(ledger.observe('Bash', { command: 'cd sklep && npm run test:unit 2>&1 | tail -20' }, 'ℹ pass 5', false), [{ kind: 'tests', text: 'npm run test:unit' }], 'wieść mówi, które testy');
});

test('commit, PR i cel liczą się raz, także po wznowieniu gry', () => {
  const ledger = new Ledger();
  const commit = (output: string, to = ledger) => to.observe('Bash', { command: 'git add . && git -c user.name=x commit -m "x"' }, output, false);
  const output = '[feat/a 4f1c9d2] Dodaj eksport\n 3 files changed\n';
  assert.deepEqual(commit(output), [{ kind: 'commit', text: 'Dodaj eksport' }]);
  assert.deepEqual(commit(output), []);
  assert.deepEqual(commit('[main (root-commit) 1234567] Start'), [{ kind: 'commit', text: 'Start' }]);
  assert.deepEqual(commit('[detached HEAD abcdef0] W biegu'), [{ kind: 'commit', text: 'W biegu' }]);
  assert.deepEqual(commit('nothing to commit, working tree clean'), []);
  assert.deepEqual(ledger.observe('Bash', { command: 'git commit --amend --no-edit' }, '[feat/a 9999999] Dodaj eksport', false), [], 'poprawka ostatniego commita to nie nowy commit');
  assert.deepEqual([ledger.commit('7654321', 'Po cichu'), ledger.commit('7654321', 'Po cichu')], [[{ kind: 'commit', text: 'Po cichu' }], []]);

  const pr = 'Creating pull request…\nhttps://github.com/ja/repo/pull/7\n';
  assert.deepEqual(ledger.observe('Bash', { command: 'gh pr create --fill' }, pr, false), [{ kind: 'pr', text: 'ja/repo/pull/7' }]);
  assert.deepEqual(ledger.observe('Bash', { command: 'gh pr create --fill' }, pr, false), []);
  assert.deepEqual(ledger.observe('Bash', { command: 'gh pr view 7' }, 'https://github.com/ja/repo/pull/8', false), [], 'oglądanie to nie otwieranie');
  assert.equal(ledger.observe('mcp__github__create_pull_request', {}, '{"html_url":"https://github.com/ja/repo/pull/9"}', false).length, 1);

  assert.equal(ledger.objective('Zapis').length + ledger.objective('Zapis').length, 1);
  assert.deepEqual(commit(output, new Ledger('green', [...ledger.proofs])), []);
});
