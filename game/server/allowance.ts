import { WHOLE, type Allowance, type PerWindow, type Share, type Stop, type Use, WINDOWS, type WindowKey } from '../shared/allowance.ts';

const MINUTE = 60_000;
const LENGTH: PerWindow<number> = { fiveHour: 5 * 60 * MINUTE, week: 7 * 24 * 60 * MINUTE };
/** Odpowiedź na pytanie o zużycie bywa minutę stara, więc niższa liczba zaraz po wyższej to przeszłość. */
const STALE_MS = 2 * MINUTE;

/** Odczyt razem z chwilą, w której przyszedł. */
export type Reading = Fresh & { at: number };
/** refused: Claude odmówiło pracy w tym oknie. Samo 100% tego nie znaczy, bo konto może mieć płatne użycie ponad plan. */
type Fresh = Use & { refused?: true };
export type Readings = Partial<PerWindow<Fresh>>;

/** To, co leży w zapisie gry. Same liczby, więc postój przetrwa też restart. */
export interface Tally {
  choice: PerWindow<Share>;
  lifted: PerWindow<number | null>;
  read: PerWindow<Reading | null>;
  metered: boolean;
  resume: boolean;
}

const each = <T>(value: (key: WindowKey) => T): PerWindow<T> => ({ fiveHour: value('fiveHour'), week: value('week') });
const nothing = (): PerWindow<null> => each(() => null);

/** Zapis z dysku albo jego brak. Starsza gra nie znała żadnego z tych pól. */
export const newTally = (saved: Partial<Tally> = {}): Tally => ({
  choice: { ...nothing(), ...saved.choice }, lifted: { ...nothing(), ...saved.lifted }, read: { ...nothing(), ...saved.read }, metered: saved.metered ?? true, resume: saved.resume ?? true,
});

/** Kiedy odczyt przestaje się liczyć. Bez podanej godziny: najdalej po długości całego okna. */
const endOf = (key: WindowKey, { resetsAt, at }: Reading): number => resetsAt ?? at + LENGTH[key];
/** Dwa źródła podają odnowienie tego samego okna z różnicą ułamka sekundy. */
const sameTime = (a: number, b: number) => Math.abs(a - b) < MINUTE;

function current(tally: Tally, key: WindowKey, now: number): Reading | null {
  const reading = tally.read[key];
  return reading && endOf(key, reading) > now ? reading : null;
}

/** Zgoda na pracę mimo progu dotyczy tylko okna, w którym padła. */
function liftedNow(tally: Tally, key: WindowKey, now: number): number | null {
  const lifted = tally.lifted[key];
  const reading = current(tally, key, now);
  if (lifted === null) return null;
  return (reading?.resetsAt != null ? reading.resetsAt < lifted + MINUTE : lifted > now) ? lifted : null;
}

/** Bez wybranego progu nikt nie staje, chyba że Claude odmówiło, a po odnowieniu praca ma ruszyć sama. */
const reached = (tally: Tally, now: number): WindowKey[] => WINDOWS.filter((key) => {
  const [share, reading] = [tally.choice[key], current(tally, key, now)];
  return tally.metered && reading !== null && (share === null ? tally.resume && reading.refused === true : reading.used >= share);
});

/** Czy nikt nie może teraz pracować. Gdy oba okna doszły do progu, liczy się to, które trzyma dłużej. */
export function decide(tally: Tally, now: number): Stop | null {
  const [longest] = reached(tally, now).filter((key) => liftedNow(tally, key, now) === null)
    .map((key) => ({ key, reading: current(tally, key, now)! }))
    .toSorted((a, b) => endOf(b.key, b.reading) - endOf(a.key, a.reading));
  return longest ? { window: longest.key, used: longest.reading.used, share: tally.choice[longest.key] ?? WHOLE, until: longest.reading.resetsAt } : null;
}

/** Nowe liczby. Brak okna w odpowiedzi niczego nie kasuje: stary odczyt obowiązuje do swojego odnowienia. */
export function observe(tally: Tally, fresh: Readings, now: number): Tally {
  const read = each((key) => {
    const [old, next] = [current(tally, key, now), fresh[key]];
    if (!next) return old;
    let refused = next.refused;
    if (old) {
      const known = old.resetsAt !== null && next.resetsAt !== null;
      const same = !known || sameTime(old.resetsAt!, next.resetsAt!);
      if (known && !same && next.resetsAt! < old.resetsAt!) return old;
      if (same && next.used < old.used && now - old.at < STALE_MS) return old;
      // Odmowa obowiązuje do odnowienia, także gdy późniejsza odpowiedź o zużyciu o niej nie wspomina.
      if (same) refused ??= old.refused;
    }
    return { ...next, ...(refused && { refused }), at: now };
  });
  return { ...tally, read, metered: tally.metered || WINDOWS.some((key) => fresh[key]) };
}

/** Konto bez limitów planu: nie ma czego pilnować. */
export const unmetered = (tally: Tally): Tally => ({ ...tally, read: nothing(), metered: false });

/** Nowy próg to nowa decyzja, więc wcześniejsza zgoda na pracę mimo progu już się nie liczy. */
export const choose = (tally: Tally, key: WindowKey, share: Share): Tally =>
  tally.choice[key] === share ? tally : { ...tally, choice: { ...tally.choice, [key]: share }, lifted: { ...tally.lifted, [key]: null } };

/** „Pracuj mimo to”: do odnowienia każdego okna, które właśnie doszło do progu. */
export function lift(tally: Tally, now: number): Tally {
  const over = reached(tally, now);
  return { ...tally, lifted: each((key) => (over.includes(key) ? endOf(key, current(tally, key, now)!) : tally.lifted[key])) };
}

/** Dla ekranu: bez odczytów z okien, które już się odnowiły. */
export const allowanceOf = (tally: Tally, now: number): Allowance => ({
  choice: tally.choice, metered: tally.metered, resume: tally.resume, stop: decide(tally, now), lifted: each((key) => liftedNow(tally, key, now)),
  use: each((key) => {
    const reading = current(tally, key, now);
    return reading && { used: reading.used, resetsAt: reading.resetsAt };
  }),
});

const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
/** Do jednego miejsca po przecinku: 0,29 * 100 to w JavaScripcie 28,999…, czyli na ekranie 28%. */
const tenths = (value: number) => Math.round(value * 10) / 10;

/**
 * Zużycie z `rate_limit_event`. Pola `unifiedWindows` nie ma w typach SDK, więc sprawdzamy każdą liczbę.
 * Bez niego zostaje okno, o którym mówi samo zdarzenie, o ile podaje zużycie.
 */
export function fromEvent(info: unknown): Readings {
  const { unifiedWindows, rateLimitType, utilization, resetsAt, status } = (info ?? {}) as Record<string, unknown>;
  const windows = (unifiedWindows ?? {}) as Record<string, { utilization?: unknown; resetsAt?: unknown } | null | undefined>;
  const own = { utilization, resetsAt };
  const pick = (name: string): Fresh | undefined => {
    const refused = status === 'rejected' && rateLimitType === name;
    const source = windows[name] ?? (rateLimitType === name ? own : undefined);
    // Odmowa znaczy, że okno jest pełne, nawet gdy liczba obok jest spóźniona.
    const [used, seconds] = [refused ? 1 : number(source?.utilization), number(source?.resetsAt)];
    return used === null ? undefined : { used: tenths(used * 100), resetsAt: seconds === null ? null : seconds * 1000, ...(refused && { refused }) };
  };
  return { fiveHour: pick('five_hour'), week: pick('seven_day') };
}

/** Odpowiedź na pytanie o zużycie. null: konto bez limitów planu. */
export function fromUsage(answer: unknown): Readings | null {
  const { rate_limits_available: available, rate_limits: limits } = (answer ?? {}) as Record<string, unknown>;
  if (available === false) return null;
  const pick = (name: string): Use | undefined => {
    const source = (limits as Record<string, Record<string, unknown> | null | undefined> | null | undefined)?.[name];
    const used = number(source?.utilization_precise) ?? number(source?.utilization);
    const at = typeof source?.resets_at === 'string' ? Date.parse(source.resets_at) : NaN;
    return used === null ? undefined : { used: tenths(used), resetsAt: Number.isNaN(at) ? null : at };
  };
  return { fiveHour: pick('five_hour'), week: pick('seven_day') };
}
