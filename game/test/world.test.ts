import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Feat } from '../server/deeds.ts';
import { World, headline } from '../server/world.ts';
import type { ServerMessage } from '../shared/protocol.ts';
import { questOf } from './helpers.ts';

function game() {
  const sent: ServerMessage[] = [];
  const feats: Feat[] = [];
  const world = new World(questOf(), '/sklep', { emit: (m) => sent.push(structuredClone(m)), onFeat: (feat) => feats.push(feat) });
  const feed = (...messages: object[]) => messages.forEach((m) => world.handle(m as SDKMessage));
  const actor = (id: string) => world.snapshot().actors.find((a) => a.id === id);
  return { world, sent, feats, feed, actor, entries: () => world.snapshot().entries };
}
const say = (text: string, agent?: string) => ({ type: 'assistant', agent_id: agent, parent_tool_use_id: agent ? 'x' : null, message: { content: [{ type: 'text', text }] } });
const use = (id: string, name: string, input: object, agent?: string) => ({ type: 'assistant', agent_id: agent, parent_tool_use_id: agent ? 'x' : null, message: { content: [{ type: 'tool_use', id, name, input }] } });
const result = (id: string, content: string, agent?: string, is_error = false) => ({ type: 'user', agent_id: agent, parent_tool_use_id: agent ? 'x' : null, message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } });
const started = (id: string, kind: string, extra = {}) => ({ type: 'system', subtype: 'task_started', task_id: id, tool_use_id: `t-${id}`, subagent_type: kind, task_type: 'local_agent', description: `Zadanie ${id}`, ...extra });
const ended = (id: string, status = 'completed') => ({ type: 'system', subtype: 'task_notification', task_id: id, status, summary: 'streszczenie' });
const event = (e: object) => ({ type: 'stream_event', parent_tool_use_id: null, event: e });
const success = (text = '') => ({ type: 'result', subtype: 'success', is_error: false, result: text });

test('bohater idzie do budynku swojego narzędzia, a po turze wraca do ogniska z odpowiedzią', () => {
  const { world, feed, actor, entries } = game();
  world.prompt('Popraw koszyk', null);
  assert.equal(actor('w1')!.status, 'thinking');
  assert.equal(world.quest.state, 'busy');

  feed(use('1', 'Edit', { file_path: '/sklep/koszyk.ts', old_string: 'a', new_string: 'b' }));
  assert.deepEqual([actor('w1')!.location, actor('w1')!.status, actor('w1')!.bubble], ['forge', 'working', 'Edit: koszyk.ts']);
  feed(result('1', 'ok'));
  assert.equal(actor('w1')!.status, 'thinking');

  feed(say('Gotowe. Reszta bez zmian.'), success('Gotowe. Reszta bez zmian.'));
  assert.deepEqual([actor('w1')!.location, actor('w1')!.status, actor('w1')!.bubble], ['tavern', 'idle', 'Gotowe.']);
  assert.equal(world.quest.state, 'ready');
  assert.deepEqual(world.quest.unread, [entries().at(-1)!.id]);
  world.seen(world.quest.unread);
  assert.deepEqual(world.quest.unread, []);
  assert.deepEqual(entries().map((e) => e.type), ['prompt', 'tool', 'say']);
  assert.equal(entries().at(-1)!.type === 'say' && (entries().at(-1) as { final: boolean }).final, true);
});

test('równoległe narzędzia: praca trwa, dopóki nie skończy się ostatnie', () => {
  const { feed, actor } = game();
  feed(use('1', 'Read', { file_path: 'a' }), use('2', 'Bash', { command: 'npm test' }), result('1', ''));
  assert.equal(actor('w1')!.status, 'working');
  feed(result('2', 'ok'));
  assert.equal(actor('w1')!.status, 'thinking');
});

test('subagent przychodzi portalem w barwach wyprawy, a po raporcie znika', () => {
  const { feed, actor, entries, world } = game();
  feed(started('a', 'code-reviewer'), started('b', 'Explore'), use('1', 'Grep', { pattern: 'x' }, 'a'));
  assert.deepEqual([actor('w1/a')!.location, actor('w1/a')!.status, actor('w1/a')!.color, actor('w1/b')!.species], ['library', 'working', 2, 'eye']);
  assert.equal(actor('w1')!.status, 'idle', 'praca subagenta nie rusza bohatera');

  feed(say('## Raport A', 'a'), ended('a'), ended('b'));
  assert.deepEqual(world.snapshot().actors.map((a) => a.id), ['w1']);
  assert.deepEqual(entries().map((e) => e.type === 'report' && [e.who, e.title, e.text, e.ok]), [
    ['code-reviewer', 'Zadanie a', '## Raport A', true], ['Explore', 'Zadanie b', 'streszczenie', true],
  ]);
  assert.equal(world.quest.unread.length, 2);
});

test('komendy w tle i zadania porządkowe nie są postaciami', () => {
  const { feed, world } = game();
  feed(started('sh', 'x', { task_type: 'local_bash' }), started('dream', 'x', { ambient: true }));
  assert.equal(world.snapshot().actors.length, 1);
});

test('prośba subagenta woła gracza i znika po odpowiedzi', () => {
  const { world, feed, actor } = game();
  feed(started('a', 'tester'));
  const ask = (id: string) => world.petition({ id, tool: 'Bash', reason: null, always: null, careful: false, preview: { kind: 'command', command: 'rm x', note: null } }, 'a');
  ask('p1');
  ask('p2');
  assert.deepEqual([actor('w1/a')!.attention, actor('w1/a')!.status], [true, 'waiting']);
  assert.equal(world.snapshot().petitions[0]!.who, 'tester');
  world.settlePetition('p1');
  assert.equal(actor('w1/a')!.attention, true, 'druga prośba nadal czeka');
  world.settlePetition('p2');
  assert.deepEqual([actor('w1/a')!.attention, actor('w1/a')!.status], [false, 'thinking']);
});

test('słowa na żywo idą jako przyrosty, a gotowa wypowiedź nie dubluje wpisu', () => {
  const { sent, feed, entries } = game();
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
  world.stop('player');
  feed({ type: 'result', subtype: 'error_during_execution', errors: ['aborted'] });
  assert.deepEqual([last().text, last().urgent], ['Praca przerwana.', false]);
  assert.equal(entries().some((e) => e.type === 'tool' && e.state === 'running'), false);
  feed({ type: 'result', subtype: 'error_during_execution', errors: ['Brak limitu'] });
  assert.deepEqual([last().text, last().urgent], ['Brak limitu', true]);
});

test('potwierdzenie komendy lokalnej to nie zwój', () => {
  const { world, feed, actor, entries } = game();
  const local = (text: string, extra = {}) => ({ type: 'assistant', parent_tool_use_id: null, message: { model: '<synthetic>', content: [{ type: 'text', text }] }, ...extra });
  world.prompt('/effort high', null);
  feed(local('Set effort level to high'), success('Set effort level to high'));
  // Starsza wersja odpowiada samym wynikiem.
  world.prompt('/cost', null);
  feed(success('Koszt: 0'));
  assert.deepEqual(entries().map((e) => [e.type, 'final' in e && e.final]), [['prompt', false], ['say', false], ['prompt', false], ['say', false]], 'odpowiedź zostaje w rozmowie, raz');
  assert.deepEqual([world.quest.state, world.quest.unread, actor('w1')!.bubble], ['ready', [], 'Koszt: 0']);
  feed(say('Zrobione'), success('Zrobione'));
  assert.equal(world.quest.unread.length, 1, 'słowa agenta nadal są zwojem');
  feed(local('API Error', { error: 'server_error' }), { type: 'result', subtype: 'success', is_error: true, result: 'API Error' });
  assert.equal(world.quest.unread.length, 2, 'błąd serwera nie jest potwierdzeniem');
  const { world: later } = game();
  later.recall([say('Zrobione'), local('Set effort level to high')].map((m) => ({ ...m, type: 'assistant' as const })));
  assert.deepEqual(later.snapshot().entries.map((e) => 'final' in e && e.final), [true, false]);
});

test('komendy w tle: liczy się ostatnia lista, bez subagentów i zadań porządkowych', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { world, feed } = game();
  const running = (...tasks: object[]) => feed({ type: 'system', subtype: 'background_tasks_changed', tasks });
  const command = (id: string, extra = {}) => ({ task_id: id, task_type: 'local_bash', description: 'npm test', ...extra });
  running(command('b1'), command('b2'), command('b3', { ambient: true }), { task_id: 'a1', task_type: 'local_agent', description: 'x' });
  assert.equal(world.quest.errands, 2);
  running(command('b2'));
  assert.equal(world.quest.errands, 2, 'koniec komendy zaraz zacznie turę, więc nikt jeszcze nie woła, że skończył');
  feed(event({ type: 'message_start' }));
  t.mock.timers.tick(2000);
  assert.equal(world.quest.errands, 1);
  world.stop('limit');
  world.rest();
  assert.deepEqual([world.quest.stopped, world.quest.errands], ['limit', 1], 'postój nie zatrzymuje komend');
  world.halt();
  assert.equal(world.quest.errands, 0, 'nowy proces zaczyna bez nich');
});

test('przerwana praca nie woła do zwoju, a następna tura znosi znak postoju', () => {
  const { world, feed, entries } = game();
  const aborted = { type: 'result', subtype: 'error_during_execution', errors: [] };
  const { quest } = world;
  world.prompt('Zrób to', null);
  feed(say('Zaczynam od'), started('a1', 'Explore'));
  world.stop('player');
  // Resztki tej samej tury nie mogą udawać nowej.
  feed(event({ type: 'message_start' }), { type: 'system', subtype: 'task_notification', task_id: 'a1', status: 'stopped', summary: '' }, aborted);
  assert.deepEqual([quest.state, quest.stopped, quest.unread], ['ready', 'player', []]);
  assert.equal(entries().some((e) => e.type === 'say' && e.final), false);
  // Turę zaczętą przez koniec komendy w tle też widać jako nową pracę.
  feed(event({ type: 'message_start' }));
  assert.deepEqual([quest.state, quest.stopped], ['busy', null]);
  world.stop('player');
  feed(say('Zdążyłem'), success('Zdążyłem'));
  assert.deepEqual([quest.stopped, quest.unread.length], [null, 1], 'gotowa odpowiedź to zwykły zwój');
});

test('dymek dostaje pierwsze zdanie bez znaczników', () => {
  assert.equal(headline('## Werdykt: **do poprawy**\n\nReszta'), 'Werdykt: do poprawy');
  assert.equal(headline('---\n- Zmieniłem `a.ts` i b. Potem test.'), 'Zmieniłem a.ts i b.');
  assert.equal(headline(''), '');
});

test('cele agenta: TodoWrite w całości, a nowsze narzędzia pojedynczo', () => {
  const { world, feed, feats } = game();
  const todo = (...status: string[]) => use('t', 'TodoWrite', { todos: status.map((s, i) => ({ content: `Cel ${i}`, status: s })) });
  feed(todo('in_progress', 'pending'), todo('completed', 'in_progress'), todo('completed', 'in_progress'));
  assert.deepEqual(world.quest.objectives, [{ text: 'Cel 0', status: 'completed' }, { text: 'Cel 1', status: 'in_progress' }]);
  assert.deepEqual(feats, [{ kind: 'objective', text: 'Cel 0' }], 'cel liczy się raz');

  feed(todo('completed', 'completed'));
  feed(use('c', 'TaskCreate', { subject: 'Nowy' }), { ...result('c', 'ok'), tool_use_result: { task: { id: '7', subject: 'Nowy' } } });
  assert.deepEqual(world.quest.objectives, [{ text: 'Nowy', status: 'pending' }], 'po wykonaniu wszystkich zaczyna się nowa lista');
  feed(use('u', 'TaskUpdate', { taskId: '7', status: 'completed' }), result('u', 'ok'));
  assert.deepEqual(world.quest.objectives, [{ text: 'Nowy', status: 'completed' }]);
  assert.deepEqual(feats.map((f) => f.text), ['Cel 0', 'Cel 1', 'Nowy']);
});

test('czyny z wyników narzędzi, także subagenta, a stan testów widać w wyprawie', () => {
  const { world, feed, feats } = game();
  feed(use('1', 'Bash', { command: 'npm test' }), result('1', 'ℹ fail 1', undefined, true));
  assert.equal(world.quest.tests, 'red');
  feed(started('a', 'tester'), use('2', 'Bash', { command: 'npm test' }, 'a'), result('2', 'ℹ pass 4\nℹ fail 0', 'a'));
  assert.deepEqual([world.quest.tests, feats.map((f) => f.kind)], ['green', ['mended']]);
});

test('wczytana historia nie rusza postaci, nie daje punktów i nie udaje nowych zwojów', () => {
  const { world, feats, entries, actor } = game();
  const past = (type: 'user' | 'assistant', content: unknown) => ({ type, message: { content }, parent_tool_use_id: null });
  world.recall([
    past('user', '<command-name>/clear</command-name>'), past('user', 'Napraw testy'),
    past('assistant', [{ type: 'text', text: 'Patrzę.' }, { type: 'tool_use', id: '1', name: 'Bash', input: { command: 'npm test' } }]),
    past('user', [{ type: 'tool_result', tool_use_id: '1', content: 'ℹ fail 1', is_error: true }]),
    past('assistant', [{ type: 'text', text: 'Gotowe.' }]), past('user', 'Dzięki'),
  ]);
  assert.deepEqual(entries().map((e) => [e.type, 'text' in e ? e.text : 'state' in e && e.state]), [['prompt', 'Napraw testy'], ['say', 'Patrzę.'], ['tool', 'failed'], ['say', 'Gotowe.'], ['prompt', 'Dzięki']]);
  assert.deepEqual(entries().map((e) => e.type === 'say' && e.final), [false, false, false, true, false]);
  assert.deepEqual([feats, world.quest.unread, world.quest.tests, actor('w1')!.status], [[], [], null, 'idle']);
});

test('po komendzie git i na koniec tury gra zagląda do repo, a po cichym commicie szuka go od startu komendy', () => {
  const looks: (number | null)[] = [];
  const feats: Feat[] = [];
  let now = 1000;
  const world = new World(questOf(), '/sklep', { emit: () => {}, onGit: (since) => looks.push(since), onFeat: (feat) => feats.push(feat), now: () => now });
  const feed = (...messages: object[]) => messages.forEach((m) => world.handle(m as SDKMessage));
  feed(use('1', 'Bash', { command: 'npm test' }), result('1', 'ok'), use('2', 'Read', { file_path: 'git.md' }), result('2', 'ok'));
  assert.deepEqual(looks, []);
  feed(use('3', 'Bash', { command: 'git switch -c nowa' }), result('3', ''), success());
  assert.deepEqual(looks.splice(0), [null, null]);

  feed(use('4', 'Bash', { command: 'git commit -q -m x' }));
  now = 9000;
  feed(result('4', ''));
  assert.deepEqual(looks.splice(0), [1000]);
  world.committed('abc1234', 'Po cichu');
  assert.deepEqual(feats, [{ kind: 'commit', text: 'Po cichu' }]);
  feed(use('5', 'Bash', { command: 'git commit -m x' }), result('5', '[main 7777777] Głośno'));
  feed(use('6', 'Bash', { command: 'git commit -q -m x' }), result('6', 'hook odmówił', undefined, true));
  assert.deepEqual(looks, [null, null], 'widocznego i nieudanego nie trzeba szukać');
});

test('długa rozmowa gubi stare wpisy, ale nie zwoje, których nikt jeszcze nie czytał', () => {
  const { world, feed, entries } = game();
  const work = (from: number, to: number) => { for (let i = from; i < to; i++) feed(use(`n${i}`, 'Read', { file_path: `${i}.ts` }), result(`n${i}`, '')); };
  world.prompt('Przejrzyj całe repo', null);
  feed(started('a', 'Explore'), say('Raport sprzed wielu godzin', 'a'), ended('a'), say('Biorę się do pracy.'));
  work(0, 600);
  feed(success());
  const { unread } = world.quest;
  const left = () => entries().map((e) => e.id);
  assert.equal(left().length, 500);
  assert.deepEqual([unread.length, unread.filter((id) => !left().includes(id))], [2, []], 'raport i wypowiedź czekają na przeczytanie');

  world.seen(unread);
  work(600, 602);
  assert.deepEqual(unread.filter((id) => left().includes(id)), [], 'przeczytane ustępują miejsca jak wszystkie inne');
});

test('ścieżka w podglądzie liczy się od folderu wyprawy', () => {
  const { feed, entries } = game();
  feed(use('1', 'Edit', { file_path: '/sklep/src/a.ts', old_string: 'a', new_string: 'b' }));
  assert.deepEqual((entries()[0] as { preview: unknown }).preview, { kind: 'diff', file: 'src/a.ts', before: 'a', after: 'b' });
});
