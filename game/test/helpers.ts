import type { Quest } from '../shared/protocol.ts';

/** Wyprawa z wartościami domyślnymi; test podaje tylko to, co dla niego ważne. */
export const questOf = (patch: Partial<Quest> = {}): Quest => ({
  id: 'w1', title: 'Popraw koszyk', project: 'sklep', path: '/sklep', branch: 'main', worktree: false, species: 'mage', color: 2, state: 'ready', stopped: null, errands: 0,
  model: null, mode: 'default', effort: null, sessionId: null, context: null, cost: 0, objectives: [], unread: [], tests: null, xp: 0, touchedAt: 0, ...patch,
});

/** Czeka na skutek zamiast na zegar. Limit czasu ma test. */
export async function until<T>(read: () => T | null | undefined | false): Promise<T> {
  for (;;) {
    const value = read();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 2));
  }
}
