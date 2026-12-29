import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { demoLands } from '../server/demo.ts';
import { Guild } from '../server/guild.ts';
import type { AgentStream } from '../server/session.ts';
import { Store } from '../server/store.ts';
import type { ServerMessage } from '../shared/protocol.ts';
import { until } from './helpers.ts';

const HOUR = 3_600_000;

/** Claude Code, które robi tylko to, co każe test. Przerwane kończy turę błędem, tak jak prawdziwe. */
interface Puppet { path: string; prompts: string[]; interrupts: number; asked: number; closed: boolean; say: (message: object) => void }

async function setup(t: TestContext) {
  const folder = await mkdtemp(join(tmpdir(), 'agentholm-limit-'));
  t.after(() => rm(folder, { recursive: true }));
  const file = join(folder, 'gra.json');
  const puppets: Puppet[] = [];
  const sent: ServerMessage[] = [];
  let answer: unknown = null;
  let deaf = false;
  const open = () => {
    const guild = new Guild({
      lands: demoLands, store: new Store(file), engines: { chosen: 'installed', installed: { version: '1.0.0', path: '/bin/claude' }, bundled: null },
      emit: (m) => sent.push(structuredClone(m)), demo: true,
      run: ({ prompt, options }) => {
        const queue: SDKMessage[] = [];
        let wake: (() => void) | null = null;
        const puppet: Puppet = { path: options.cwd!, prompts: [], interrupts: 0, asked: 0, closed: false, say: (m) => { queue.push(m as SDKMessage); wake?.(); } };
        puppets.push(puppet);
        void (async () => { for await (const m of prompt as AsyncIterable<SDKUserMessage>) puppet.prompts.push(String(m.message.content)); })();
        const stream: AgentStream = {
          async *[Symbol.asyncIterator]() {
            while (!puppet.closed) {
              if (queue.length) yield queue.shift()!;
              else await new Promise<void>((done) => { wake = done; });
            }
          },
          initializationResult: async () => ({ agents: [] }),
          interrupt: async () => {
            puppet.interrupts++;
            if (deaf) throw new Error('nie słyszę');
            puppet.say({ type: 'result', subtype: 'error_during_execution', errors: [] });
          },
          stopTask: async () => {}, setModel: async () => {}, setPermissionMode: async () => {},
          getContextUsage: async () => ({ totalTokens: 1, maxTokens: 2 }),
          usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: async () => { puppet.asked++; return answer; },
          close: () => { puppet.closed = true; wake?.(); },
        };
        return stream;
      },
    });
    t.after(() => guild.close());
    return guild;
  };
  const now = (guild: Guild) => guild.snapshot() as Extract<ServerMessage, { type: 'snapshot' }>;
  const embark = async (guild: Guild, task = '') => (await guild.act({ act: 'embark', path: '/demo/sklep', title: '', task, branch: null, from: null, resume: null, model: null, effort: null, mode: 'default' })) as string;
  const prompt = (guild: Guild, quest: string, text = 'Dalej') => guild.act({ act: 'prompt', quest, text, to: null, images: [] });
  const stopAt = (guild: Guild, share: 50 | 80 | 90 | null) => guild.act({ act: 'share', window: 'fiveHour', share });
  const notices = async (guild: Guild, quest: string) => ((await guild.act({ act: 'read', quest })) as { type: string; text?: string }[]).filter((e) => e.type === 'notice').map((e) => e.text!);
  return { file, puppets, sent, open, now, embark, prompt, stopAt, notices, replies: (next: unknown) => { answer = next; }, deafen: () => { deaf = true; } };
}
/** Zdarzenie z początku tury. */
const used = (share: number, resetsAt = Date.now() + 2 * HOUR) => ({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', unifiedWindows: { five_hour: { utilization: share, resetsAt: resetsAt / 1000 } } } });
const init = { type: 'system', subtype: 'init', model: 'm', session_id: 's' };
const done = { type: 'result', subtype: 'success', result: 'Gotowe', is_error: false };

test('na progu stają wszyscy, którzy pracują, i to tylko raz', { timeout: 10_000 }, async (t) => {
  const { puppets, sent, open, now, embark, stopAt, notices } = await setup(t);
  const guild = open();
  await stopAt(guild, 80);
  const [a, b, idle] = [await embark(guild, 'Pierwsze'), await embark(guild, 'Drugie'), await embark(guild)];
  puppets[0]!.say(used(0.79));
  await until(() => now(guild).allowance.use.fiveHour?.used === 79);
  assert.equal(now(guild).allowance.stop, null);
  puppets[0]!.say(used(0.8));
  puppets[1]!.say(used(0.81));
  await until(() => now(guild).quests.filter((q) => q.stopped === 'limit' && q.state === 'ready').length === 2);
  puppets[1]!.say(used(0.82));
  await until(() => now(guild).allowance.stop?.used === 82);
  assert.deepEqual(puppets.map((p) => p.interrupts), [1, 1, 0]);
  assert.equal(now(guild).quests.find((q) => q.id === idle)!.stopped, null);
  for (const quest of [a, b]) {
    const [why, ...more] = await notices(guild, quest);
    assert.match(why!, /próg to 80%.*Limit odnowi się/);
    assert.deepEqual(more, []);
  }
  assert.deepEqual(await notices(guild, idle), []);
  assert.ok(sent.some((m) => m.type === 'allowance' && m.allowance.stop), 'przeglądarka dowiaduje się od razu');
});

test('subagent w tle też staje, choć jego bohater skończył już turę', { timeout: 10_000 }, async (t) => {
  const { puppets, open, now, embark, stopAt } = await setup(t);
  const guild = open();
  await embark(guild, 'Zleć przegląd');
  puppets[0]!.say({ type: 'system', subtype: 'task_started', task_id: 'z1', subagent_type: 'Explore', task_type: 'local_agent', description: 'Szuka' });
  puppets[0]!.say(done);
  puppets[0]!.say(used(0.85));
  await until(() => now(guild).allowance.use.fiveHour);
  assert.equal(now(guild).quests[0]!.state, 'ready');
  await stopAt(guild, 80);
  assert.equal(puppets[0]!.interrupts, 1);
});

test('w czasie postoju prompt i zadanie wracają z powodem, a „Pracuj mimo to” je przepuszcza', { timeout: 10_000 }, async (t) => {
  const { puppets, open, now, embark, prompt, stopAt } = await setup(t);
  const guild = open();
  const quest = await embark(guild, 'Zadanie');
  puppets[0]!.say(used(0.85));
  await until(() => now(guild).allowance.use.fiveHour);
  await stopAt(guild, 80);
  await until(() => now(guild).quests[0]!.state === 'ready');
  await assert.rejects(prompt(guild, quest), /zużyty w 85%, a Twój próg to 80%.*potem L/);
  await assert.rejects(embark(guild, 'Nowe zadanie'), /zużyty w 85%/);
  assert.equal(now(guild).quests.length, 1);
  await guild.act({ act: 'onward' });
  assert.equal(now(guild).allowance.stop, null);
  assert.equal(puppets[0]!.prompts.length, 1, 'nikt nie rusza sam');
  await prompt(guild, quest);
  puppets[0]!.say(used(0.93));
  await until(() => now(guild).allowance.use.fiveHour?.used === 93);
  assert.deepEqual([puppets[0]!.prompts.at(-1), puppets[0]!.interrupts, now(guild).quests[0]!.stopped], ['Dalej', 1, null]);
  // Nowy próg w menu to nowa decyzja: niższy zatrzymuje od razu, a „nigdy” zwalnia.
  await stopAt(guild, 90);
  assert.equal(puppets[0]!.interrupts, 2);
  await stopAt(guild, null);
  await prompt(guild, quest);
});

test('tura, która zaczyna się sama, kończy się, zanim ruszy', { timeout: 10_000 }, async (t) => {
  const { puppets, open, now, embark, stopAt, notices } = await setup(t);
  const guild = open();
  const quest = await embark(guild, 'Uruchom testy w tle');
  puppets[0]!.say(used(0.85));
  puppets[0]!.say(done);
  await until(() => now(guild).quests[0]!.state === 'ready' && now(guild).allowance.use.fiveHour);
  await stopAt(guild, 80);
  puppets[0]!.say({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'b1', task_type: 'local_bash', description: 'npm test' }] });
  await until(() => now(guild).quests[0]!.errands === 1);
  assert.equal(puppets[0]!.interrupts, 0, 'komendy w tle nie zużywają planu, więc próg ich nie rusza');
  for (const time of [1, 2]) {
    puppets[0]!.say(init);
    await until(() => puppets[0]!.interrupts === time);
    await until(() => now(guild).quests[0]!.state === 'ready');
  }
  assert.deepEqual([now(guild).quests[0]!.stopped, now(guild).quests[0]!.errands], ['limit', 1]);
  assert.equal((await notices(guild, quest)).length, 1, 'jeden postój, jedno wyjaśnienie');
});

test('po odnowieniu okna postój znika sam, a wyprawy czekają na prompt', { timeout: 10_000 }, async (t) => {
  const { puppets, open, now, embark, prompt, stopAt } = await setup(t);
  const guild = open();
  await stopAt(guild, 80);
  const quest = await embark(guild, 'Zadanie');
  puppets[0]!.say(used(0.9, Date.now() + 150));
  await until(() => now(guild).allowance.stop);
  await until(() => !now(guild).allowance.stop);
  assert.deepEqual([puppets[0]!.prompts, now(guild).quests[0]!.stopped], [['Zadanie'], 'limit']);
  await prompt(guild, quest);
  assert.equal(now(guild).quests[0]!.stopped, null);
});

test('o zużycie pyta jedna sesja, raz na minutę i tylko gdy ktoś pracuje', { timeout: 10_000 }, async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  const { puppets, open, now, embark, stopAt, replies } = await setup(t);
  const asked = () => puppets.reduce((sum, p) => sum + p.asked, 0);
  const guild = open();
  await embark(guild);
  t.mock.timers.tick(60_000);
  assert.equal(asked(), 0, 'nikt nie pracuje');
  await embark(guild, 'Pierwsze');
  await embark(guild, 'Drugie');
  for (const puppet of puppets.slice(1)) puppet.say(init);
  await until(() => asked() === 1);
  replies({ rate_limits_available: true, rate_limits: { five_hour: { utilization_precise: 80.2, resets_at: new Date(Date.now() + HOUR).toISOString() } } });
  await stopAt(guild, 80);
  t.mock.timers.tick(60_000);
  await until(() => now(guild).allowance.stop);
  assert.deepEqual([asked(), puppets.map((p) => p.interrupts)], [2, [0, 1, 1]]);
  await until(() => now(guild).quests.every((q) => q.state !== 'busy'));
  t.mock.timers.tick(120_000);
  assert.equal(asked(), 2);
});

test('konto bez limitów planu widać w menu, a próg nikogo nie zatrzymuje', { timeout: 10_000 }, async (t) => {
  const { puppets, open, now, embark, replies } = await setup(t);
  replies({ rate_limits_available: false, rate_limits: null });
  const guild = open();
  await embark(guild, 'Zadanie');
  puppets[0]!.say(init);
  await until(() => !now(guild).allowance.metered);
  assert.equal(now(guild).quests[0]!.state, 'busy');
});

test('kto nie reaguje na przerwanie, traci proces, ale nie rozmowę', { timeout: 10_000 }, async (t) => {
  const { puppets, open, now, embark, stopAt, deafen } = await setup(t);
  deafen();
  const guild = open();
  await stopAt(guild, 80);
  await embark(guild, 'Zadanie');
  puppets[0]!.say({ ...init, session_id: 'rozmowa' });
  puppets[0]!.say(used(0.9));
  await until(() => puppets[0]!.closed);
  const [quest] = now(guild).quests;
  assert.deepEqual([quest!.state, quest!.stopped, quest!.sessionId, quest!.unread], ['asleep', 'limit', 'rozmowa', []]);
});

test('próg i postój przeżywają restart, a zapis bez nich nadal się wczytuje', { timeout: 10_000 }, async (t) => {
  const { file, puppets, open, now, embark, prompt, stopAt } = await setup(t);
  const before = open();
  await stopAt(before, 80);
  const quest = await embark(before, 'Zadanie');
  puppets[0]!.say(used(0.85));
  await until(() => now(before).quests[0]!.stopped);
  before.close();

  const after = open();
  assert.deepEqual([now(after).allowance.choice, now(after).allowance.stop?.share, now(after).quests[0]!.stopped], [{ fiveHour: 80, week: null }, 80, 'limit']);
  await assert.rejects(prompt(after, quest), /próg to 80%/);
  assert.equal(puppets.length, 1, 'odmowa nie budzi procesu');
  after.close();

  const saved = JSON.parse(await readFile(file, 'utf8')) as { allowance?: unknown; quests: { quest: { stopped?: unknown } }[] };
  delete saved.allowance;
  delete saved.quests[0]!.quest.stopped;
  await writeFile(file, JSON.stringify(saved));
  const old = open();
  assert.deepEqual([now(old).allowance.choice, now(old).allowance.stop, now(old).quests[0]!.stopped], [{ fiveHour: null, week: null }, null, null]);
  await prompt(old, quest);
  await sleep(5);
  assert.deepEqual(puppets.at(-1)!.prompts, ['Dalej']);
});
