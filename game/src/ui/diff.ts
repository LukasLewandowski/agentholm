import { tr } from '../../../shared/lang.ts';

export interface Row {
  kind: 'same' | 'del' | 'add' | 'gap';
  text: string;
}

const CONTEXT = 3;
/** Powyżej tylu porównań pokazujemy po prostu stare i nowe, zamiast blokować stronę. */
const MAX_CELLS = 4_000_000;

/** Różnica linia po linii (najdłuższy wspólny podciąg), z ukrytymi dalekimi liniami bez zmian. */
export function diffLines(before: string, after: string): Row[] {
  const a = before === '' ? [] : before.split('\n');
  const b = after === '' ? [] : after.split('\n');
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;

  const same = (lines: string[]): Row[] => lines.map((text) => ({ kind: 'same', text }));
  return collapse([
    ...same(a.slice(0, head)),
    ...middle(a.slice(head, a.length - tail), b.slice(head, b.length - tail)),
    ...same(a.slice(a.length - tail)),
  ]);
}

function middle(a: string[], b: string[]): Row[] {
  const [n, m] = [a.length, b.length];
  const whole = (): Row[] => [...a.map((text): Row => ({ kind: 'del', text })), ...b.map((text): Row => ({ kind: 'add', text }))];
  if (!n || !m || n * m > MAX_CELLS) return whole();

  const width = m + 1;
  const lcs = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * width + j] = a[i] === b[j] ? lcs[(i + 1) * width + j + 1]! + 1 : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!);
    }
  }
  const rows: Row[] = [];
  let [i, j] = [0, 0];
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      rows.push({ kind: 'same', text: a[i]! });
      i++;
      j++;
    } else if (i < n && (j === m || lcs[(i + 1) * width + j]! >= lcs[i * width + j + 1]!)) {
      rows.push({ kind: 'del', text: a[i++]! });
    } else {
      rows.push({ kind: 'add', text: b[j++]! });
    }
  }
  return rows;
}

function collapse(rows: Row[]): Row[] {
  const near = rows.map(() => false);
  rows.forEach((row, i) => {
    if (row.kind !== 'same') near.fill(true, Math.max(0, i - CONTEXT), i + CONTEXT + 1);
  });
  const result: Row[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (near[i]) {
      result.push(rows[i]!);
      continue;
    }
    const from = i;
    while (i + 1 < rows.length && !near[i + 1]) i++;
    result.push({ kind: 'gap', text: tr(`${i - from + 1} linii bez zmian`, `${i - from + 1} unchanged lines`) });
  }
  return result;
}
