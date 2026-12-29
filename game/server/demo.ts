import { setTimeout as sleep } from 'node:timers/promises';
import type { PermissionUpdate, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { tr } from '../../shared/lang.ts';
import { EFFORTS, type Survey } from '../shared/protocol.ts';
import type { Guild } from './guild.ts';
import { type Lands, parsePatch } from './lands.ts';
import type { AgentStream, RunAgent } from './session.ts';

/** Historia, którą opowiada demo. Folder i pliki też są jej częścią, więc każdy język ma własne repozytoria. */
interface Tale {
  shop: string; docs: string; branch: string; exportPath: string; guidePath: string;
  cart: string; cartFile: string; loop: (sign: string) => string; look: string; reviewTask: string; reviewStep: string; search: string; review: string; kept: string; answer: string;
  exporter: string; exportTask: string; split: string; goals: string[]; order: string; exportFile: string; exportCode: string; tableFile: string; tableCode: [string, string]; failing: string; broken: string; fix: [string, string]; commit: string; exported: string;
  guide: string; guideTask: string; ask: string; question: string; header: string; readers: { label: string; description: string }[]; guideCode: string; pull: string; guided: string;
  runTests: string; save: string; openPull: string; encore: string; pastTalk: string; files: string[];
}

const PL: Tale = {
  shop: 'sklep', docs: 'dokumentacja', branch: 'feat/eksport-csv', exportPath: 'feat-eksport-csv', guidePath: 'docs/pierwsze-kroki.md',
  cart: 'Suma w koszyku to NaN', cartFile: 'src/koszyk.ts',
  loop: (sign) => `  let suma = 0;\n  for (let i = 0; i ${sign} ceny.length; i++) {\n    suma += ceny[i];\n  }\n  return suma;`,
  look: 'Najpierw obejrzę koszyk, a potem poproszę o przegląd.', reviewTask: 'Przejrzyj koszyk', reviewStep: 'Sprawdzam granice pętli w koszyku', search: 'ceny',
  review: `## Werdykt: do poprawy

W \`src/koszyk.ts\` jest **jeden błąd**, przez który suma zawsze wychodzi \`NaN\`.

### 1. Pętla wychodzi o krok za daleko

\`\`\`ts
for (let i = 0; i <= ceny.length; i++) {
  suma += ceny[i];
}
\`\`\`

Ostatni obrót czyta \`ceny[ceny.length]\`, czyli \`undefined\`.

| Wejście | Oczekiwane | Jest |
|---|---|---|
| \`[]\` | 0 | NaN |
| \`[10, 5]\` | 15 | NaN |

Poza tym kod jest czytelny i nie mam więcej uwag.`,
  kept: 'Dobrze, zostawiam plik bez zmian.',
  answer: `Poprawiłem sumowanie w koszyku. Recenzent miał rację: pętla czytała o jeden element za dużo.

- zmieniłem warunek na \`i < ceny.length\`
- testy przechodzą: **12 z 12**

Czy mam dopisać test dla pustego koszyka?`,
  exporter: 'Eksport zamówień do CSV', exportTask: 'Dodaj eksport zamówień do CSV, z testami', split: 'Rozbiję to na trzy kroki i zacznę od samego zapisu.',
  goals: ['Zapis zamówień do CSV', 'Przycisk w tabeli', 'Testy dat i polskich znaków'], order: 'Zamowienie', exportFile: 'src/eksport.ts',
  exportCode: 'export function doCsv(wiersze: string[][]): string {\n  return wiersze.map((w) => w.join(\';\')).join(\'\\n\');\n}\n',
  tableFile: 'src/tabela.tsx', tableCode: ['<Tabela />', '<Tabela />\n<Eksportuj />'], failing: '✖ data w strefie UTC\n✖ polskie znaki',
  broken: 'Dwa testy nie przechodzą. Data zmienia dzień o północy, szukam, gdzie gubimy strefę.', fix: ['data.toISOString()', "data.toLocaleDateString('pl-PL')"], commit: 'Dodaj eksport zamówień do CSV',
  exported: `Eksport do CSV działa i jest zapisany w commicie na gałęzi \`feat/eksport-csv\`.

- przycisk **Eksportuj** w tabeli zamówień
- plik ma polskie znaki i średniki, więc Excel otwiera go bez pytania
- po drodze wywróciły się dwa testy dat. Winna była strefa czasowa, już poprawiona`,
  guide: 'Krótszy przewodnik', guideTask: 'Skróć przewodnik na start, nikt go nie czyta do końca', ask: 'Przewodnik ma dwanaście ekranów. Zanim zacznę ciąć, muszę wiedzieć, dla kogo jest.',
  question: 'Dla kogo ma być przewodnik?', header: 'Czytelnik', readers: [{ label: 'Nowa osoba w zespole', description: 'Od zera do działającego projektu.' }, { label: 'Klient', description: 'Bez kodu, za to ze zrzutami ekranu.' }],
  guideCode: '# Pierwsze kroki\n\n```bash\nnpm create sklep\n```\n', pull: 'https://github.com/przyklad/sklep-docs/pull/27',
  guided: 'Przewodnik jest gotowy: **trzy ekrany zamiast dwunastu**. Zaczyna się od jednej komendy, a reszta jest pod rozwijanymi nagłówkami.',
  runTests: 'Uruchom testy', save: 'Zapisz zmiany', openPull: 'Otwórz pull request', pastTalk: 'Dodaj kody rabatowe',
  encore: 'To jest demo, więc niczego naprawdę nie uruchamiam. W prawdziwej wyprawie pracowałbym teraz w Twoim repozytorium.',
  files: ['README.md', 'package.json', 'src/koszyk.ts', 'src/koszyk.test.ts', 'src/eksport.ts', 'src/tabela.tsx', 'docs/pierwsze-kroki.md'],
};

const EN: Tale = {
  shop: 'shop', docs: 'docs', branch: 'feat/csv-export', exportPath: 'feat-csv-export', guidePath: 'docs/first-steps.md',
  cart: 'Cart total is NaN', cartFile: 'src/cart.ts',
  loop: (sign) => `  let total = 0;\n  for (let i = 0; i ${sign} prices.length; i++) {\n    total += prices[i];\n  }\n  return total;`,
  look: 'I will look at the cart first and then ask for a review.', reviewTask: 'Review the cart', reviewStep: 'Checking the loop bounds in the cart', search: 'prices',
  review: `## Verdict: needs a fix

\`src/cart.ts\` has **one bug** that always turns the total into \`NaN\`.

### 1. The loop goes one step too far

\`\`\`ts
for (let i = 0; i <= prices.length; i++) {
  total += prices[i];
}
\`\`\`

The last pass reads \`prices[prices.length]\`, which is \`undefined\`.

| Input | Expected | Actual |
|---|---|---|
| \`[]\` | 0 | NaN |
| \`[10, 5]\` | 15 | NaN |

Apart from that the code is easy to read and I have no other remarks.`,
  kept: 'All right, I am leaving the file as it is.',
  answer: `I fixed the cart total. The reviewer was right: the loop read one element too many.

- changed the condition to \`i < prices.length\`
- tests pass: **12 of 12**

Should I add a test for an empty cart?`,
  exporter: 'Export orders to CSV', exportTask: 'Add a CSV export of orders, with tests', split: 'I will split this into three steps and start with writing the file.',
  goals: ['Write orders to CSV', 'Button in the table', 'Tests for dates and accents'], order: 'Order', exportFile: 'src/export.ts',
  exportCode: 'export function toCsv(rows: string[][]): string {\n  return rows.map((r) => r.join(\';\')).join(\'\\n\');\n}\n',
  tableFile: 'src/table.tsx', tableCode: ['<Table />', '<Table />\n<Export />'], failing: '✖ date in the UTC zone\n✖ accented letters',
  broken: 'Two tests fail. The date changes at midnight, so I am looking for the place where we lose the time zone.', fix: ['date.toISOString()', "date.toLocaleDateString('en-GB')"], commit: 'Add CSV export of orders',
  exported: `The CSV export works and is committed on the \`feat/csv-export\` branch.

- an **Export** button in the orders table
- accented letters and semicolons, so Excel opens the file without questions
- two date tests failed along the way. The time zone was to blame, and it is fixed now`,
  guide: 'Shorter guide', guideTask: 'Shorten the getting started guide, nobody reads it to the end', ask: 'The guide is twelve screens long. Before I start cutting, I need to know who it is for.',
  question: 'Who is the guide for?', header: 'Reader', readers: [{ label: 'A new team member', description: 'From zero to a running project.' }, { label: 'A customer', description: 'No code, but with screenshots.' }],
  guideCode: '# First steps\n\n```bash\nnpm create shop\n```\n', pull: 'https://github.com/example/shop-docs/pull/27',
  guided: 'The guide is ready: **three screens instead of twelve**. It starts with one command, and the rest sits under expandable headings.',
  runTests: 'Run the tests', save: 'Save the changes', openPull: 'Open a pull request', pastTalk: 'Add discount codes',
  encore: 'This is a demo, so I am not really running anything. In a real quest I would be working in your repository now.',
  files: ['README.md', 'package.json', 'src/cart.ts', 'src/cart.test.ts', 'src/export.ts', 'src/table.tsx', 'docs/first-steps.md'],
};

const tests = (pass: number, fail: number) => `ℹ tests ${pass + fail}\nℹ pass ${pass}\nℹ fail ${fail}\n`;

/** Rekwizyty dla scenariusza: każdy wysyła te same wiadomości, które wysłałoby SDK. */
interface Props {
  wait(seconds: number): Promise<void>;
  speak(text: string): Promise<void>;
  use(name: string, input: object, seconds: number, output?: string, failed?: boolean): Promise<void>;
  /** Prośba o zgodę; false, gdy człowiek odmówił. */
  ask(name: string, input: object, suggestions?: PermissionUpdate[]): Promise<boolean>;
  goals(list: string[], done: number): Promise<void>;
  summon(kind: string, title: string, search: string, progress: string, report: string): Promise<void>;
}
type Script = (stage: Props) => Promise<void>;

const cart = (tale: Tale): Script => async ({ wait, speak, use, ask, summon }) => {
  await speak(tale.look);
  await use('Read', { file_path: tale.cartFile }, 4);
  await summon('code-reviewer', tale.reviewTask, tale.search, tale.reviewStep, tale.review);
  await wait(2);
  const edit = { file_path: tale.cartFile, old_string: tale.loop('<='), new_string: tale.loop('<') };
  if (!(await ask('Edit', edit, [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }]))) return speak(tale.kept);
  await wait(1);
  await use('Bash', { command: 'npm test', description: tale.runTests }, 4, tests(12, 0));
  await speak(tale.answer);
};

const exporter = (tale: Tale): Script => async ({ wait, speak, use, goals }) => {
  const runTests = { command: 'npm test', description: tale.runTests };
  await speak(tale.split);
  await goals(tale.goals, 0);
  await use('Grep', { pattern: tale.order }, 5);
  await use('Write', { file_path: tale.exportFile, content: tale.exportCode }, 6);
  await goals(tale.goals, 1);
  await use('Edit', { file_path: tale.tableFile, old_string: tale.tableCode[0], new_string: tale.tableCode[1] }, 6);
  await goals(tale.goals, 2);
  await use('Bash', runTests, 6, `${tale.failing}\n${tests(39, 2)}`, true);
  await speak(tale.broken);
  await wait(6);
  await use('Edit', { file_path: tale.exportFile, old_string: tale.fix[0], new_string: tale.fix[1] }, 9);
  await use('Bash', runTests, 6, tests(41, 0));
  await goals(tale.goals, 3);
  await use('Bash', { command: `git commit -am "${tale.commit}"`, description: tale.save }, 3, `[${tale.branch} 4f1c9d2] ${tale.commit}\n 3 files changed, 58 insertions(+), 4 deletions(-)\n`);
  await speak(tale.exported);
};

const guide = (tale: Tale): Script => async ({ speak, use, ask }) => {
  await use('Glob', { pattern: 'docs/**/*.md' }, 5);
  await use('Read', { file_path: tale.guidePath }, 6);
  await speak(tale.ask);
  await ask('AskUserQuestion', { questions: [{ question: tale.question, header: tale.header, multiSelect: false, options: tale.readers }] });
  await use('Write', { file_path: tale.guidePath, content: tale.guideCode }, 6);
  await use('Bash', { command: 'gh pr create --fill', description: tale.openPull }, 4, `${tale.pull}\n`);
  await speak(tale.guided);
};

const encore = (tale: Tale): Script => async ({ speak, use }) => {
  await use('Read', { file_path: 'README.md' }, 3);
  await speak(tale.encore);
};

interface Land { tale: Tale; script: Script; survey: Survey; branch: string }
const WORKTREES = '/.claude/worktrees/';
function landsOf(tale: Tale): Record<string, Land> {
  const [shop, docs] = [`/demo/${tale.shop}`, `/demo/${tale.docs}`];
  const side = `${shop}${WORKTREES}${tale.exportPath}`;
  const survey = (name: string, path: string, rest: Partial<Survey> = {}): Survey => ({ name, path, talks: [], worktrees: [{ path, branch: 'main', main: true }], bases: ['main'], ...rest });
  return {
    [shop]: {
      tale, script: cart(tale), branch: 'main',
      survey: survey(tale.shop, shop, {
        talks: [{ id: 'dawna', title: tale.pastTalk, branch: 'main', at: Date.now() - 86_400_000 }],
        worktrees: [{ path: shop, branch: 'main', main: true }, { path: side, branch: tale.branch, main: false }],
      }),
    },
    [side]: { tale, script: exporter(tale), branch: tale.branch, survey: survey(tale.shop, shop, { worktrees: [] }) },
    [docs]: { tale, script: guide(tale), branch: 'main', survey: survey(tale.docs, docs) },
  };
}
const LANDS: Record<string, Land> = { ...landsOf(PL), ...landsOf(EN) };
const told = () => tr(PL, EN);
/** Nowy worktree dziedziczy historię po swoim repozytorium. */
const landAt = (path: string): Land => LANDS[path] ?? LANDS[path.split(WORKTREES)[0]!] ?? LANDS[`/demo/${told().shop}`]!;

const patchOf = ({ cartFile, loop }: Tale) => {
  const [before, after] = [loop('<=').split('\n'), loop('<').split('\n')];
  return [`diff --git a/${cartFile} b/${cartFile}`, `--- a/${cartFile}`, `+++ b/${cartFile}`, '@@ -4,5 +4,5 @@', ` ${before[0]}`, `-${before[1]}`, `+${after[1]}`, ...before.slice(2).map((line) => ` ${line}`), ''].join('\n');
};

/** Zmyślone repozytoria, żeby demo nie dotykało dysku. */
export const demoLands: Lands = {
  locate: async (path) => ({ path, root: path, name: landAt(path).survey.name, branch: LANDS[path]?.branch ?? path.split('/').pop()!, worktree: path.includes(WORKTREES) }),
  projects: async () => Object.entries(LANDS).filter(([path, { tale }]) => tale === told() && !path.includes(WORKTREES)).map(([path, { survey, branch }], i) => ({ name: survey.name, path, branch, at: Date.now() - i * 3_600_000 })),
  folders: async (typed) => Object.keys(LANDS).filter((path) => LANDS[path]!.tale === told() && path.startsWith(typed)),
  survey: async (path) => landAt(path).survey,
  fork: async (path, branch) => `${path}${WORKTREES}${branch.replaceAll('/', '-')}`,
  unfork: async () => {},
  tip: async () => ({ hash: '', subject: '', at: 0 }),
  files: async (cwd) => landAt(cwd).tale.files,
  changes: async (cwd) => ({ branch: landAt(cwd).branch, base: tr('od ostatniego commita', 'since the last commit'), commits: [], files: parsePatch(patchOf(landAt(cwd).tale)), hidden: 0 }),
  history: async () => [],
};

/** Trzy wyprawy na start: jedna czeka na Twój prompt, dwie już pracują. */
export async function openDemo(guild: Guild): Promise<void> {
  const tale = told();
  const embark = (path: string, title: string, task = '') => guild.act({ act: 'embark', path, title, task, branch: null, from: null, resume: null, model: null, effort: null, mode: 'default' });
  guild.invite = (await embark(`/demo/${tale.shop}`, tale.cart)) as string;
  await embark(`/demo/${tale.shop}${WORKTREES}${tale.exportPath}`, tale.exporter, tale.exportTask);
  await embark(`/demo/${tale.docs}`, tale.guide, tale.guideTask);
}



/** Zmyślone zużycie planu, wspólne dla wszystkich wypraw. Rośnie z każdym narzędziem, a okno odnawia się po dziesięciu minutach, żeby dało się zobaczyć i postój, i jego koniec. */
class DemoPlan {
  private windows = { five_hour: { used: 62, length: 10 * 60_000, resetsAt: 0 }, seven_day: { used: 31, length: 3 * 24 * 3_600_000, resetsAt: 0 } };

  constructor() {
    for (const window of Object.values(this.windows)) window.resetsAt = Date.now() + window.length;
  }

  spend(): void {
    this.windows.five_hour.used = Math.min(100, this.windows.five_hour.used + 1);
    this.windows.seven_day.used = Math.min(100, this.windows.seven_day.used + 0.1);
  }

  /** To samo, co podaje `rate_limit_event`: części całości i sekundy. */
  get event(): object {
    return { status: 'allowed', unifiedWindows: this.read(({ used, resetsAt }) => ({ utilization: used / 100, resetsAt: Math.round(resetsAt / 1000), status: 'allowed' })) };
  }

  /** To samo, co odpowiada pytanie o zużycie: procenty i data w ISO. */
  get answer(): object {
    return { rate_limits_available: true, rate_limits: this.read(({ used, resetsAt }) => ({ utilization: Math.round(used), utilization_precise: used, resets_at: new Date(resetsAt).toISOString() })) };
  }

  private read<T>(show: (window: { used: number; resetsAt: number }) => T): Record<string, T> {
    for (const window of Object.values(this.windows)) if (window.resetsAt <= Date.now()) Object.assign(window, { used: 0, resetsAt: Date.now() + window.length });
    return Object.fromEntries(Object.entries(this.windows).map(([name, window]) => [name, show(window)]));
  }
}

/** Udaje Claude Code tymi samymi wiadomościami, które wysyła SDK. Do pokazu i testów w przeglądarce. */
export function demoAgent(pace = 1): RunAgent {
  const plan = new DemoPlan();
  return ({ prompt, options }) => {
    const out = new Channel<SDKMessage>();
    let turn = 0;
    let calls = 0;
    let effort: string = options.effort ?? 'high';
    /** Pamięć rozmowy: rośnie z każdą wypowiedzią i narzędziem, a /compact ją skraca. */
    let memory = 24_000;
    const weigh = (tokens: number) => ({ input_tokens: memory += tokens, output_tokens: 0 });
    /** Bieżąca tura. Przerwanie odrzuca wszystkie jej oczekiwania i wycofuje prośby, tak jak robi to SDK. */
    let stop = new AbortController();
    const tasks = new Set<string>();
    // Demo składa tylko te pola, które czyta World.
    const send = (message: object) => out.push(message as SDKMessage);
    const finish = (task: string, status: string, summary: string) => {
      if (tasks.delete(task)) send({ type: 'system', subtype: 'task_notification', task_id: task, status, summary });
    };
    const began = (id: string, name: string, input: object, agent?: string) => {
      send({ type: 'assistant', parent_tool_use_id: agent ? 'wezwanie' : null, agent_id: agent, message: { content: [{ type: 'tool_use', id, name, input }], ...(agent ? {} : { usage: weigh(9000) }) } });
      plan.spend();
      send({ type: 'rate_limit_event', rate_limit_info: plan.event });
    };
    const ended = (id: string, content: string, agent?: string, isError = false) => send({
      type: 'user', parent_tool_use_id: agent ? 'wezwanie' : null, agent_id: agent, message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] },
    });

    const wait = (seconds: number) => sleep(seconds * 1000 * pace, undefined, { signal: stop.signal });
    const stage: Props = {
      wait,
      async speak(text) {
        send({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start' } });
        send({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_start', content_block: { type: 'text' } } });
        for (const word of text.split(/(?<=\s)/)) {
          send({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: word } } });
          await wait(0.03);
        }
        send({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text }], usage: weigh(1500) } });
      },
      async use(name, input, seconds, output = 'ok', failed = false) {
        const id = `narzedzie-${++calls}`;
        began(id, name, input);
        await wait(seconds);
        ended(id, output, undefined, failed);
        await wait(0.6);
      },
      async ask(name, input, suggestions) {
        const id = `narzedzie-${++calls}`;
        began(id, name, input);
        const verdict = await options.canUseTool!(name, input as Record<string, unknown>, { signal: stop.signal, toolUseID: id, requestId: `zgoda-${calls}`, suggestions });
        stop.signal.throwIfAborted();
        const allowed = verdict?.behavior === 'allow';
        ended(id, allowed ? 'ok' : verdict?.message ?? '', undefined, !allowed);
        return allowed;
      },
      async goals(list, done) {
        const id = `narzedzie-${++calls}`;
        began(id, 'TodoWrite', { todos: list.map((content, i) => ({ content, activeForm: content, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending' })) });
        ended(id, 'ok');
      },
      async summon(kind, title, search, progress, report) {
        const [id, task] = [`narzedzie-${++calls}`, `zadanie-${calls}`];
        began(id, 'Agent', { description: title, subagent_type: kind });
        await wait(1.5);
        tasks.add(task);
        send({ type: 'system', subtype: 'task_started', task_id: task, tool_use_id: id, subagent_type: kind, task_type: 'local_agent', description: title });
        began(`${id}-szuka`, 'Grep', { pattern: search }, task);
        await wait(3);
        send({ type: 'system', subtype: 'task_progress', task_id: task, description: progress });
        await wait(3);
        ended(`${id}-szuka`, '…', task);
        send({ type: 'assistant', parent_tool_use_id: 'wezwanie', agent_id: task, message: { content: [{ type: 'text', text: report }] } });
        finish(task, 'completed', tr('Gotowe', 'Done'));
        ended(id, '…');
      },
    };

    void (async () => {
      for await (const { message } of prompt as AsyncIterable<SDKUserMessage>) {
        stop = new AbortController();
        const wanted = typeof message.content === 'string' ? /^\/effort\s+(\S+)/.exec(message.content)?.[1] : undefined;
        if (wanted) {
          const known = EFFORTS.some((level) => level === wanted);
          if (known) effort = wanted;
          const text = known ? `Set effort level to ${wanted}` : `Unknown option: ${wanted}. Options: ${EFFORTS.join(', ')}`;
          send({ type: 'assistant', parent_tool_use_id: null, message: { model: '<synthetic>', content: [{ type: 'text', text }], usage: { input_tokens: 0, output_tokens: 0 } } });
          send({ type: 'result', subtype: 'success', result: text, is_error: false });
          continue;
        }
        if (typeof message.content === 'string' && message.content.startsWith('/compact')) {
          memory = 18_000;
          send({ type: 'system', subtype: 'compact_boundary', compact_metadata: { trigger: 'manual', pre_tokens: 0 } });
          send({ type: 'result', subtype: 'success', result: '', is_error: false });
          continue;
        }
        const land = landAt(options.cwd ?? '');
        const script = turn++ ? encore(land.tale) : land.script;
        await script(stage).then(
          () => send({ type: 'result', subtype: 'success', result: '', is_error: false, total_cost_usd: 0.12 * turn }),
          (error: unknown) => {
            if (!stop.signal.aborted) throw error;
            for (const task of tasks) finish(task, 'stopped', tr('Przerwano', 'Interrupted'));
            send({ type: 'result', subtype: 'error_during_execution', errors: [] });
          },
        );
      }
    })();
    send({ type: 'system', subtype: 'init', model: 'demo', permissionMode: options.permissionMode, session_id: options.resume ?? `demo-${options.cwd}` });

    const stream: AgentStream = {
      [Symbol.asyncIterator]: () => out[Symbol.asyncIterator](),
      initializationResult: async () => ({
        agents: [
          { name: 'code-reviewer', description: tr('Czyta zmiany i szuka błędów, zanim znajdzie je ktoś inny.', 'Reads the changes and finds bugs before someone else does.') },
          { name: 'Explore', description: tr('Przeszukuje kod i odpowiada, gdzie co jest.', 'Searches the code and tells you where things are.') },
          { name: 'Plan', description: tr('Układa plan większej zmiany.', 'Plans a bigger change.') },
        ],
        commands: [
          { name: 'compact', description: tr('Skróć pamięć rozmowy', 'Shorten the conversation memory'), argumentHint: tr('[na czym się skupić]', '[what to focus on]') },
          { name: 'effort', description: tr('Ustaw poziom effort', 'Set the effort level'), argumentHint: `<${EFFORTS.join('|')}>` },
          { name: 'review', description: tr('Przejrzyj zmiany', 'Review the changes'), argumentHint: '' },
          { name: 'init', description: tr('Opisz projekt w CLAUDE.md', 'Describe the project in CLAUDE.md'), argumentHint: '' },
        ],
        models: [{ value: 'demo', displayName: 'Demo', description: tr('Udawany agent, nie zużywa limitu', 'A scripted agent, uses no plan limit'), supportsEffort: true, supportedEffortLevels: [...EFFORTS], supportsAutoMode: true }],
      }),
      interrupt: async () => stop.abort(),
      stopTask: async (id) => finish(id, 'stopped', tr('Odesłany', 'Sent away')),
      setModel: async () => {},
      setPermissionMode: async () => {},
      getContextUsage: async () => ({ totalTokens: memory, maxTokens: 200_000 }),
      getSettings: async () => ({ applied: { effort } }),
      usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: async () => plan.answer,
      close: () => {
        stop.abort();
        out.end();
      },
    };
    return stream;
  };
}

class Channel<T> implements AsyncIterable<T> {
  private items: T[] = [];
  private ended = false;
  private wake: (() => void) | null = null;

  push(item: T): void {
    this.items.push(item);
    this.wake?.();
  }

  end(): void {
    this.ended = true;
    this.wake?.();
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<T> {
    for (;;) {
      if (this.items.length) yield this.items.shift()!;
      else if (this.ended) return;
      else await new Promise<void>((wake) => { this.wake = wake; });
    }
  }
}
