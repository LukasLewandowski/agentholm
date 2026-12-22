import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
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

const ANSWER = `Poprawiłem sumowanie w koszyku. Sędzia miał rację: pętla czytała o jeden element za dużo.

- zmieniłem warunek na \`i < ceny.length\`
- testy przechodzą: **12 z 12**

Czy mam dopisać test dla pustego koszyka?`;

/** Udaje Claude Code tymi samymi wiadomościami, które wysyła SDK. Do pokazu i testów w przeglądarce. */
export function demoAgent(pace = 1): RunAgent {
  return ({ prompt, options }) => {
    const out = new Channel<SDKMessage>();
    let turn = 0;
    let stopped = false;
    const wait = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000 * pace));
    // Demo składa tylko te pola, które czyta World.
    const send = (message: object) => { if (!stopped) out.push(message as SDKMessage); };
    const tool = (id: string, name: string, input: object, agent?: string) => send({
      type: 'assistant', parent_tool_use_id: agent ? 'wezwanie' : null, agent_id: agent, message: { content: [{ type: 'tool_use', id, name, input }] },
    });
    const done = (id: string, content: string, agent?: string, isError = false) => send({
      type: 'user', parent_tool_use_id: agent ? 'wezwanie' : null, agent_id: agent, message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] },
    });
    const speak = async (text: string) => {
      send({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start' } });
      send({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_start', content_block: { type: 'text' } } });
      for (const word of text.split(/(?<=\s)/)) {
        send({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: word } } });
        await wait(0.03);
      }
      send({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
    };

    async function play(): Promise<void> {
      const n = ++turn;
      const id = (name: string) => `${name}-${n}`;
      stopped = false;
      await speak('Najpierw obejrzę koszyk, a potem poproszę o przegląd.');
      tool(id('read'), 'Read', { file_path: 'src/koszyk.ts' });
      await wait(4);
      done(id('read'), '…');

      tool(id('agent'), 'Agent', { description: 'Przejrzyj koszyk', subagent_type: 'code-reviewer' });
      await wait(1.5);
      const task = id('zadanie');
      send({ type: 'system', subtype: 'task_started', task_id: task, tool_use_id: id('agent'), subagent_type: 'code-reviewer', task_type: 'local_agent', description: 'Przejrzyj koszyk' });
      tool(id('grep'), 'Grep', { pattern: 'ceny' }, task);
      await wait(3);
      send({ type: 'system', subtype: 'task_progress', task_id: task, description: 'Sprawdzam granice pętli w koszyku' });
      await wait(3);
      done(id('grep'), '…', task);
      send({ type: 'assistant', parent_tool_use_id: 'wezwanie', agent_id: task, message: { content: [{ type: 'text', text: REVIEW }] } });
      send({ type: 'system', subtype: 'task_notification', task_id: task, status: 'completed', summary: 'Gotowe' });
      done(id('agent'), '…');
      await wait(2);
      if (stopped) return;

      const edit = { file_path: 'src/koszyk.ts', old_string: '  let suma = 0;\n  for (let i = 0; i <= ceny.length; i++) {\n    suma += ceny[i];\n  }\n  return suma;', new_string: '  let suma = 0;\n  for (let i = 0; i < ceny.length; i++) {\n    suma += ceny[i];\n  }\n  return suma;' };
      tool(id('edit'), 'Edit', edit);
      const verdict = await options.canUseTool!('Edit', edit, {
        signal: new AbortController().signal, toolUseID: id('edit'), requestId: id('zgoda'),
        suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }],
      });
      if (stopped) return;
      if (verdict?.behavior !== 'allow') {
        done(id('edit'), verdict?.message ?? '', undefined, true);
        await speak('Dobrze, zostawiam plik bez zmian.');
      } else {
        done(id('edit'), 'ok');
        await wait(2);
        tool(id('bash'), 'Bash', { command: 'npm test', description: 'Uruchom testy' });
        await wait(4);
        done(id('bash'), '✔ 12 testów przeszło\n');
        await speak(ANSWER);
      }
      send({ type: 'result', subtype: 'success', result: '', is_error: false });
    }

    void (async () => {
      for await (const _ of prompt as AsyncIterable<SDKUserMessage>) await play();
    })();
    send({ type: 'system', subtype: 'init', model: 'demo', session_id: 'demo' });

    const stream: AgentStream = {
      [Symbol.asyncIterator]: () => out[Symbol.asyncIterator](),
      initializationResult: async () => ({
        agents: [
          { name: 'code-reviewer', description: 'Czyta zmiany i szuka błędów, zanim znajdzie je ktoś inny.' },
          { name: 'Explore', description: 'Przeszukuje kod i odpowiada, gdzie co jest.' },
          { name: 'Plan', description: 'Układa plan większej zmiany.' },
          { name: 'general-purpose', description: 'Do wszystkiego, co nie ma specjalisty.' },
        ],
      }),
      interrupt: async () => {
        send({ type: 'result', subtype: 'error_during_execution', errors: [] });
        stopped = true;
      },
      stopTask: async (id) => send({ type: 'system', subtype: 'task_notification', task_id: id, status: 'stopped', summary: 'Odesłany' }),
      close: () => out.end(),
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
