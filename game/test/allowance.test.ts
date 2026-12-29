import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Readings, type Tally, allowanceOf, choose, decide, fromEvent, fromUsage, lift, newTally, observe, unmetered } from '../server/allowance.ts';
import { whyStopped } from '../shared/allowance.ts';

const MINUTE = 60_000;
const NOW = Date.parse('2026-12-29T12:00:00Z');
const SOON = NOW + 120 * MINUTE;
const MONDAY = NOW + 5 * 24 * 60 * MINUTE;
/** Próg 80% na okno pięciogodzinne i takie zużycie. */
const at = (used: number, patch: Partial<Tally> = {}) => observe(newTally({ choice: { fiveHour: 80, week: null }, ...patch }), { fiveHour: { used, resetsAt: SOON } }, NOW);
const see = (tally: Tally, fresh: Readings, now = NOW) => observe(tally, fresh, now);

test('poniżej progu praca trwa, a na progu i powyżej staje', () => {
  assert.equal(decide(at(79.9), NOW), null);
  assert.deepEqual(decide(at(80), NOW), { window: 'fiveHour', used: 80, share: 80, until: SOON });
  assert.equal(decide(at(93), NOW)?.used, 93);
  assert.equal(decide(at(100, { choice: { fiveHour: null, week: null } }), NOW), null, 'bez progu nikt nikogo nie zatrzymuje');
});

test('bez progu staje dopiero odmowa, i tylko gdy praca ma sama ruszyć po odnowieniu', () => {
  const refusal = fromEvent({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: SOON / 1000, unifiedWindows: { five_hour: { utilization: 0.99, resetsAt: SOON / 1000 }, seven_day: { utilization: 0.4, resetsAt: MONDAY / 1000 } } });
  const tally = see(newTally(), refusal);
  assert.deepEqual(decide(tally, NOW), { window: 'fiveHour', used: 100, share: 100, until: SOON });
  assert.match(whyStopped(decide(tally, NOW)!, true), /zużyty w całości.*ruszą same/);
  assert.equal(decide({ ...tally, resume: false }, NOW), null);
  const later = see(tally, { fiveHour: { used: 100, resetsAt: SOON } }, NOW + 5 * MINUTE);
  assert.notEqual(decide(later, NOW + 5 * MINUTE), null, 'zwykła odpowiedź o zużyciu nie znosi odmowy');
  assert.equal(decide(see(later, { fiveHour: { used: 1, resetsAt: SOON + 300 * MINUTE } }, SOON), SOON), null, 'nowe okno zaczyna od zera');
});

test('postój kończy się razem z oknem, a stara liczba już się nie liczy', () => {
  const tally = at(85);
  assert.notEqual(decide(tally, SOON - 1), null);
  assert.equal(decide(tally, SOON), null);
  assert.deepEqual(allowanceOf(tally, SOON).use, { fiveHour: null, week: null });
  const next = see(tally, { fiveHour: { used: 81, resetsAt: SOON + 300 * MINUTE } }, SOON + MINUTE);
  assert.equal(decide(next, SOON + MINUTE)?.used, 81, 'nowe okno ma własny postój');
});

test('„Pracuj mimo to” znosi postój do odnowienia i ani chwili dłużej', () => {
  const tally = lift(at(85), NOW);
  assert.equal(decide(tally, NOW), null);
  assert.equal(allowanceOf(tally, NOW).lifted.fiveHour, SOON);
  // Drugie źródło podaje to samo odnowienie o ułamek sekundy później.
  assert.equal(decide(see(tally, { fiveHour: { used: 96, resetsAt: SOON + 600 } }), SOON + 300), null);
  const later = SOON + 200 * MINUTE;
  assert.notEqual(decide(see(tally, { fiveHour: { used: 80, resetsAt: SOON + 300 * MINUTE } }, later), later), null);
});

test('zmiana progu: wyższy zwalnia, niższy zatrzymuje, a nowy unieważnia wcześniejszą zgodę', () => {
  const tally = at(85);
  assert.equal(decide(choose(tally, 'fiveHour', 90), NOW), null);
  assert.equal(decide(choose(tally, 'fiveHour', null), NOW), null);
  assert.equal(decide(choose(tally, 'fiveHour', 50), NOW)?.share, 50);
  const lifted = lift(tally, NOW);
  assert.equal(choose(lifted, 'fiveHour', 80), lifted, 'ten sam wybór niczego nie zmienia');
  assert.equal(decide(choose(lifted, 'fiveHour', 70), NOW)?.share, 70);
});

test('brak liczb nie zatrzymuje nikogo i nie kasuje tego, co już wiadomo', () => {
  const blank = newTally({ choice: { fiveHour: 50, week: 50 } });
  assert.equal(decide(blank, NOW), null);
  assert.equal(decide(see(blank, {}), NOW), null);
  assert.equal(decide(see(at(85), {}), NOW)?.used, 85);
  // Bez godziny odnowienia odczyt wygasa najdalej po długości okna.
  const endless = see(blank, { fiveHour: { used: 60, resetsAt: null } });
  assert.equal(decide(endless, NOW)?.until, null);
  assert.equal(decide(endless, NOW + 301 * MINUTE), null);
  assert.equal(decide(lift(endless, NOW), NOW + MINUTE), null);
});

test('spóźniona odpowiedź nie cofa zużycia', () => {
  const tally = at(80);
  assert.equal(decide(see(tally, { fiveHour: { used: 78, resetsAt: SOON + 400 } }, NOW + MINUTE), NOW + MINUTE)?.used, 80);
  assert.equal(decide(see(tally, { fiveHour: { used: 99, resetsAt: SOON - 300 * MINUTE } }), NOW)?.used, 80, 'odczyt z poprzedniego okna');
  const later = NOW + 10 * MINUTE;
  assert.equal(decide(see(tally, { fiveHour: { used: 20, resetsAt: SOON } }, later), later), null, 'niższa liczba po dłuższej chwili jest prawdziwa');
});

test('oba okna: liczy się to, które trzyma dłużej, a zgoda obejmuje oba', () => {
  const tally = see(newTally({ choice: { fiveHour: 80, week: 90 } }), { fiveHour: { used: 82, resetsAt: SOON }, week: { used: 91, resetsAt: MONDAY } });
  assert.equal(decide(tally, NOW)?.window, 'week');
  assert.equal(decide(choose(tally, 'week', 95), NOW)?.window, 'fiveHour');
  assert.equal(decide(tally, SOON)?.window, 'week', 'odnowienie krótszego okna nie wystarcza');
  assert.equal(decide(lift(tally, NOW), NOW), null);
  assert.match(whyStopped(decide(tally, NOW)!), /Tydzień planu Claude zużyty w 91%.*próg to 90%.*Limit odnowi się/);
});

test('liczby z obu źródeł, także niepełne, i konto bez limitów', () => {
  const unifiedWindows = { five_hour: { utilization: 0.29, resetsAt: SOON / 1000, status: 'allowed' }, seven_day: { utilization: '?', resetsAt: 1 } };
  assert.deepEqual(fromEvent({ status: 'allowed', unifiedWindows }), { fiveHour: { used: 29, resetsAt: SOON }, week: undefined });
  assert.deepEqual(fromEvent({ status: 'allowed_warning', rateLimitType: 'seven_day', utilization: 0.9, resetsAt: MONDAY / 1000 }).week, { used: 90, resetsAt: MONDAY });
  assert.equal(fromEvent({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: SOON / 1000 }).fiveHour?.used, 100);
  for (const odd of [undefined, null, {}, { unifiedWindows: null }, { unifiedWindows: { five_hour: null } }]) assert.deepEqual(fromEvent(odd), { fiveHour: undefined, week: undefined });

  const usage = { rate_limits_available: true, rate_limits: { five_hour: { utilization: 62, utilization_precise: 62.4, resets_at: new Date(SOON).toISOString() }, seven_day: { utilization: 30, resets_at: null } } };
  assert.deepEqual(fromUsage(usage), { fiveHour: { used: 62.4, resetsAt: SOON }, week: { used: 30, resetsAt: null } });
  assert.deepEqual(fromUsage({ rate_limits_available: true, rate_limits: null }), { fiveHour: undefined, week: undefined });
  assert.equal(fromUsage({ rate_limits_available: false, rate_limits: null }), null);

  const key = unmetered(at(85));
  assert.deepEqual([decide(key, NOW), allowanceOf(key, NOW).metered], [null, false]);
  assert.equal(allowanceOf(see(key, { week: { used: 3, resetsAt: MONDAY } }), NOW).metered, true, 'po zalogowaniu na plan liczby wracają');
});
