import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { followBrowser, followSystem, lang, setLang, tr } from '../shared/lang.ts';

afterEach(() => setLang('pl'));

test('serwer mówi językiem przeglądarki, a wybór gracza jest ważniejszy', () => {
  const after = (cookie: string | undefined, wanted: string | undefined) => {
    setLang('pl');
    followBrowser({ cookie, 'accept-language': wanted });
    return lang();
  };
  assert.equal(after(undefined, 'en-GB,en;q=0.9'), 'en');
  assert.equal(after(undefined, 'de-CH, pl;q=0.8, en;q=0.5'), 'pl');
  assert.equal(after(undefined, 'de-CH'), 'en');
  assert.equal(after('x=1; agentholm-lang=pl', 'en-GB'), 'pl');
  assert.equal(after('agentholm-lang=en', 'pl-PL'), 'en');
  assert.equal(after('agentholm-lang=xx', 'pl-PL'), 'pl');
});

test('skrypt bez przeglądarki nie zmienia języka', () => {
  setLang('en');
  followBrowser({});
  followBrowser({ 'accept-language': '*' });
  assert.equal(lang(), 'en');
  assert.equal(tr('Zamknij', 'Close'), 'Close');
});

test('AGENTHOLM_LANG decyduje, zanim odezwie się przeglądarka', () => {
  for (const wanted of ['en', 'pl'] as const) {
    followSystem({ AGENTHOLM_LANG: wanted });
    assert.equal(lang(), wanted);
  }
});
