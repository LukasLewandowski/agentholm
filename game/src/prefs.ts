/** Ustawienia tego komputera, poza grafiką, którą pamięta scena. */
export interface Prefs {
  master: number;
  music: number;
  effects: number;
  ambience: number;
  muted: boolean;
  /** Powiadomienia systemowe, gdy karta jest w tle. */
  notify: boolean;
  /** Powiększenie tekstu w rozmowie i zwojach. */
  text: number;
  showFps: boolean;
}

const SAVED = 'agentholm-gra';
const DEFAULTS: Prefs = { master: 0.7, music: 0.45, effects: 0.8, ambience: 0.6, muted: false, notify: false, text: 1, showFps: false };

/** Zepsuty zapis ustawień nie może zatrzymać gry. */
function recall(): Partial<Prefs> {
  try {
    return JSON.parse(localStorage.getItem(SAVED) ?? '{}') as Partial<Prefs>;
  } catch {
    return {};
  }
}

export const prefs: Prefs = { ...DEFAULTS, ...recall() };
const listeners = new Set<() => void>();

export function setPrefs(patch: Partial<Prefs>): void {
  Object.assign(prefs, patch);
  localStorage.setItem(SAVED, JSON.stringify(prefs));
  for (const listener of listeners) listener();
}

/** Woła od razu i po każdej zmianie. */
export function onPrefs(listener: () => void): void {
  listeners.add(listener);
  listener();
}
