import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diffLines } from '../src/ui/diff.ts';

const flat = (before: string, after: string) => diffLines(before, after).map((r) => `${{ same: ' ', del: '-', add: '+', gap: '~' }[r.kind]}${r.text}`);

test('pokazuje tylko zmienione linie z otoczeniem', () => {
  const lines = Array.from({ length: 20 }, (_, i) => `l${i}`);
  const after = lines.with(10, 'nowa');
  assert.deepEqual(flat(lines.join('\n'), after.join('\n')), ['~7 linii bez zmian', ' l7', ' l8', ' l9', '-l10', '+nowa', ' l11', ' l12', ' l13', '~6 linii bez zmian']);
});

test('nowy plik, usunięcie i wspólny środek', () => {
  assert.deepEqual(flat('', 'a\nb'), ['+a', '+b']);
  assert.deepEqual(flat('a', ''), ['-a']);
  assert.deepEqual(flat('a\nx\nb', 'c\nx\nd'), ['-a', '+c', ' x', '-b', '+d']);
});

test('ogromna zmiana nie liczy się w nieskończoność', () => {
  const big = (p: string) => Array.from({ length: 5000 }, (_, i) => p + i).join('\n');
  assert.equal(diffLines(big('a'), big('b')).length, 10_000);
});
