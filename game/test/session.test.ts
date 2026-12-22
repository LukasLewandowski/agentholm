import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import type { CanUseTool, Options, PermissionUpdate, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { type AgentStream, Session, agentNames, cleanEnv } from '../server/session.ts';
import { World } from '../server/world.ts';

const tick = () => new Promise((done) => setImmediate(done));

async function setup(t: TestContext) {
  const cwd = await mkdtemp(join(tmpdir(), 'agentholm-gra-'));
  t.after(() => rm(cwd, { recursive: true }));
  const world = new World({ project: 'x', path: cwd }, () => {});
  const runs: { options: Options; prompts: string[]; say: (m: object) => void; crash: (e: Error) => void }[] = [];
  const session = new Session({
    world, cwd,
    run: ({ prompt, options }) => {
      const prompts: string[] = [];
      let wake: (() => void) | null = null;
      const queue: (SDKMessage | Error)[] = [];
      const put = (item: SDKMessage | Error) => { queue.push(item); wake?.(); };
      runs.push({ options, prompts, say: (m) => put(m as SDKMessage), crash: put });
      void (async () => { for await (const m of prompt as AsyncIterable<SDKUserMessage>) prompts.push(String(m.message.content)); })();
      const stream: AgentStream = {
        async *[Symbol.asyncIterator]() {
          for (;;) {
            const next = queue.shift();
            if (next instanceof Error) throw next;
            if (next) yield next;
            else await new Promise<void>((done) => { wake = done; });
          }
        },
        initializationResult: async () => ({ agents: ['Explore', 'moj', 'obcy'].map((name) => ({ name, description: name })) }),
        interrupt: async () => {}, stopTask: async () => {}, close: () => {},
      };
      return stream;
    },
  });
  return { cwd, world, session, runs };
}
const context = (extra: object = {}) => ({ signal: new AbortController().signal, toolUseID: 't', requestId: 'r1', ...extra }) as Parameters<CanUseTool>[2];

test('mieszkańcami zostają subagenci z repo, a zlecenie wymienia adresata', async (t) => {
  const { cwd, world, session, runs } = await setup(t);
  await mkdir(join(cwd, '.claude/agents'), { recursive: true });
  await writeFile(join(cwd, '.claude/agents/plik.md'), '---\nname: "moj"\ndescription: name: nie ten\n---\nname: ani ten');
  assert.deepEqual(await agentNames(join(cwd, '.claude/agents')), ['moj']);
  await session.start();
  assert.ok(world.snapshot().actors.some((a) => a.id === 'moj'));
  assert.ok(!world.snapshot().actors.some((a) => a.id === 'obcy'));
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
  session.answer('r1', { decision: 'allow' });
  assert.deepEqual(await write, { behavior: 'allow', updatedInput: { file_path: 'a.txt', content: 'nowe' } });

  const always = ask('Bash', { command: 'npm test' }, context({ suggestions }));
  assert.equal((await waitFor()).always, 'Bash(npm test) na stałe w tym repo (tylko u Ciebie)');
  session.answer('r1', { decision: 'always' });
  assert.deepEqual((await always as { updatedPermissions: unknown }).updatedPermissions, suggestions);

  const hidden = ask('Bash', { command: 'x' }, context({ suggestions, suppressAlwaysAllowRule: true, defaultToNo: true }));
  assert.deepEqual([(await waitFor()).always, (await waitFor()).careful], [null, true]);
  session.answer('r1', { decision: 'deny', message: 'nie teraz' });
  assert.deepEqual(await hidden, { behavior: 'deny', message: 'nie teraz' });

  const questions = [{ question: 'Który?', header: 'Wybór', multiSelect: false, options: [{ label: 'A', description: '' }] }];
  const question = ask('AskUserQuestion', { questions }, context());
  assert.equal((await waitFor()).preview.kind, 'questions');
  session.answer('r1', { decision: 'answer', answers: { 'Który?': 'A' } });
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
  while (world.realm.alive) await tick();
  assert.equal(world.realm.busy, false);
  assert.match((world.snapshot().entries.at(-1) as { text: string }).text, /padło/);

  await session.prompt('dwa', null);
  await tick();
  assert.equal(runs[1]!.options.resume, 'abc');
  assert.deepEqual(runs[1]!.prompts, ['dwa']);
});

test('gra nie dziedziczy tożsamości sesji, z której ją uruchomiono', () => {
  assert.deepEqual(cleanEnv({ PATH: 'p', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', CLAUDE_CONFIG_DIR: 'c', CLAUDE_CODE_USE_BEDROCK: '1' }), { PATH: 'p', CLAUDE_CONFIG_DIR: 'c', CLAUDE_CODE_USE_BEDROCK: '1' });
});
