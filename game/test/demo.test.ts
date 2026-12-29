import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import { setLang } from '../../shared/lang.ts';
import { demoAgent, demoLands, openDemo } from '../server/demo.ts';
import { Guild } from '../server/guild.ts';
import { Store } from '../server/store.ts';
import type { ServerMessage } from '../shared/protocol.ts';
import { until } from './helpers.ts';

function setup(t: TestContext, pace: number) {
  const guild = new Guild({ run: demoAgent(pace), lands: demoLands, store: new Store(null), engines: { chosen: 'installed', installed: null, bundled: null }, emit: () => {}, demo: true });
  t.after(() => guild.close());
  const now = () => guild.snapshot() as Extract<ServerMessage, { type: 'snapshot' }>;
  const embark = async () => (await guild.act({ act: 'embark', path: '/demo/sklep', title: '', task: 'Napraw sumę', branch: null, from: null, resume: null, model: null, effort: null, mode: 'default' })) as string;
  return { guild, now, embark };
}

test('demo: przerwanie odsyła recenzenta i od razu zwalnia kolejkę', { timeout: 10_000 }, async (t) => {
  const { guild, now, embark } = setup(t, 0.02);
  const quest = await embark();
  await until(() => now().actors.some((a) => a.name === 'code-reviewer' && a.status === 'working'));
  await guild.act({ act: 'interrupt', quest });
  await until(() => now().quests[0]!.state === 'ready');
  assert.deepEqual(now().actors.map((a) => [a.id, a.status]), [[quest, 'idle']]);
});

test('demo: przerwanie wycofuje prośbę o zgodę', { timeout: 10_000 }, async (t) => {
  const { guild, now, embark } = setup(t, 0.002);
  const quest = await embark();
  await until(() => now().petitions.length === 1);
  await guild.act({ act: 'interrupt', quest });
  await until(() => now().quests[0]!.state === 'ready');
  assert.deepEqual(now().petitions, []);
});

test('demo: trzy wyprawy naraz pokazują burzę po testach, commit i nagrody', { timeout: 10_000 }, async (t) => {
  const { guild, now } = setup(t, 0.004);
  await openDemo(guild);
  const quest = (title: string) => now().quests.find((q) => q.title === title)!;
  assert.deepEqual([now().quests.length, now().invite], [3, quest('Suma w koszyku to NaN').id]);
  await until(() => quest('Eksport zamówień do CSV').tests === 'red');
  const petition = await until(() => now().petitions.find((p) => p.preview.kind === 'questions'));
  assert.equal(petition.quest, quest('Krótszy przewodnik').id);
  await guild.act({ act: 'verdict', id: petition.id, verdict: { decision: 'answer', answers: { 'Dla kogo ma być przewodnik?': 'Klient' } } });
  await until(() => now().quests.every((q) => q.state === 'ready'));
  assert.deepEqual([quest('Eksport zamówień do CSV').tests, now().hero.tally], ['green', { tests: 0, mended: 1, commit: 1, pr: 1, objective: 3, quest: 0 }]);
});

test('demo po angielsku: cała historia, od tablicy po zmiany w plikach', { timeout: 10_000 }, async (t) => {
  setLang('en');
  t.after(() => setLang('pl'));
  const { guild, now } = setup(t, 0.004);
  await openDemo(guild);
  assert.deepEqual(now().quests.map((q) => q.title), ['Cart total is NaN', 'Export orders to CSV', 'Shorter guide']);
  assert.deepEqual((await demoLands.projects([])).map((p) => p.name), ['shop', 'docs']);
  assert.equal((await demoLands.changes('/demo/shop')).files[0]!.path, 'src/cart.ts');
  const petition = await until(() => now().petitions.find((p) => p.preview.kind === 'questions'));
  await guild.act({ act: 'verdict', id: petition.id, verdict: { decision: 'answer', answers: { 'Who is the guide for?': 'A customer' } } });
  await until(() => now().quests.slice(1).every((q) => q.state === 'ready'));
  assert.doesNotMatch(JSON.stringify(now()), /[ąćęłńóśźż]/i);
});
