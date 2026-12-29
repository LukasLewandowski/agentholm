import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import type { CanUseTool, Options, PermissionUpdate, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { type AgentStream, Session, agentNames, cleanEnv } from '../server/session.ts';
import { World } from '../server/world.ts';
import { questOf, until } from './helpers.ts';

const tick = () => new Promise((done) => setImmediate(done));

async function setup(t: TestContext, engine?: string) {
  const cwd = await mkdtemp(join(tmpdir(), 'agentholm-gra-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const world = new World(questOf({ state: 'asleep' }), cwd, { emit: () => {} });
  const tuned: unknown[] = [];
  const applied: { effort: string | null } = { effort: 'high' };
  const memory = { totalTokens: 50, maxTokens: 200 };
  const runs: { options: Options; prompts: string[]; say: (m: object) => void; crash: (e: Error) => void }[] = [];
  const session = new Session({
    world, cwd, engine: () => engine,
    run: ({ prompt, options }) => {
      const prompts: string[] = [];
      let wake: (() => void) | null = null;
      const queue: (SDKMessage | Error)[] = [];
      const put = (item: SDKMessage | Error) => { queue.push(item); wake?.(); };
      runs.push({ options, prompts, say: (m) => put(m as SDKMessage), crash: put });
      void (async () => { for await (const m of prompt as AsyncIterable<SDKUserMessage>) prompts.push(typeof m.message.content === 'string' ? m.message.content : JSON.stringify(m.message.content)); })();
      const stream: AgentStream = {
        async *[Symbol.asyncIterator]() {
          for (;;) {
            const next = queue.shift();
            if (next instanceof Error) throw next;
            if (next) yield next;
            else await new Promise<void>((done) => { wake = done; });
          }
        },
        initializationResult: async () => {
          if (options.pathToClaudeCodeExecutable === '/za/stare') throw new Error('nieznana opcja');
          if (options.resume === 'skasowana') {
            put({ type: 'result', subtype: 'error_during_execution', is_error: true, num_turns: 0, errors: ['No conversation found with session ID: skasowana'], usage: {} } as unknown as SDKMessage);
            await tick();
            throw new Error('Claude Code returned an error result: No conversation found with session ID: skasowana');
          }
          return { agents: ['Explore', 'moj', 'obcy'].map((name) => ({ name, description: name })), commands: [{ name: 'compact', description: 'Skróć', argumentHint: '' }], models: [{ value: 'default', resolvedModel: 'claude-x', displayName: 'Default (recommended)', description: '' }, { value: 'stary', displayName: 'Stary', description: '' }] };
        },
        interrupt: async () => {}, stopTask: async () => {}, close: () => put(new Error('zamknięte')),
        setModel: async (model) => { tuned.push(model); }, setPermissionMode: async (mode) => { tuned.push(mode); },
        getContextUsage: async () => ({ ...memory }),
        getSettings: async () => ({ applied: { ...applied } }),
      };
      return stream;
    },
  });
  return { cwd, world, session, runs, tuned, applied, memory };
}
const context = (extra: object = {}) => ({ signal: new AbortController().signal, toolUseID: 't', requestId: 'r1', ...extra }) as Parameters<CanUseTool>[2];

test('subagenci z repo stoją na początku listy, a zlecenie wymienia adresata', async (t) => {
  const { cwd, world, session, runs } = await setup(t);
  await mkdir(join(cwd, '.claude/agents'), { recursive: true });
  await writeFile(join(cwd, '.claude/agents/plik.md'), '---\nname: "moj"\ndescription: name: nie ten\n---\nname: ani ten');
  assert.deepEqual(await agentNames(join(cwd, '.claude/agents')), ['moj']);
  await session.start();
  assert.equal(world.quest.state, 'ready');
  const { agents, commands, models } = await session.lore();
  assert.deepEqual(models.map((m) => [m.value, m.id, m.name]), [['default', 'claude-x', 'Domyślny'], ['stary', 'stary', 'Stary']]);
  assert.deepEqual([agents.map((a) => [a.name, a.own]), commands.map((c) => c.name)], [[['moj', true], ['Explore', false], ['obcy', false]], ['compact']]);
  await session.prompt('Sprawdź', 'moj');
  await tick();
  assert.match(runs[0]!.prompts[0]!, /"moj"[\s\S]*Sprawdź$/);
});

test('zgoda, zgoda na zawsze, odmowa i odpowiedź wracają do SDK', async (t) => {
  const { cwd, world, session, runs } = await setup(t);
  await writeFile(join(cwd, 'a.txt'), 'stare');
  await session.start();
  const ask = runs[0]!.options.canUseTool!;
  const suggestions: PermissionUpdate[] = [{ type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: 'npm test' }] }];
  const waitFor = async () => {
    while (!world.snapshot().petitions.length) await tick();
    return world.snapshot().petitions[0]!;
  };

  const write = ask('Write', { file_path: 'a.txt', content: 'nowe' }, context());
  assert.deepEqual((await waitFor()).preview, { kind: 'diff', file: 'a.txt', before: 'stare', after: 'nowe' });
  session.answer('w1:r1', { decision: 'allow' });
  assert.deepEqual(await write, { behavior: 'allow', updatedInput: { file_path: 'a.txt', content: 'nowe' } });

  const always = ask('Bash', { command: 'npm test' }, context({ suggestions, decisionReason: 'This command requires approval' }));
  assert.deepEqual([(await waitFor()).always, (await waitFor()).reason], ['Bash(npm test) na stałe w tym repo (tylko u Ciebie)', null]);
  session.answer('w1:r1', { decision: 'always' });
  assert.deepEqual((await always as { updatedPermissions: unknown }).updatedPermissions, suggestions);

  const hidden = ask('Bash', { command: 'x' }, context({ suggestions, suppressAlwaysAllowRule: true, defaultToNo: true, decisionReason: 'Wychodzi poza folder' }));
  assert.deepEqual([(await waitFor()).always, (await waitFor()).careful, (await waitFor()).reason], [null, true, 'Wychodzi poza folder']);
  session.answer('w1:r1', { decision: 'deny', message: 'nie teraz' });
  assert.deepEqual(await hidden, { behavior: 'deny', message: 'nie teraz' });

  const questions = [{ question: 'Który?', header: 'Wybór', multiSelect: false, options: [{ label: 'A', description: '' }] }];
  const question = ask('AskUserQuestion', { questions }, context());
  assert.equal((await waitFor()).preview.kind, 'questions');
  session.answer('w1:r1', { decision: 'answer', answers: { 'Który?': 'A' } });
  assert.deepEqual(await question, { behavior: 'allow', updatedInput: { questions, answers: { 'Który?': 'A' } } });
  assert.deepEqual(world.snapshot().petitions, []);
});

test('prośba wycofana przez SDK znika z ekranu', async (t) => {
  const { world, session, runs } = await setup(t);
  await session.start();
  const control = new AbortController();
  const asked = runs[0]!.options.canUseTool!('Bash', { command: 'x' }, context({ signal: control.signal }));
  while (!world.snapshot().petitions.length) await tick();
  control.abort();
  assert.equal((await asked)?.behavior, 'deny');
  assert.deepEqual(world.snapshot().petitions, []);
});

test('po awarii następny prompt wznawia tę samą sesję', async (t) => {
  const { world, session, runs } = await setup(t);
  await session.start();
  runs[0]!.say({ type: 'system', subtype: 'init', model: 'm', session_id: 'abc' });
  await session.prompt('raz', null);
  runs[0]!.crash(new Error('padło'));
  while (world.quest.state !== 'asleep') await tick();
  assert.match((world.snapshot().entries.at(-1) as { text: string }).text, /padło/);

  await session.prompt('dwa', null);
  await tick();
  assert.equal(runs[1]!.options.resume, 'abc');
  assert.deepEqual(runs[1]!.prompts, ['dwa']);
});

test('prompt przerwany, zanim Claude Code wstało, już nie rusza', async (t) => {
  const { world, session, runs } = await setup(t);
  const sent = session.prompt('Zrób to', null);
  await session.interrupt('limit');
  await sent;
  await tick();
  assert.deepEqual(runs[0]!.prompts, []);
  assert.deepEqual([world.quest.state, world.quest.stopped], ['ready', 'limit']);
});

test('obrazki idą przed tekstem, a sam obrazek też jest promptem', async (t) => {
  const { world, session, runs } = await setup(t);
  await session.prompt('Co tu widać?', null, [{ type: 'image/png', data: 'aGVq' }]);
  await tick();
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'aGVq' } };
  assert.deepEqual(JSON.parse(runs[0]!.prompts[0]!), [image, { type: 'text', text: 'Co tu widać?' }]);
  await session.prompt('', null, [{ type: 'image/png', data: 'aGVq' }]);
  await tick();
  assert.deepEqual(JSON.parse(runs[0]!.prompts[1]!), [image]);
  assert.equal((world.snapshot().entries[0] as { images: number }).images, 1);
});

test('model i tryb: działającej sesji od razu, uśpionej przy pobudce', async (t) => {
  const { world, session, runs, tuned } = await setup(t);
  await session.tune({ mode: 'plan' });
  assert.deepEqual([runs.length, world.quest.mode], [0, 'plan'], 'sama zmiana trybu nikogo nie budzi');
  await session.start();
  assert.equal(runs[0]!.options.permissionMode, 'plan');
  await session.tune({ model: 'opus', mode: 'acceptEdits' });
  assert.deepEqual([tuned, world.quest.model, world.quest.mode], [['opus', 'acceptEdits'], 'opus', 'acceptEdits']);
});

test('uśpienie zamyka proces po cichu, a prompt budzi go z tą samą rozmową', async (t) => {
  const { world, session, runs } = await setup(t);
  await Promise.all([session.start(), session.start()]);
  assert.equal(runs.length, 1, 'równoległe pobudki to jeden proces');
  runs[0]!.say({ type: 'system', subtype: 'init', model: 'm', session_id: 'abc' });
  while (!world.quest.sessionId) await tick();
  assert.equal(session.idle, true);
  world.update({ errands: 1 });
  assert.equal(session.idle, false, 'sen zabiłby komendę, która pracuje w tle');
  world.update({ errands: 0 });
  session.close();
  await tick();
  assert.deepEqual([world.quest.state, session.idle, world.snapshot().entries], ['asleep', false, []]);
  await session.prompt('Wstawaj', null);
  await tick();
  assert.deepEqual([runs[1]!.options.resume, runs[1]!.prompts], ['abc', ['Wstawaj']]);
});

test('gdy zainstalowane Claude Code nie rusza, gra próbuje wbudowanego i mówi dlaczego', async (t) => {
  const { world, session, runs } = await setup(t, '/za/stare');
  await session.prompt('Hej', null);
  await tick();
  assert.deepEqual(runs.map((r) => r.options.pathToClaudeCodeExecutable), ['/za/stare', undefined]);
  assert.deepEqual(runs[1]!.prompts, ['Hej']);
  assert.deepEqual(world.snapshot().entries.map((e) => e.type), ['prompt', 'notice']);
  assert.match((world.snapshot().entries[1] as { text: string }).text, /nieznana opcja/);
});

test('gdy zapisu rozmowy już nie ma, prompt trafia do nowej, a gracz wie dlaczego', async (t) => {
  const { world, session, runs } = await setup(t, '/moje/claude');
  world.update({ sessionId: 'skasowana', context: { used: 90, max: 100 } });
  await session.prompt('Wróćmy do tego', null);
  await tick();
  assert.deepEqual(runs.map((r) => [r.options.resume, r.options.pathToClaudeCodeExecutable]), [['skasowana', '/moje/claude'], [undefined, '/moje/claude']]);
  assert.deepEqual(runs[1]!.prompts, ['Wróćmy do tego']);
  assert.equal(world.quest.context, null);
  const notices = world.snapshot().entries.filter((e) => e.type === 'notice');
  assert.deepEqual(notices.map((e) => e.text.startsWith('Nie ma już zapisu tej rozmowy')), [true], JSON.stringify(notices));
});

test('gdy folder wyprawy zniknął, gra mówi to wprost', async (t) => {
  const { cwd, world, session, runs } = await setup(t, '/za/stare');
  await rm(cwd, { recursive: true });
  await assert.rejects(session.start());
  assert.deepEqual([runs.length, world.quest.state], [1, 'asleep'], 'wbudowany też by nie pomógł');
  assert.match((world.snapshot().entries.at(-1) as { text: string }).text, /Nie ma już folderu/);
});

test('po turze widać, ile pamięci zajmuje rozmowa', async (t) => {
  const { world, session, runs } = await setup(t);
  await session.start();
  runs[0]!.say({ type: 'result', subtype: 'success', is_error: false, result: 'ok', total_cost_usd: 0.5 });
  while (!world.quest.context) await tick();
  assert.deepEqual([world.quest.context, world.quest.cost], [{ used: 50, max: 200 }, 0.5]);
});

test('pamięć rośnie w trakcie tury z każdą odpowiedzią głównego agenta, a po /compact od razu spada', async (t) => {
  const { world, session, runs, memory } = await setup(t);
  await session.prompt('Długa praca', null);
  const { say } = runs[0]!;
  const usage = (input_tokens: number | null, output_tokens = 0) => ({ input_tokens, cache_read_input_tokens: 100, cache_creation_input_tokens: 20, output_tokens });
  const answer = (used: object, extra: object = {}) => say({ type: 'assistant', parent_tool_use_id: null, message: { content: [], usage: used }, ...extra });
  const used = () => world.quest.context?.used;
  // Pierwsza odpowiedź: rozmiar okna poda dopiero Claude Code.
  Object.assign(memory, { totalTokens: 130, maxTokens: 400 });
  answer(usage(10));
  await until(() => used() === 130);
  assert.deepEqual([world.quest.context, world.quest.state], [{ used: 130, max: 400 }, 'busy']);
  answer(usage(50, 1));
  await until(() => used() === 171);
  say({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_delta', delta: {}, usage: usage(50, 30) } });
  await until(() => used() === 200);
  // Subagent ma własną pamięć, a komenda lokalna żadnej nie zużywa.
  answer(usage(9000), { parent_tool_use_id: 'wezwanie' });
  answer({ input_tokens: 0, output_tokens: 0 });
  say({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_delta', delta: {}, usage: usage(null, 5) } });
  await tick();
  assert.deepEqual(world.quest.context, { used: 200, max: 400 });
  memory.totalTokens = 40;
  say({ type: 'system', subtype: 'compact_boundary' });
  await until(() => used() === 40);
  assert.equal(world.quest.state, 'busy', 'bez czekania na koniec tury');
});

test('dopóki model nie odpowie, zostaje znany rozmiar okna', async (t) => {
  const { world, session, runs, memory } = await setup(t);
  world.update({ context: { used: 90, max: 400 } });
  memory.maxTokens = 1000;
  await session.prompt('/effort', null);
  runs[0]!.say({ type: 'result', subtype: 'success', is_error: false, result: 'Usage' });
  await until(() => world.quest.context!.used === 50);
  assert.equal(world.quest.context!.max, 400);
});

test('effort pochodzi od Claude Code: po starcie, po komendzie i po zmianie modelu, a we śnie znika', async (t) => {
  const { world, session, runs, applied } = await setup(t);
  await session.start();
  await until(() => world.quest.effort === 'high');
  applied.effort = 'xhigh';
  await session.prompt('/effort xhigh', null);
  runs[0]!.say({ type: 'result', subtype: 'success', is_error: false, result: 'Set effort level to xhigh' });
  await until(() => world.quest.effort === 'xhigh');
  applied.effort = null;
  await session.tune({ model: 'haiku' });
  await until(() => world.quest.effort === null);
  applied.effort = 'low';
  await session.tune({ model: 'opus' });
  await until(() => world.quest.effort === 'low');
  session.close();
  assert.equal(world.quest.effort, null, 'po pobudce poziom może być inny');
});

test('gra nie dziedziczy tożsamości sesji, z której ją uruchomiono', () => {
  assert.deepEqual(cleanEnv({ PATH: 'p', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', CLAUDE_CONFIG_DIR: 'c', CLAUDE_CODE_USE_BEDROCK: '1' }), { PATH: 'p', CLAUDE_CONFIG_DIR: 'c', CLAUDE_CODE_USE_BEDROCK: '1' });
});
