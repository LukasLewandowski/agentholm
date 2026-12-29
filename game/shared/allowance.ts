// Próg zużycia planu Claude: co o nim wiedzą i serwer, i przeglądarka.

import { locale, tr } from '../../shared/lang.ts';

/** Okna, w których Claude liczy zużycie planu. */
export const WINDOWS = ['fiveHour', 'week'] as const;
export type WindowKey = (typeof WINDOWS)[number];
export type PerWindow<T> = Record<WindowKey, T>;

/** Progi do wyboru, w procentach. null: nigdy nie zatrzymuj. */
export const SHARES = [50, 60, 70, 80, 90, 95] as const;
export type Share = (typeof SHARES)[number] | null;
/** Cały plan. Tu staje się bez wybranego progu, gdy praca ma ruszyć sama po odnowieniu. */
export const WHOLE = 100;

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
  /** Po odnowieniu okna przerwane wyprawy ruszają same. */
  resume: boolean;
  stop: Stop | null;
}

/** W dół, bo 79,6% to jeszcze nie 80%. */
export const percent = (used: number): string => `${Math.floor(used)}%`;

const isToday = (at: number) => new Date(at).toDateString() === new Date().toDateString();

/** Godzina, a gdy to nie dziś, także dzień tygodnia. */
export const moment = (at: number): string => new Date(at).toLocaleString(locale(), { ...(!isToday(at) && { weekday: 'short' }), hour: '2-digit', minute: '2-digit' });

export const renews = (at: number): string => (isToday(at) ? tr(`odnowi się o ${moment(at)}`, `renews at ${moment(at)}`) : tr(`odnowi się: ${moment(at)}`, `renews ${moment(at)}`));

/** Dlaczego nikt nie pracuje i jak długo to potrwa. */
export function whyStopped({ window, used, share, until }: Stop, resume = false): string {
  const plan = window === 'week' ? tr('Tydzień planu Claude', 'of this week’s Claude plan') : tr('Plan Claude', 'of the Claude plan');
  const when = until ? tr(`Limit ${renews(until)}.`, `It ${renews(until)}.`) : tr('Praca może ruszyć, gdy limit się odnowi.', 'Work can go on when it renews.');
  const then = resume && until ? tr(' Wtedy przerwane wyprawy ruszą same.', ' The interrupted quests then go on by themselves.') : '';
  if (share === WHOLE) return tr(`Zatrzymane. ${plan} zużyty w całości. ${when}${then}`, `Stopped. All ${plan} is used. ${when}${then}`);
  return tr(`Zatrzymane. ${plan} zużyty w ${percent(used)}, a Twój próg to ${share}%. ${when}${then}`, `Stopped. ${percent(used)} ${plan} is used, and you chose to stop at ${share}%. ${when}${then}`);
}
