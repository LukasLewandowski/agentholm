// Próg zużycia planu Claude: co o nim wiedzą i serwer, i przeglądarka.

import { locale, tr } from '../../shared/lang.ts';

/** Okna, w których Claude liczy zużycie planu. */
export const WINDOWS = ['fiveHour', 'week'] as const;
export type WindowKey = (typeof WINDOWS)[number];
export type PerWindow<T> = Record<WindowKey, T>;

/** Progi do wyboru, w procentach. null: nigdy nie zatrzymuj. */
export const SHARES = [50, 60, 70, 80, 90, 95] as const;
export type Share = (typeof SHARES)[number] | null;

/** Zużycie jednego okna. */
export interface Use {
  /** Procent planu, od 0 do 100. */
  used: number;
  /** Kiedy okno się odnowi, w ms; null, gdy Claude tego nie podało. */
  resetsAt: number | null;
}

export interface Stop {
  window: WindowKey;
  used: number;
  share: number;
  until: number | null;
}

export interface Allowance {
  choice: PerWindow<Share>;
  /** null: jeszcze nie wiadomo, bo nikt od odnowienia okna nie pracował. */
  use: PerWindow<Use | null>;
  /** Do kiedy próg nie obowiązuje, bo gracz kazał pracować mimo niego. */
  lifted: PerWindow<number | null>;
  /** false: konto bez limitów planu, na przykład klucz API. */
  metered: boolean;
  stop: Stop | null;
}

/** W dół, bo 79,6% to jeszcze nie 80%. */
export const percent = (used: number): string => `${Math.floor(used)}%`;

/** Godzina, a gdy to nie dziś, także dzień tygodnia. */
export function moment(at: number): string {
  const today = new Date(at).toDateString() === new Date().toDateString();
  return new Date(at).toLocaleString(locale(), { ...(!today && { weekday: 'short' }), hour: '2-digit', minute: '2-digit' });
}

/** Dlaczego nikt nie pracuje i jak długo to potrwa. */
export function whyStopped({ window, used, share, until }: Stop): string {
  const [now, when] = [percent(used), until && moment(until)];
  return window === 'week'
    ? tr(`Tydzień planu Claude zużyty w ${now}, a Twój próg to ${share}%. ${when ? `Odnowi się: ${when}.` : 'Praca ruszy po odnowieniu.'}`, `${now} of the Claude plan for this week is used, and you stop at ${share}%. ${when ? `It renews ${when}.` : 'Work can go on after it renews.'}`)
    : tr(`Plan Claude zużyty w ${now}, a Twój próg to ${share}%. ${when ? `Odnowi się: ${when}.` : 'Praca ruszy po odnowieniu.'}`, `${now} of the Claude plan is used, and you stop at ${share}%. ${when ? `It renews ${when}.` : 'Work can go on after it renews.'}`);
}
