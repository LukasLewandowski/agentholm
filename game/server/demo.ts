import { setTimeout as sleep } from 'node:timers/promises';
import type { PermissionUpdate, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Survey } from '../shared/protocol.ts';
import type { Guild } from './guild.ts';
import { type Lands, parsePatch } from './lands.ts';
import type { AgentStream, RunAgent } from './session.ts';

const REVIEW = `## Werdykt: do poprawy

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

Poza tym kod jest czytelny i nie mam więcej uwag.`;

const ANSWER = `Poprawiłem sumowanie w koszyku. Recenzent miał rację: pętla czytała o jeden element za dużo.

- zmieniłem warunek na \`i < ceny.length\`
- testy przechodzą: **12 z 12**

Czy mam dopisać test dla pustego koszyka?`;

const EXPORT_DONE = `Eksport do CSV działa i jest zapisany w commicie na gałęzi \`feat/eksport-csv\`.

- przycisk **Eksportuj** w tabeli zamówień
- plik ma polskie znaki i średniki, więc Excel otwiera go bez pytania
- po drodze wywróciły się dwa testy dat. Winna była strefa czasowa, już poprawiona`;

const GUIDE_DONE = `Przewodnik jest gotowy: **trzy ekrany zamiast dwunastu**. Zaczyna się od jednej komendy, a reszta jest pod rozwijanymi nagłówkami.`;

const tests = (pass: number, fail: number) => `ℹ tests ${pass + fail}\nℹ pass ${pass}\nℹ fail ${fail}\n`;

/** Rekwizyty dla scenariusza: każdy wysyła te same wiadomości, które wysłałoby SDK. */
interface Props {
  wait(seconds: number): Promise<void>;
  speak(text: string): Promise<void>;
  use(name: string, input: object, seconds: number, output?: string, failed?: boolean): Promise<void>;
  /** Prośba o zgodę; false, gdy człowiek odmówił. */
  ask(name: string, input: object, suggestions?: PermissionUpdate[]): Promise<boolean>;
  goals(list: string[], done: number): Promise<void>;
  summon(kind: string, title: string, search: string, report: string): Promise<void>;
}
type Script = (stage: Props) => Promise<void>;

const cart: Script = async ({ wait, speak, use, ask, summon }) => {
  await speak('Najpierw obejrzę koszyk, a potem poproszę o przegląd.');
  await use('Read', { file_path: 'src/koszyk.ts' }, 4);
  await summon('code-reviewer', 'Przejrzyj koszyk', 'ceny', REVIEW);
  await wait(2);
  const edit = {
    file_path: 'src/koszyk.ts',
    old_string: '  let suma = 0;\n  for (let i = 0; i <= ceny.length; i++) {\n    suma += ceny[i];\n  }\n  return suma;',
    new_string: '  let suma = 0;\n  for (let i = 0; i < ceny.length; i++) {\n    suma += ceny[i];\n  }\n  return suma;',
  };
  if (!(await ask('Edit', edit, [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }]))) return speak('Dobrze, zostawiam plik bez zmian.');
  await wait(1);
  await use('Bash', { command: 'npm test', description: 'Uruchom testy' }, 4, tests(12, 0));
  await speak(ANSWER);
};

const GOALS = ['Zapis zamówień do CSV', 'Przycisk w tabeli', 'Testy dat i polskich znaków'];
const exporter: Script = async ({ wait, speak, use, goals }) => {
  await speak('Rozbiję to na trzy kroki i zacznę od samego zapisu.');
  await goals(GOALS, 0);
  await use('Grep', { pattern: 'Zamowienie' }, 5);
  await use('Write', { file_path: 'src/eksport.ts', content: 'export function doCsv(wiersze: string[][]): string {\n  return wiersze.map((w) => w.join(\';\')).join(\'\\n\');\n}\n' }, 6);
  await goals(GOALS, 1);
  await use('Edit', { file_path: 'src/tabela.tsx', old_string: '<Tabela />', new_string: '<Tabela />\n<Eksportuj />' }, 6);
  await goals(GOALS, 2);
  await use('Bash', { command: 'npm test', description: 'Uruchom testy' }, 6, `✖ data w strefie UTC\n✖ polskie znaki\n${tests(39, 2)}`, true);
  await speak('Dwa testy nie przechodzą. Data zmienia dzień o północy, szukam, gdzie gubimy strefę.');
  await wait(6);
  await use('Edit', { file_path: 'src/eksport.ts', old_string: 'data.toISOString()', new_string: "data.toLocaleDateString('pl-PL')" }, 9);
  await use('Bash', { command: 'npm test', description: 'Uruchom testy' }, 6, tests(41, 0));
  await goals(GOALS, 3);
  await use('Bash', { command: 'git commit -am "Dodaj eksport zamówień do CSV"', description: 'Zapisz zmiany' }, 3, '[feat/eksport-csv 4f1c9d2] Dodaj eksport zamówień do CSV\n 3 files changed, 58 insertions(+), 4 deletions(-)\n');
  await speak(EXPORT_DONE);
};

const guide: Script = async ({ speak, use, ask }) => {
  await use('Glob', { pattern: 'docs/**/*.md' }, 5);
  await use('Read', { file_path: 'docs/pierwsze-kroki.md' }, 6);
  await speak('Przewodnik ma dwanaście ekranów. Zanim zacznę ciąć, muszę wiedzieć, dla kogo jest.');
  await ask('AskUserQuestion', { questions: [{
    question: 'Dla kogo ma być przewodnik?', header: 'Czytelnik', multiSelect: false,
    options: [{ label: 'Nowa osoba w zespole', description: 'Od zera do działającego projektu.' }, { label: 'Klient', description: 'Bez kodu, za to ze zrzutami ekranu.' }],
  }] });
  await use('Write', { file_path: 'docs/pierwsze-kroki.md', content: '# Pierwsze kroki\n\n```bash\nnpm create sklep\n```\n' }, 6);
  await use('Bash', { command: 'gh pr create --fill', description: 'Otwórz pull request' }, 4, 'https://github.com/przyklad/sklep-docs/pull/27\n');
  await speak(GUIDE_DONE);
};

const encore: Script = async ({ speak, use }) => {
  await use('Read', { file_path: 'README.md' }, 3);
  await speak('To jest demo, więc niczego naprawdę nie uruchamiam. W prawdziwej wyprawie pracowałbym teraz w Twoim repozytorium.');
};

const LANDS: Record<string, { script: Script; survey: Survey; branch: string }> = {
  '/demo/sklep': {
    script: cart, branch: 'main',
    survey: {
      name: 'sklep', path: '/demo/sklep', talks: [{ id: 'dawna', title: 'Dodaj kody rabatowe', branch: 'main', at: Date.now() - 86_400_000 }],
      worktrees: [{ path: '/demo/sklep', branch: 'main', main: true }, { path: '/demo/sklep/.claude/worktrees/feat-eksport-csv', branch: 'feat/eksport-csv', main: false }], bases: ['main'],
    },
  },
  '/demo/sklep/.claude/worktrees/feat-eksport-csv': { script: exporter, branch: 'feat/eksport-csv', survey: { name: 'sklep', path: '/demo/sklep', talks: [], worktrees: [], bases: ['main'] } },
  '/demo/dokumentacja': {
    script: guide, branch: 'main', survey: { name: 'dokumentacja', path: '/demo/dokumentacja', talks: [], worktrees: [{ path: '/demo/dokumentacja', branch: 'main', main: true }], bases: ['main'] },
  },
};
const landAt = (path: string) => LANDS[path] ?? LANDS['/demo/sklep']!;

const PATCH = `diff --git a/src/koszyk.ts b/src/koszyk.ts
--- a/src/koszyk.ts
+++ b/src/koszyk.ts
@@ -3,7 +3,7 @@ export function suma(ceny: number[]): number {
   let suma = 0;
-  for (let i = 0; i <= ceny.length; i++) {
+  for (let i = 0; i < ceny.length; i++) {
     suma += ceny[i];
   }
   return suma;
`;

/** Zmyślone repozytoria, żeby demo nie dotykało dysku. */
export const demoLands: Lands = {
  locate: async (path) => ({ path, root: path, name: landAt(path).survey.name, branch: LANDS[path]?.branch ?? path.split('/').pop()!, worktree: path.includes('/worktrees/') }),
  projects: async () => Object.entries(LANDS).filter(([path]) => !path.includes('/worktrees/')).map(([path, { survey, branch }], i) => ({ name: survey.name, path, branch, at: Date.now() - i * 3_600_000 })),
  folders: async (typed) => Object.keys(LANDS).filter((path) => path.startsWith(typed)),
  survey: async (path) => landAt(path).survey,
  fork: async (path, branch) => `${path}/.claude/worktrees/${branch.replaceAll('/', '-')}`,
  unfork: async () => {},
  tip: async () => ({ hash: '', subject: '', at: 0 }),
  files: async () => ['README.md', 'package.json', 'src/koszyk.ts', 'src/koszyk.test.ts', 'src/eksport.ts', 'src/tabela.tsx', 'docs/pierwsze-kroki.md'],
  changes: async (cwd) => ({ branch: landAt(cwd).branch, base: 'od ostatniego commita', commits: [], files: parsePatch(PATCH), hidden: 0 }),
  history: async () => [],
};

/** Trzy wyprawy na start: jedna czeka na Twój prompt, dwie już pracują. */
export async function openDemo(guild: Guild): Promise<void> {
  const embark = (path: string, title: string, task = '') => guild.act({ act: 'embark', path, title, task, branch: null, from: null, resume: null });
  guild.invite = (await embark('/demo/sklep', 'Suma w koszyku to NaN')) as string;
  await embark('/demo/sklep/.claude/worktrees/feat-eksport-csv', 'Eksport zamówień do CSV', 'Dodaj eksport zamówień do CSV, z testami');
  await embark('/demo/dokumentacja', 'Krótszy przewodnik', 'Skróć przewodnik na start, nikt go nie czyta do końca');
}

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

/** Udaje Claude Code tymi samymi wiadomościami, które wysyła SDK. Do pokazu i testów w przeglądarce. */
export function demoAgent(pace = 1): RunAgent {
  return ({ prompt, options }) => {
    const out = new Channel<SDKMessage>();
    let turn = 0;
    let calls = 0;
    let effort = 'high';
    /** Bieżąca tura. Przerwanie odrzuca wszystkie jej oczekiwania i wycofuje prośby, tak jak robi to SDK. */
    let stop = new AbortController();
    const tasks = new Set<string>();
    // Demo składa tylko te pola, które czyta World.
    const send = (message: object) => out.push(message as SDKMessage);
    const finish = (task: string, status: string, summary: string) => {
      if (tasks.delete(task)) send({ type: 'system', subtype: 'task_notification', task_id: task, status, summary });
    };
    const began = (id: string, name: string, input: object, agent?: string) => send({
      type: 'assistant', parent_tool_use_id: agent ? 'wezwanie' : null, agent_id: agent, message: { content: [{ type: 'tool_use', id, name, input }] },
    });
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
        send({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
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
      async summon(kind, title, search, report) {
        const [id, task] = [`narzedzie-${++calls}`, `zadanie-${calls}`];
        began(id, 'Agent', { description: title, subagent_type: kind });
        await wait(1.5);
        tasks.add(task);
        send({ type: 'system', subtype: 'task_started', task_id: task, tool_use_id: id, subagent_type: kind, task_type: 'local_agent', description: title });
        began(`${id}-szuka`, 'Grep', { pattern: search }, task);
        await wait(3);
        send({ type: 'system', subtype: 'task_progress', task_id: task, description: 'Sprawdzam granice pętli w koszyku' });
        await wait(3);
        ended(`${id}-szuka`, '…', task);
        send({ type: 'assistant', parent_tool_use_id: 'wezwanie', agent_id: task, message: { content: [{ type: 'text', text: report }] } });
        finish(task, 'completed', 'Gotowe');
        ended(id, '…');
      },
    };

    void (async () => {
      for await (const { message } of prompt as AsyncIterable<SDKUserMessage>) {
        stop = new AbortController();
        const wanted = typeof message.content === 'string' ? /^\/effort\s+(\S+)/.exec(message.content)?.[1] : undefined;
        if (wanted) {
          const known = EFFORTS.includes(wanted);
          if (known) effort = wanted;
          send({ type: 'result', subtype: 'success', result: known ? `Set effort level to ${wanted}` : `Unknown option: ${wanted}. Options: ${EFFORTS.join(', ')}`, is_error: false });
          continue;
        }
        const script = turn++ ? encore : landAt(options.cwd ?? '').script;
        await script(stage).then(
          () => send({ type: 'result', subtype: 'success', result: '', is_error: false, total_cost_usd: 0.12 * turn }),
          (error: unknown) => {
            if (!stop.signal.aborted) throw error;
            for (const task of tasks) finish(task, 'stopped', 'Przerwano');
            send({ type: 'result', subtype: 'error_during_execution', errors: [] });
          },
        );
      }
    })();
    send({ type: 'system', subtype: 'init', model: 'demo', session_id: options.resume ?? `demo-${options.cwd}` });

    const stream: AgentStream = {
      [Symbol.asyncIterator]: () => out[Symbol.asyncIterator](),
      initializationResult: async () => ({
        agents: [
          { name: 'code-reviewer', description: 'Czyta zmiany i szuka błędów, zanim znajdzie je ktoś inny.' },
          { name: 'Explore', description: 'Przeszukuje kod i odpowiada, gdzie co jest.' },
          { name: 'Plan', description: 'Układa plan większej zmiany.' },
        ],
        commands: [
          { name: 'compact', description: 'Skróć pamięć rozmowy', argumentHint: '[na czym się skupić]' },
          { name: 'effort', description: 'Ustaw poziom effort', argumentHint: `<${EFFORTS.join('|')}>` },
          { name: 'review', description: 'Przejrzyj zmiany', argumentHint: '' },
          { name: 'init', description: 'Opisz projekt w CLAUDE.md', argumentHint: '' },
        ],
        models: [{ value: 'demo', displayName: 'Demo', description: 'Udawany agent, nie zużywa limitu' }],
      }),
      interrupt: async () => stop.abort(),
      stopTask: async (id) => finish(id, 'stopped', 'Odesłany'),
      setModel: async () => {},
      setPermissionMode: async () => {},
      getContextUsage: async () => ({ totalTokens: 24_000 + turn * 18_000, maxTokens: 200_000 }),
      getSettings: async () => ({ applied: { effort } }),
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
