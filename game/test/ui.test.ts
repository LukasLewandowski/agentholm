import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Actor, Petition } from '../shared/protocol.ts';
import { State, limitOf, moodOf, scrollOf } from '../src/state.ts';
import { type Allowance, moment, renews } from '../shared/allowance.ts';
import { fitting, slug } from '../src/ui/board.ts';
import { setLang } from '../../shared/lang.ts';
import { plural } from '../src/ui/dom.ts';
import { lastBreak } from '../src/ui/talk.ts';
import { questOf } from './helpers.ts';

const actorOf = (patch: Partial<Actor> = {}): Actor => ({
  id: 'w1', quest: 'w1', role: 'hero', name: 'x', description: '', species: 'mage', color: 0, status: 'idle', location: 'tavern', bubble: null, attention: false, ...patch,
});
const petitionOf = (preview: Petition['preview']): Petition => ({ id: 'w1:1', quest: 'w1', actorId: 'w1', who: 'Claude', tool: 'Bash', reason: null, preview, always: null, careful: false });

test('stan wyprawy na liście: najpierw to, co czeka na człowieka', () => {
  const state = new State();
  const put = (patch: Parameters<typeof questOf>[0] = {}) => state.apply({ type: 'quest', quest: questOf(patch) });
  const mood = () => moodOf(state, state.quests.get('w1')!);
  put();
  state.apply({ type: 'actor', actor: actorOf() });
  assert.deepEqual(mood(), { tone: 'calm', text: 'czeka na zadanie' });
  put({ state: 'asleep' });
  assert.equal(mood().text, 'śpi, obudzi go prompt');
  put({ unread: [3] });
  assert.deepEqual(mood(), { tone: 'news', text: 'skończone, przeczytaj' });

  put({ stopped: 'player' });
  assert.deepEqual(mood(), { tone: 'calm', text: 'przerwane, czeka na prompt' });
  put({ stopped: 'limit', state: 'asleep' });
  assert.deepEqual(mood(), { tone: 'calm', text: 'zatrzymane na limicie' });

  put({ state: 'busy', unread: [3] });
  assert.deepEqual(mood(), { tone: 'work', text: 'rozmyśla' });
  state.apply({ type: 'actor', actor: actorOf({ status: 'working', location: 'forge' }) });
  state.apply({ type: 'actor', actor: actorOf({ id: 'w1/a', role: 'unit' }) });
  state.apply({ type: 'actor', actor: actorOf({ id: 'w2/a', quest: 'w2', role: 'unit' }) });
  assert.equal(mood().text, 'Kuźnia, pomocników: 1', 'cudzy pomocnicy się nie liczą');

  state.apply({ type: 'petition', petition: petitionOf({ kind: 'questions', questions: [] }) });
  assert.deepEqual(mood(), { tone: 'call', text: 'ma pytanie' });
  state.apply({ type: 'settled', id: 'w1:1' });
  assert.equal(mood().tone, 'work');

  state.apply({ type: 'petition', petition: petitionOf({ kind: 'raw', text: '' }) });
  state.apply({ type: 'farewell', id: 'w1' });
  assert.deepEqual([state.quests.size, state.petitions, [...state.actors.keys()]], [0, [], ['w2/a']], 'po końcu wyprawy nic po niej nie zostaje');
});

test('kto czeka na komendy w tle, mówi o nich i nie woła do zwoju', (t) => {
  const state = new State();
  const read = (patch: Parameters<typeof questOf>[0] = {}) => {
    state.apply({ type: 'quest', quest: questOf(patch) });
    const quest = state.quests.get('w1')!;
    return [moodOf(state, quest).tone, moodOf(state, quest).text, scrollOf(state, quest)];
  };
  assert.deepEqual(read({ errands: 2, unread: [3] }), ['work', '2 komendy w tle, potem ruszy dalej', null]);
  assert.deepEqual(read({ errands: 1, stopped: 'player' }), ['work', '1 komenda w tle, potem ruszy dalej', null], 'przerwanie nie zatrzymuje komend');
  assert.deepEqual(read({ errands: 1, stopped: 'limit', unread: [3] }), ['calm', 'zatrzymane na limicie', null], 'na limicie nikt nie obiecuje, że ruszy');
  assert.deepEqual(read({ unread: [3] }), ['news', 'skończone, przeczytaj', 3]);

  state.apply({ type: 'actor', actor: actorOf({ id: 'w1/a', role: 'unit' }) });
  assert.deepEqual(read({ errands: 5, unread: [3] }), ['work', '5 komend i 1 pomocnik w tle, potem ruszy dalej', null]);
  state.apply({ type: 'gone', id: 'w1/a' });

  state.apply({ type: 'allowance', allowance: { ...state.allowance, stop: { window: 'fiveHour', share: 80, used: 81, until: null } } });
  assert.equal(read({ errands: 1 })[1], '1 komenda w tle, potem stop na limicie');
  t.after(() => setLang('pl'));
  setLang('en');
  state.apply({ type: 'allowance', allowance: new State().allowance });
  assert.equal(read({ errands: 2 })[1], '2 commands in the background, then goes on');
});

test('zużycie planu pod rycerzem: tylko gdy jest próg albo ostrzeżenie Claude', () => {
  const state = new State();
  const at = Date.now() + 60_000;
  const put = (patch: Partial<Allowance>) => { state.apply({ type: 'allowance', allowance: { ...new State().allowance, ...patch } }); return limitOf(state); };
  const use = { fiveHour: { used: 62.9, resetsAt: at }, week: { used: 88, resetsAt: at } };
  const choice = { fiveHour: 80, week: null } as const;
  assert.equal(put({ use }), null, 'bez progu gra nie zagaduje o limicie');
  assert.deepEqual(put({ use, choice }), { text: 'Plan Claude: 62%, stop przy 80%', stopped: false });
  assert.equal(put({ choice })?.text, 'Plan Claude: stop przy 80%');
  assert.equal(put({ use, choice: { fiveHour: 80, week: 90 } })?.text, 'Plan Claude w tym tygodniu: 88%, stop przy 90%', 'mówi o progu, do którego bliżej');
  assert.equal(put({ use, choice, lifted: { fiveHour: at, week: null } })?.text, `Plan Claude: 62%, próg 80% pominięty do ${moment(at)}`);
  assert.equal(put({ choice, metered: false }), null);
  assert.deepEqual(put({ choice, stop: { window: 'fiveHour', used: 80, share: 80, until: at } }), { text: `Zatrzymane. Plan Claude zużyty w 80%, a Twój próg to 80%. Limit ${renews(at)}. Wtedy przerwane wyprawy ruszą same.`, stopped: true });
  assert.equal(put({ choice, resume: false, stop: { window: 'fiveHour', used: 80, share: 80, until: at } })?.text, `Zatrzymane. Plan Claude zużyty w 80%, a Twój próg to 80%. Limit ${renews(at)}.`);
  put({});
  state.apply({ type: 'limit', limit: { used: 0.91, resetsAt: null, blocked: false } });
  assert.equal(limitOf(state)?.text, 'Limit planu Claude: 91%');
});

test('wybór z tablicy: model bez danego poziomu effort albo bez trybu „auto” dostaje to, co zna', () => {
  const model = (value: string, patch: object = {}) => ({ value, id: value, name: value, description: '', efforts: ['low' as const, 'high' as const], auto: true, ...patch });
  const models = [model('default'), model('maly', { efforts: [], auto: false })];
  assert.deepEqual(fitting({ model: 'maly', effort: 'high', mode: 'auto' }, models), { model: 'maly', effort: null, mode: 'default' });
  assert.deepEqual(fitting({ model: null, effort: 'high', mode: 'auto' }, models), { model: null, effort: 'high', mode: 'auto' });
  assert.equal(fitting({ model: null, effort: 'max', mode: 'plan' }, models).effort, null);
  // Przed pierwszą wyprawą gra nie zna żadnego modelu.
  assert.deepEqual(fitting({ model: null, effort: 'max', mode: 'auto' }, []), { model: null, effort: 'max', mode: 'auto' });
});

test('nazwa gałęzi z polskiego zdania', () => {
  assert.equal(slug('Dodaj eksport do CSV'), 'dodaj-eksport-do-csv');
  assert.equal(slug('Popraw żółty pasek (źle się ładuje!) na stronie'), 'popraw-zolty-pasek-zle-sie');
  assert.equal(slug('Utwórz plik CENNIK.md z jednym zdaniem'), 'utworz-plik-cennik');
  assert.equal(slug('  …  '), '');
  assert.ok(!slug('konstantynopolitanczykowianeczka przeniesmy-wszystko').endsWith('-'));
});

test('słowa na żywo: gotowe są tylko akapity, których nic już nie zmieni', () => {
  const settled = (text: string) => text.slice(0, lastBreak(text));
  assert.equal(settled('Pierwszy akapit'), '');
  assert.equal(settled('Pierwszy.\n\nDru'), 'Pierwszy.\n\n');
  assert.equal(settled('- raz\n\n- dwa'), '', 'lista może się jeszcze ciągnąć');
  assert.equal(settled('```js\na\n\nb'), '', 'pusta linia w kodzie niczego nie zamyka');
  assert.equal(settled('```js\na\n```\n\nDalej'), '```js\na\n```\n\n');
});

test('CSS nie zna języka gracza, więc żaden napis nie stoi w content', async () => {
  for (const file of ['../src/style.css', '../../src/style.css', '../../src/start/start.css']) {
    const css = await readFile(join(import.meta.dirname, file), 'utf8');
    const texts = [...css.matchAll(/(?<![\w-])content:([^;}]*)/g)].flatMap(([, value]) => value!.match(/'[^']*'|"[^"]*"/g) ?? []);
    // Klawisz w nawiasie, np. [E], jest w obu językach taki sam. Resztę daje attr(data-…), który ustawia tr().
    assert.deepEqual(texts.filter((text) => /\p{L}/u.test(text.replace(/\[\p{L}\]/gu, ''))), [], file);
  }
});

test('polska odmiana liczebników', () => {
  const words = (n: number) => plural(n, ['zwój', 'zwoje', 'zwojów'], ['scroll', 'scrolls']);
  assert.deepEqual([1, 2, 5, 12, 22, 112, 0].map(words), ['1 zwój', '2 zwoje', '5 zwojów', '12 zwojów', '22 zwoje', '112 zwojów', '0 zwojów']);
});

test('po angielsku liczba mnoga ma jedną formę', (t) => {
  setLang('en');
  t.after(() => setLang('pl'));
  assert.deepEqual([0, 1, 2, 5].map((n) => plural(n, ['zwój', 'zwoje', 'zwojów'], ['scroll', 'scrolls'])), ['0 scrolls', '1 scroll', '2 scrolls', '5 scrolls']);
});
