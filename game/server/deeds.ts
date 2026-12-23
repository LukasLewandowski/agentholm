import type { DeedKind } from '../shared/rpg.ts';

export interface Feat {
  kind: DeedKind;
  text: string;
}

const RUNNERS = [
  String.raw`(?:npm|pnpm|yarn|bun)\s+(?:--?\S+\s+)*(?:run\s+)?(?:t|test)(?::\S+)?`,
  String.raw`(?:(?:npx|bunx|pnpm\s+exec|yarn)\s+)?(?:vitest|jest|mocha|ava|playwright\s+test|cypress\s+run)`,
  String.raw`node\s+(?:-\S+\s+)*--test`, String.raw`(?:deno|go|swift|mix|dotnet)\s+test`, String.raw`cargo\s+(?:nextest|test)`,
  String.raw`(?:python\d?\s+-m\s+)?(?:pytest|unittest)`, String.raw`(?:bundle\s+exec\s+)?rspec`, String.raw`(?:\S*/)?phpunit`,
  String.raw`(?:\./)?(?:gradlew?|mvnw?)\s+(?:\S+\s+)*test`, 'ctest', String.raw`make\s+(?:\S+\s+)*test`,
];
const RUNS_TESTS = new RegExp(String.raw`(?:^|[\s;&|(])(${RUNNERS.join('|')})(?=$|[\s;&|)])`);

const most = (text: string, patterns: RegExp[]) =>
  Math.max(0, ...patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((m) => Number(m[1]))));

/** Czy ta komenda uruchomiła testy i z jakim wynikiem. Potok w rodzaju „| tail” gubi kod wyjścia, więc czytamy też słowa. */
export function testVerdict(command: string, output: string, failed: boolean): 'green' | 'red' | null {
  if (!RUNS_TESTS.test(command)) return null;
  const broken = most(output, [/(\d+)\s+(?:failed|failing|failures?)\b/gi, /\bfail(?:ed|ures)?:?\s+(\d+)/gi]);
  if (failed || broken > 0 || /^(?:FAIL|FAILED|FAILURES!)\b/m.test(output)) return 'red';
  const passed = most(output, [/(\d+)\s+(?:tests?\s+)?(?:passed|passing|examples)\b/gi, /\bpass(?:ed)?:?\s+(\d+)/gi]);
  if (passed > 0 || /^ok\s/m.test(output) || /\bOK \(\d+/.test(output)) return 'green';
  return command.includes('|') ? null : 'green';
}

/** Poprawianie ostatniego commita to wciąż ten sam commit. */
export const makesCommit = (command: string): boolean => /\bgit\b[^;&|]*\bcommit\b/.test(command) && !/\s--amend\b/.test(command);

const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const MAX_PROOFS = 300;

/** Pilnuje, co w wyprawie naprawdę ukończono. Ten sam commit, PR albo cel liczy się raz. */
export class Ledger {
  tests: 'green' | 'red' | null;
  /** Już nagrodzone: skróty commitów, adresy PR i cele. */
  readonly proofs: Set<string>;
  /** Od ostatnich zielonych testów ktoś zmienił kod. Bez tego powtarzanie testów byłoby młynkiem na punkty. */
  private changed = false;

  constructor(tests: 'green' | 'red' | null = null, proofs: string[] = []) {
    this.tests = tests;
    this.proofs = new Set(proofs);
  }

  /** Woła się po każdym wyniku narzędzia. */
  observe(tool: string, input: unknown, output: string, failed: boolean): Feat[] {
    if (EDITS.has(tool)) {
      this.changed ||= !failed;
      return [];
    }
    const command = (input as { command?: unknown } | null)?.command;
    const opened = /create_(?:pull|merge)_request$/.test(tool) || (typeof command === 'string' && /\b(?:gh\s+pr|glab\s+mr)\s+create\b/.test(command));
    const feats: Feat[] = [];
    if (typeof command === 'string') {
      const verdict = testVerdict(command, output, failed);
      const kind = this.tests === 'red' ? 'mended' : this.changed ? 'tests' : null;
      if (verdict === 'green' && kind) feats.push({ kind, text: RUNS_TESTS.exec(command)![1]! });
      if (verdict === 'green') this.changed = false;
      this.tests = verdict ?? this.tests;
      if (makesCommit(command)) {
        for (const [, hash, subject] of output.matchAll(/^\[(?:detached HEAD|\S+?)(?: \(root-commit\))? ([0-9a-f]{7,40})\] (.+)$/gm)) feats.push(...this.commit(hash!, subject!));
      }
    }
    const url = opened && !failed ? /https:\/\/[^\s"']+\/(?:pull|merge_requests)\/\d+/.exec(output)?.[0] : null;
    if (url && this.prove(url)) feats.push({ kind: 'pr', text: url.replace(/^https:\/\/[^/]+\//, '') });
    return feats;
  }

  commit(hash: string, text: string): Feat[] {
    return this.prove(hash) ? [{ kind: 'commit', text }] : [];
  }

  objective(text: string): Feat[] {
    return this.prove(`cel:${text}`) ? [{ kind: 'objective', text }] : [];
  }

  private prove(proof: string): boolean {
    if (this.proofs.has(proof)) return false;
    this.proofs.add(proof);
    if (this.proofs.size > MAX_PROOFS) this.proofs.delete(this.proofs.values().next().value!);
    return true;
  }
}
