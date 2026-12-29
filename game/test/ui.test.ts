import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Actor, Petition } from '../shared/protocol.ts';
import { State, moodOf } from '../src/state.ts';
import { slug } from '../src/ui/board.ts';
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

test('polska odmiana liczebników', () => {
  const words = (n: number) => plural(n, ['zwój', 'zwoje', 'zwojów'], ['scroll', 'scrolls']);
  assert.deepEqual([1, 2, 5, 12, 22, 112, 0].map(words), ['1 zwój', '2 zwoje', '5 zwojów', '12 zwojów', '22 zwoje', '112 zwojów', '0 zwojów']);
});

test('po angielsku liczba mnoga ma jedną formę', (t) => {
  setLang('en');
  t.after(() => setLang('pl'));
  assert.deepEqual([0, 1, 2, 5].map((n) => plural(n, ['zwój', 'zwoje', 'zwojów'], ['scroll', 'scrolls'])), ['0 scrolls', '1 scroll', '2 scrolls', '5 scrolls']);
});
