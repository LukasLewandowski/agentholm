import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { demoAgent, demoLands } from '../server/demo.ts';
import { Guild, titleOf } from '../server/guild.ts';
import type { Lands } from '../server/lands.ts';
import { Store } from '../server/store.ts';
import type { Reward, ServerMessage } from '../shared/protocol.ts';
import { until } from './helpers.ts';

async function setup(t: TestContext, lands: Partial<Lands> = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'agentholm-gildia-'));
  t.after(() => rm(folder, { recursive: true }));
  const file = join(folder, 'gra.json');
  const sent: ServerMessage[] = [];
  const resumed: (string | undefined)[] = [];
  const started: { model?: string; effort?: unknown; permissionMode?: string }[] = [];
  const open = () => {
    const run = demoAgent(0.001);
    const guild = new Guild({
      run: (params) => { resumed.push(params.options.resume); started.push(params.options); return run(params); },
      lands: { ...demoLands, ...lands }, store: new Store(file), engines: { chosen: 'installed', installed: { version: '1.0.0', path: '/bin/claude' }, bundled: '1.0.0' },
      emit: (m) => sent.push(structuredClone(m)), demo: true,
    });
    t.after(() => guild.close());
    return guild;
  };
  const now = (guild: Guild) => guild.snapshot() as Extract<ServerMessage, { type: 'snapshot' }>;
  const embark = async (guild: Guild, patch: object = {}) =>
    (await guild.act({ act: 'embark', path: '/demo/sklep', title: '', task: '', branch: null, from: null, resume: null, model: null, effort: null, mode: 'default', ...patch })) as string;
  return { open, now, embark, sent, resumed, started };
}

test('każda wyprawa ma własnego bohatera, barwę, folder i rozmowę', { timeout: 10_000 }, async (t) => {
  const { open, now, embark } = await setup(t);
  const guild = open();
  const [a, b] = [await embark(guild, { task: 'Napraw sumę w koszyku, bo wychodzi NaN' }), await embark(guild, { branch: 'feat/x', title: 'Eksperyment' })];
  const [first, second] = now(guild).quests;
  assert.equal(first!.title, 'Napraw sumę w koszyku, bo wychodzi NaN');
  assert.deepEqual([second!.title, second!.worktree, second!.path], ['Eksperyment', true, '/demo/sklep/.claude/worktrees/feat-x']);
  assert.notEqual(first!.species, second!.species);
  assert.notEqual(first!.color, second!.color);
  assert.ok(![first!.species, second!.species].includes('knight'), 'rycerzem jest gracz');
  await guild.act({ act: 'prompt', quest: b, text: 'Tylko tutaj', to: null, images: [] });
  const talk = async (quest: string) => ((await guild.act({ act: 'read', quest })) as { type: string; text?: string }[]).filter((e) => e.type === 'prompt').map((e) => e.text);
  assert.deepEqual([await talk(a), await talk(b)], [['Napraw sumę w koszyku, bo wychodzi NaN'], ['Tylko tutaj']]);
});

test('po ponownym uruchomieniu wyprawy śpią, a prompt podejmuje tę samą rozmowę', { timeout: 10_000 }, async (t) => {
  const { open, now, embark, resumed } = await setup(t, {
    history: async () => [{ type: 'user', message: { content: 'Dawne pytanie' }, parent_tool_use_id: null }] as unknown as Awaited<ReturnType<Lands['history']>>,
  });
  const before = open();
  const quest = await embark(before, { title: 'Długa sprawa' });
  await until(() => now(before).quests[0]!.sessionId);
  before.close();

  const after = open();
  assert.deepEqual(now(after).quests.map((q) => [q.id, q.title, q.state]), [[quest, 'Długa sprawa', 'asleep']]);
  assert.deepEqual(((await after.act({ act: 'read', quest })) as { text: string }[]).map((e) => e.text), ['Dawne pytanie']);
  await after.act({ act: 'prompt', quest, text: 'Kontynuuj', to: null, images: [] });
  assert.deepEqual(resumed, [undefined, 'demo-/demo/sklep']);
  assert.deepEqual(((await after.act({ act: 'read', quest })) as { text: string }[]).slice(0, 2).map((e) => e.text), ['Dawne pytanie', 'Kontynuuj']);
});

test('nagroda jest za zrobioną pracę, a nie za samo zamknięcie wyprawy', { timeout: 10_000 }, async (t) => {
  const { open, now, embark, sent } = await setup(t);
  const guild = open();
  const empty = await embark(guild);
  assert.deepEqual(await guild.act({ act: 'finish', quest: empty, success: true, removeWorktree: false }), { xp: 0, relic: null });

  const done = await embark(guild, { path: '/demo/sklep/.claude/worktrees/feat-eksport-csv', task: 'Dodaj eksport' });
  await until(() => now(guild).quests[0]?.state === 'ready' && now(guild).hero.tally.commit === 1);
  const { xp } = now(guild).hero;
  assert.equal(xp, 3 * 10 + 45 + 40, 'trzy cele, naprawione testy i commit');
  const reward = (await guild.act({ act: 'finish', quest: done, success: true, removeWorktree: true })) as Reward;
  assert.equal(reward.xp, 60);
  const { hero, quests, actors } = now(guild);
  assert.deepEqual([hero.relics, hero.xp, hero.tally.quest, quests, actors], [[reward.relic], xp + 60, 1, [], []]);
  assert.ok(sent.some((m) => m.type === 'farewell' && m.id === done));

  const dropped = await embark(guild, { task: 'Cokolwiek' });
  await guild.act({ act: 'finish', quest: dropped, success: false, removeWorktree: false });
  assert.equal(now(guild).hero.tally.quest, 1, 'porzucona nic nie daje');
});

test('podpis wyprawy idzie za gałęzią, także zmienioną poza grą', { timeout: 10_000 }, async (t) => {
  let branch = 'main';
  const { open, now, embark } = await setup(t, { locate: async (path) => ({ path, root: path, name: 'sklep', branch, worktree: false }) });
  const guild = open();
  await embark(guild, { path: '/demo/dokumentacja', title: 'Gałęzie' });
  assert.equal(now(guild).quests[0]!.branch, 'main');
  branch = 'poprawka';
  await guild.act({ act: 'prompt', quest: now(guild).quests[0]!.id, text: 'Skróć', to: null, images: [] });
  const { id } = await until(() => now(guild).petitions[0]);
  await guild.act({ act: 'verdict', id, verdict: { decision: 'answer', answers: {} } });
  await until(() => now(guild).quests[0]!.branch === 'poprawka');
  guild.close();
  branch = 'z-terminala';
  const later = open();
  await until(() => now(later).quests[0]!.branch === 'z-terminala');
});

test('model, effort i zgody z tablicy działają od pierwszego słowa, a gra pamięta wybór i modele', { timeout: 10_000 }, async (t) => {
  const { open, now, embark, started } = await setup(t);
  const before = open();
  assert.deepEqual([now(before).outfit, now(before).models], [{ model: null, effort: null, mode: 'default' }, []]);
  const outfit = { model: 'demo', effort: 'xhigh', mode: 'plan' };
  const id = await embark(before, { task: 'Zaplanuj', ...outfit });
  const wanted = ({ model, effort, permissionMode }: (typeof started)[number]) => ({ model, effort, mode: permissionMode });
  assert.deepEqual(wanted(started[0]!), outfit);
  await until(() => now(before).quests[0]!.effort === 'xhigh');
  assert.equal(now(before).quests[0]!.mode, 'plan');
  assert.deepEqual([now(before).outfit, now(before).models.map((m) => m.value)], [outfit, ['demo']]);
  before.close();

  const after = open();
  assert.deepEqual([now(after).outfit, now(after).models.map((m) => m.value)], [outfit, ['demo']]);
  const prompt = (text: string) => after.act({ act: 'prompt', quest: id, text, to: null, images: [] });
  await prompt('/effort low');
  assert.deepEqual(wanted(started[1]!), outfit, 'po pobudce to samo');
  await until(() => now(after).quests[0]!.effort === 'low');
  after.close();

  const later = open();
  await later.act({ act: 'lore', quest: id });
  assert.equal(started[2]!.effort, 'low', 'komenda /effort jest nowsza niż tablica');
});

test('tytuł wyprawy to pierwsze zdanie zadania, o ile coś mówi', () => {
  assert.equal(titleOf('npm test nie przechodzi. Uruchom testy i popraw błąd.'), 'npm test nie przechodzi');
  assert.equal(titleOf('Cześć! Popraw sumę w koszyku'), 'Cześć! Popraw sumę w koszyku');
  assert.equal(titleOf('## Plan na dziś:\n- raz\n- dwa'), 'Plan na dziś');
  assert.equal(titleOf(' \n '), '');
  assert.equal(titleOf('długie '.repeat(20)).length, 60);
});

test('gdy git nie chce usunąć worktree, wyprawa zostaje', async (t) => {
  const { open, now, embark } = await setup(t, { unfork: async () => { throw new Error('zawiera niezapisane zmiany'); } });
  const guild = open();
  const quest = await embark(guild, { branch: 'x' });
  await assert.rejects(guild.act({ act: 'finish', quest, success: true, removeWorktree: true }), /niezapisane/);
  assert.equal(now(guild).quests.length, 1);
});

test('worktree zostaje, póki jest w nim inna wyprawa', async (t) => {
  const removed: string[] = [];
  const { open, now, embark } = await setup(t, { unfork: async (path) => { removed.push(path); } });
  const guild = open();
  const first = await embark(guild, { title: 'Pierwsza', branch: 'feat/x' });
  const second = await embark(guild, { title: 'Druga', path: '/demo/sklep/.claude/worktrees/feat-x/src' });
  const elsewhere = await embark(guild, { title: 'Obok', branch: 'feat/x-dalej' });
  await assert.rejects(guild.act({ act: 'finish', quest: first, success: false, removeWorktree: true }), /„Druga”/);
  assert.deepEqual(now(guild).quests.map((q) => q.id), [first, second, elsewhere]);
  await guild.act({ act: 'finish', quest: second, success: false, removeWorktree: false });
  await guild.act({ act: 'finish', quest: first, success: false, removeWorktree: true });
  assert.deepEqual(removed, ['/demo/sklep/.claude/worktrees/feat-x']);
});

test('talenty i relikty: tylko te, na które Cię stać i które masz', async (t) => {
  const { open, now } = await setup(t);
  const guild = open();
  await assert.rejects(guild.act({ act: 'learn', talent: 'blade' }), /nie możesz/);
  await assert.rejects(guild.act({ act: 'wear', slot: 'cloak', relic: 'cloak-moss' }), /Nie masz/);
  const { hero } = now(guild);
  hero.xp = 500;
  hero.relics.push('cloak-moss');
  await guild.act({ act: 'learn', talent: 'blade' });
  await guild.act({ act: 'wear', slot: 'cloak', relic: 'cloak-moss' });
  await assert.rejects(guild.act({ act: 'wear', slot: 'blade', relic: 'cloak-moss' }), /Nie masz/);
  await guild.act({ act: 'trial', wave: 5 });
  await guild.act({ act: 'trial', wave: 3 });
  guild.close();
  const { talents, worn, wave } = now(open()).hero;
  assert.deepEqual([talents, worn, wave], [{ blade: 1 }, { cloak: 'cloak-moss' }, 5]);
});

test('ta sama rozmowa nie może mieć dwóch wypraw, a ten sam folder otwiera istniejącą', async (t) => {
  const { open, now, embark } = await setup(t, { locate: async (path) => ({ path, root: null, name: 'x', branch: null, worktree: false }) });
  const guild = open();
  await embark(guild, { resume: 'dawna' });
  await assert.rejects(embark(guild, { resume: 'dawna' }), /prowadzi już wyprawa/);
  const here = import.meta.dirname;
  const first = await guild.welcome(here);
  assert.equal(await guild.welcome(`${here}/`), first);
  assert.deepEqual([now(guild).quests.length, now(guild).invite], [2, first]);
  await assert.rejects(guild.act({ act: 'read', quest: 'nie-ma' }), /już nie ma/);
});
