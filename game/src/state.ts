import { type Actor, BANNERS, type Engines, LOCATION_LABEL, type Limit, type Petition, type Quest, type ServerMessage } from '../shared/protocol.ts';
import { type Hero, newHero } from '../shared/rpg.ts';

/** Wszystko, co przeglądarka wie o obozie. Ekran i scena tylko stąd czytają. */
export class State {
  quests = new Map<string, Quest>();
  actors = new Map<string, Actor>();
  petitions: Petition[] = [];
  hero: Hero = newHero();
  engines: Engines = { chosen: 'installed', installed: null, bundled: null };
  limit: Limit | null = null;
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
        ({ petitions: this.petitions, hero: this.hero, engines: this.engines, limit: this.limit, demo: this.demo } = message);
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
    }
  }
}

export const bannerOf = ({ color }: { color: number }): string => BANNERS[color % BANNERS.length]!;

/** Jednym zdaniem: co słychać w wyprawie. Kolejność to waga: najpierw to, co czeka na Ciebie. */
export function moodOf(state: State, quest: Quest): { tone: 'call' | 'news' | 'work' | 'calm'; text: string } {
  const petition = state.petitionOf(quest.id);
  if (petition) return { tone: 'call', text: petition.preview.kind === 'questions' ? 'ma pytanie' : petition.preview.kind === 'plan' ? 'pokazuje plan' : 'prosi o zgodę' };
  if (quest.state === 'busy') {
    const crew = [...state.actors.values()].filter((a) => a.quest === quest.id && a.role === 'unit').length;
    const hero = state.actors.get(quest.id);
    const place = hero?.status === 'working' ? LOCATION_LABEL[hero.location] : 'rozmyśla';
    return { tone: 'work', text: crew ? `${place}, pomocników: ${crew}` : place };
  }
  if (quest.unread.length) return { tone: 'news', text: 'skończone, przeczytaj' };
  if (quest.state === 'waking') return { tone: 'calm', text: 'budzi się' };
  return { tone: 'calm', text: quest.state === 'asleep' ? 'śpi, obudzi go prompt' : 'czeka na zadanie' };
}
