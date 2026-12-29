import { locale, tr } from '../../shared/lang.ts';
import { type Allowance, WINDOWS, moment, percent, whyStopped } from '../shared/allowance.ts';
import { type Actor, BANNERS, type Engines, type Limit, type Model, type Outfit, type Petition, type Quest, type ServerMessage, placeName } from '../shared/protocol.ts';
import { type Hero, newHero } from '../shared/rpg.ts';

/** Wszystko, co przeglądarka wie o obozie. Ekran i scena tylko stąd czytają. */
export class State {
  quests = new Map<string, Quest>();
  actors = new Map<string, Actor>();
  petitions: Petition[] = [];
  hero: Hero = newHero();
  engines: Engines = { chosen: 'installed', installed: null, bundled: null };
  limit: Limit | null = null;
  allowance: Allowance = { choice: { fiveHour: null, week: null }, use: { fiveHour: null, week: null }, lifted: { fiveHour: null, week: null }, metered: true, stop: null };
  outfit: Outfit = { model: null, effort: null, mode: 'default' };
  models: Model[] = [];
  demo = false;
  /** Wyprawa, z którą teraz rozmawiasz. Jej bohater chodzi z Tobą. */
  active: string | null = null;

  get quest(): Quest | null {
    return this.quests.get(this.active ?? '') ?? null;
  }

  /** Kto stoi i czeka na decyzję. */
  petitionOf(quest: string): Petition | undefined {
    return this.petitions.find((p) => p.quest === quest);
  }

  apply(message: ServerMessage): void {
    switch (message.type) {
      case 'snapshot':
        this.quests = new Map(message.quests.map((q) => [q.id, q]));
        this.actors = new Map(message.actors.map((a) => [a.id, a]));
        ({ petitions: this.petitions, hero: this.hero, engines: this.engines, limit: this.limit, allowance: this.allowance, outfit: this.outfit, models: this.models, demo: this.demo } = message);
        break;
      case 'quest': this.quests.set(message.quest.id, message.quest); break;
      case 'farewell':
        this.quests.delete(message.id);
        this.petitions = this.petitions.filter((p) => p.quest !== message.id);
        for (const { id, quest } of this.actors.values()) if (quest === message.id) this.actors.delete(id);
        break;
      case 'actor': this.actors.set(message.actor.id, message.actor); break;
      case 'gone': this.actors.delete(message.id); break;
      case 'petition': this.petitions.push(message.petition); break;
      case 'settled': this.petitions = this.petitions.filter((p) => p.id !== message.id); break;
      case 'hero': case 'deed': this.hero = message.hero; break;
      case 'engines': this.engines = message.engines; break;
      case 'limit': this.limit = message.limit; break;
      case 'outfit': ({ outfit: this.outfit, models: this.models } = message); break;
      case 'allowance': this.allowance = message.allowance; break;
    }
  }
}

export const bannerOf = ({ color }: { color: number }): string => BANNERS[color % BANNERS.length]!;

/** Jednym zdaniem: co słychać w wyprawie. Kolejność to waga: najpierw to, co czeka na Ciebie. */
export function moodOf(state: State, quest: Quest): { tone: 'call' | 'news' | 'work' | 'calm'; text: string } {
  const petition = state.petitionOf(quest.id);
  if (petition) return { tone: 'call', text: petition.preview.kind === 'questions' ? tr('ma pytanie', 'has a question') : petition.preview.kind === 'plan' ? tr('pokazuje plan', 'shows a plan') : tr('prosi o zgodę', 'asks for approval') };
  if (quest.state === 'busy') {
    const crew = [...state.actors.values()].filter((a) => a.quest === quest.id && a.role === 'unit').length;
    const hero = state.actors.get(quest.id);
    const place = hero?.status === 'working' ? placeName(hero.location) : tr('rozmyśla', 'thinking');
    return { tone: 'work', text: crew ? tr(`${place}, pomocników: ${crew}`, `${place}, helpers: ${crew}`) : place };
  }
  const { stopped } = quest;
  // Przerwana praca nie udaje skończonej, nawet gdy leży tu jeszcze zwój z poprzedniej tury.
  if (stopped) return { tone: quest.unread.length ? 'news' : 'calm', text: stopped === 'limit' ? tr('zatrzymane na limicie', 'stopped at the limit') : tr('przerwane, czeka na prompt', 'interrupted, waits for a prompt') };
  if (quest.unread.length) return { tone: 'news', text: tr('skończone, przeczytaj', 'done, read it') };
  if (quest.state === 'waking') return { tone: 'calm', text: tr('budzi się', 'waking up') };
  return { tone: 'calm', text: quest.state === 'asleep' ? tr('śpi, obudzi go prompt', 'asleep, a prompt wakes it') : tr('czeka na zadanie', 'waiting for a task') };
}

/** Zużycie planu pod rycerzem. null: nie ma o czym mówić, bo gracz nie wybrał progu, a Claude nie ostrzega. */
export function limitOf({ limit, allowance }: State): { text: string; stopped: boolean } | null {
  const { choice, use, lifted, metered, stop } = allowance;
  if (stop) return { text: whyStopped(stop), stopped: true };
  const when = limit?.resetsAt ? `, ${tr('odnowi się', 'renews')} ${new Date(limit.resetsAt * 1000).toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
  if (limit?.blocked) return { text: tr(`Limit planu Claude wyczerpany${when}`, `Claude plan limit used up${when}`), stopped: false };
  // Przy dwóch progach liczy się ten, do którego jest bliżej.
  const room = (key: (typeof WINDOWS)[number]) => choice[key]! - (use[key]?.used ?? 0);
  const [key] = metered ? WINDOWS.filter((k) => choice[k] !== null).toSorted((a, b) => room(a) - room(b)) : [];
  if (key) {
    const name = key === 'week' ? tr('Plan Claude w tym tygodniu', 'Claude plan this week') : tr('Plan Claude', 'Claude plan');
    const [now, share, until] = [use[key] && percent(use[key].used), choice[key], lifted[key]];
    const rule = until ? tr(`próg ${share}% pominięty do ${moment(until)}`, `the stop at ${share}% is off until ${moment(until)}`) : tr(`stop przy ${share}%`, `stops at ${share}%`);
    return { text: `${name}: ${now ? `${now}, ` : ''}${rule}`, stopped: false };
  }
  return limit && { text: tr(`Limit planu Claude: ${Math.round((limit.used ?? 0) * 100)}%${when}`, `Claude plan limit: ${Math.round((limit.used ?? 0) * 100)}%${when}`), stopped: false };
}
