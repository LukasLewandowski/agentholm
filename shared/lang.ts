// Język interfejsu: polski albo angielski. Oba teksty stoją w kodzie obok siebie: tr('Zamknij', 'Close').

export type Lang = 'pl' | 'en';
export const LANGS: Record<Lang, string> = { en: 'English', pl: 'Polski' };

const COOKIE = 'agentholm-lang';
const YEAR_S = 365 * 24 * 3600;

const isLang = (text: string | undefined): text is Lang => text === 'pl' || text === 'en';
const chosenIn = (cookies: string): Lang | null => {
  const found = cookies.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  return isLang(found) ? found : null;
};
/** Pierwszy znany język z listy w rodzaju „de-CH, pl;q=0.8”. Kto nie zna żadnego z dwóch, dostaje angielski. */
const firstOf = (wanted: string): Lang => wanted.toLowerCase().split(',').map((part) => part.trim().slice(0, 2)).find(isLang) ?? 'en';

/** Na serwerze bez setLang() obowiązuje polski, więc testy nie zależą od języka komputera. */
let current: Lang = typeof document === 'undefined' ? 'pl' : ofPage();

export const lang = (): Lang => current;
export const setLang = (next: Lang): void => { current = next; };

/**
 * Strona zna język, zanim powstanie jej pierwszy napis, więc może używać tr() także w stałych.
 * Serwer poznaje go dopiero od przeglądarki, dlatego u niego tr() musi stać wewnątrz funkcji.
 */
export const tr = <T>(pl: T, en: T): T => (current === 'pl' ? pl : en);

/** Zapis dat i liczb. */
export const locale = (): string => tr('pl-PL', 'en-GB');

/** Ekran startowy, gra i podgląd mają różne porty, a ciasteczka portów nie rozróżniają, więc wybór jest wspólny i widzą go też serwery. */
function ofPage(): Lang {
  const chosen = chosenIn(document.cookie);
  const found = chosen ?? firstOf(navigator.languages.join(','));
  if (!chosen) document.cookie = `${COOKIE}=${found}; path=/; samesite=lax`;
  document.documentElement.lang = found;
  return found;
}

/** Wybór gracza. Napisy powstają przy starcie strony, więc trzeba ją wczytać od nowa. */
export function switchLang(next: Lang): void {
  document.cookie = `${COOKIE}=${next}; path=/; samesite=lax; max-age=${YEAR_S}`;
  location.reload();
}

/** Język przeglądarki, która przysłała to żądanie. Programy bez przeglądarki niczego nie zmieniają, a fetch w Node przedstawia się jako „*”. */
export function followBrowser({ cookie = '', 'accept-language': wanted }: { cookie?: string; 'accept-language'?: string }): void {
  const found = chosenIn(cookie) ?? (wanted && wanted !== '*' ? firstOf(wanted) : null);
  if (found) setLang(found);
}

/** Zanim odezwie się przeglądarka: AGENTHOLM_LANG albo język systemu. */
export function followSystem(env: Record<string, string | undefined> = process.env): void {
  const { AGENTHOLM_LANG: wanted } = env;
  setLang(isLang(wanted) ? wanted : firstOf(Intl.DateTimeFormat().resolvedOptions().locale));
}
