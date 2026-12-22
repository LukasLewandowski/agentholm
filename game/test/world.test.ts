import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { World, headline } from '../server/world.ts';
import type { ServerMessage } from '../shared/protocol.ts';

function game() {
  const sent: ServerMessage[] = [];
  const world = new World({ project: 'sklep', path: '/sklep' }, (m) => sent.push(structuredClone(m)));
  world.settle([{ name: 'code-reviewer', description: 'Czyta zmiany' }, { name: 'tester', description: 'Pisze testy' }]);
  const feed = (...messages: object[]) => messages.forEach((m) => world.handle(m as SDKMessage));
  const actor = (id: string) => world.snapshot().actors.find((a) => a.id === id);
  return { world, sent, feed, actor, entries: () => world.snapshot().entries };
}
const say = (text: string, agent?: string) => ({ type: 'assistant', agent_id: agent, parent_tool_use_id: agent ? 'x' : null, message: { content: [{ type: 'text', text }] } });
const use = (id: string, name: string, input: object, agent?: string) => ({ type: 'assistant', agent_id: agent, parent_tool_use_id: agent ? 'x' : null, message: { content: [{ type: 'tool_use', id, name, input }] } });
const result = (id: string, content: string, agent?: string, is_error = false) => ({ type: 'user', agent_id: agent, parent_tool_use_id: agent ? 'x' : null, message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } });
const started = (id: string, kind: string, extra = {}) => ({ type: 'system', subtype: 'task_started', task_id: id, tool_use_id: `t-${id}`, subagent_type: kind, task_type: 'local_agent', description: `Zadanie ${id}`, ...extra });
const ended = (id: string, status = 'completed') => ({ type: 'system', subtype: 'task_notification', task_id: id, status, summary: 'streszczenie' });
const success = (text = '') => ({ type: 'result', subtype: 'success', is_error: false, result: text });

test('towarzysz idzie do budynku swojego narzędzia, a po turze wraca do gracza', () => {
  const { world, feed, actor, entries } = game();
  world.prompt('Popraw koszyk', null);
  assert.equal(actor('companion')!.status, 'thinking');
  assert.equal(world.realm.busy, true);

  feed(use('1', 'Edit', { file_path: '/sklep/koszyk.ts', old_string: 'a', new_string: 'b' }));
  assert.deepEqual([actor('companion')!.location, actor('companion')!.status, actor('companion')!.bubble], ['forge', 'working', 'Edit: koszyk.ts']);
  feed(result('1', 'ok'));
  assert.equal(actor('companion')!.status, 'thinking');

  feed(say('Gotowe. Reszta bez zmian.'), success('Gotowe. Reszta bez zmian.'));
  assert.deepEqual([actor('companion')!.location, actor('companion')!.status, actor('companion')!.bubble], ['player', 'idle', 'Gotowe.']);
  assert.equal(world.realm.busy, false);
  assert.deepEqual(entries().map((e) => e.type), ['prompt', 'tool', 'say']);
  assert.equal(entries().at(-1)!.type === 'say' && (entries().at(-1) as { final: boolean }).final, true);
});

test('równoległe narzędzia: praca trwa, dopóki nie skończy się ostatnie', () => {
  const { feed, actor } = game();
  feed(use('1', 'Read', { file_path: 'a' }), use('2', 'Bash', { command: 'npm test' }), result('1', ''));
  assert.equal(actor('companion')!.status, 'working');
  feed(result('2', 'ok'));
  assert.equal(actor('companion')!.status, 'thinking');
});

test('mieszkaniec bierze zadanie, a drugi taki sam subagent przychodzi portalem', () => {
  const { feed, actor, entries } = game();
  feed(started('a', 'code-reviewer'), started('b', 'code-reviewer'), use('1', 'Grep', { pattern: 'x' }, 'a'));
  assert.deepEqual([actor('code-reviewer')!.location, actor('code-reviewer')!.status], ['library', 'working']);
  assert.equal(actor('b')!.role, 'summoned');
  assert.equal(actor('companion')!.status, 'idle', 'praca subagenta nie rusza towarzysza');

  feed(say('## Raport A', 'a'), ended('a'), ended('b'));
  assert.deepEqual([actor('code-reviewer')!.status, actor('code-reviewer')!.location, actor('b')], ['idle', 'tavern', undefined]);
  assert.deepEqual(entries().map((e) => e.type === 'report' && [e.who, e.title, e.text, e.ok]), [
    ['code-reviewer', 'Zadanie a', '## Raport A', true], ['code-reviewer', 'Zadanie b', 'streszczenie', true],
  ]);
});

test('komendy w tle i zadania porządkowe nie są postaciami', () => {
  const { feed, world } = game();
  feed(started('sh', 'x', { task_type: 'local_bash' }), started('dream', 'x', { ambient: true }));
  assert.equal(world.snapshot().actors.length, 3);
});

test('prośba subagenta woła gracza i znika po odpowiedzi', () => {
  const { world, feed, actor } = game();
  feed(started('a', 'tester'));
  const ask = (id: string) => world.petition({ id, tool: 'Bash', reason: null, always: null, careful: false, preview: { kind: 'command', command: 'rm x', note: null } }, 'a');
  ask('p1');
  ask('p2');
  assert.deepEqual([actor('tester')!.attention, actor('tester')!.status], [true, 'waiting']);
  assert.equal(world.snapshot().petitions[0]!.who, 'tester');
  world.settlePetition('p1');
  assert.equal(actor('tester')!.attention, true, 'druga prośba nadal czeka');
  world.settlePetition('p2');
  assert.deepEqual([actor('tester')!.attention, actor('tester')!.status], [false, 'thinking']);
});

test('słowa na żywo idą jako przyrosty, a gotowa wypowiedź nie dubluje wpisu', () => {
  const { sent, feed, entries } = game();
  const event = (e: object) => ({ type: 'stream_event', parent_tool_use_id: null, event: e });
  feed(event({ type: 'message_start' }), event({ type: 'content_block_start', content_block: { type: 'text' } }),
    event({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Cz' } }), event({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'eść' } }), say('Cześć'));
  assert.deepEqual(sent.filter((m) => m.type === 'delta').map((m) => m.text), ['Cz', 'eść']);
  assert.deepEqual(entries().map((e) => e.type === 'say' && e.text), ['Cześć']);
});

test('wynik turn: komenda lokalna, przerwanie i błąd', () => {
  const { world, feed, entries } = game();
  const last = () => entries().at(-1) as { type: string; text: string; urgent?: boolean };
  feed(success('Kontekst: 12%'));
  assert.deepEqual([last().type, last().text], ['say', 'Kontekst: 12%']);
  feed(use('1', 'Bash', { command: 'sleep 9' }));
  world.markInterrupted();
  feed({ type: 'result', subtype: 'error_during_execution', errors: ['aborted'] });
  assert.deepEqual([last().text, last().urgent], ['Praca przerwana.', false]);
  assert.equal(entries().some((e) => e.type === 'tool' && e.state === 'running'), false);
  feed({ type: 'result', subtype: 'error_during_execution', errors: ['Brak limitu'] });
  assert.deepEqual([last().text, last().urgent], ['Brak limitu', true]);
});

test('dymek dostaje pierwsze zdanie bez znaczników', () => {
  assert.equal(headline('## Werdykt: **do poprawy**\n\nReszta'), 'Werdykt: do poprawy');
  assert.equal(headline('---\n- Zmieniłem `a.ts` i b. Potem test.'), 'Zmieniłem a.ts i b.');
  assert.equal(headline(''), '');
});
