import type { Quest } from '../../shared/protocol.ts';
import { levelOf, rankOf, talentPoints } from '../../shared/rpg.ts';
import type { Link } from '../net.ts';
import { type State, bannerOf, moodOf } from '../state.ts';
import { button, el, keyed, write } from './dom.ts';
import { icon } from './icon.ts';

export interface HudActions {
  pick: (quest: string) => void;
  embark: () => void;
  read: () => void;
  trial: () => void;
  sheet: () => void;
  menu: () => void;
}

const TROUBLE: Record<Exclude<Link, 'online'>, string> = {
  offline: 'Brak połączenia z grą. Uruchom ją ponownie w terminalu.',
  stranger: 'Ta karta ma stary klucz. Otwórz link, który gra wypisała w terminalu.',
};

/** Rycerz, jego poziom i lista wypraw. Pierwsze miejsce, na które się patrzy: komu trzeba odpowiedzieć. */
export class Hud {
  readonly root = el('aside', 'hud');
  private face = el('img');
  private level = el('b', 'level');
  private rank = el('strong');
  private bar = el('i');
  private points = el('small');
  private trouble = el('p', 'trouble');
  private limit = el('p', 'limit');
  private quests = el('ol', 'quests');
  private read: HTMLButtonElement;
  private actions: HudActions;
  private portrait: (quest: Quest) => string;

  constructor(portrait: (quest: Quest) => string, actions: HudActions) {
    this.portrait = portrait;
    this.actions = actions;
    this.face.alt = '';
    this.root.setAttribute('aria-label', 'Rycerz i wyprawy');
    this.trouble.setAttribute('role', 'status');
    this.trouble.hidden = this.limit.hidden = true;
    const knight = button('', null, actions.sheet, 'knight');
    knight.title = 'Karta postaci (C)';
    knight.replaceChildren(this.face, this.level, el('span', 'text', this.rank, el('span', 'xp', this.bar), this.points));
    const gear = button('', null, actions.menu, 'gear');
    gear.ariaLabel = gear.title = 'Menu i ustawienia (Esc)';
    gear.replaceChildren(icon('gear'));
    this.read = button('Rozmowa', 'R', actions.read);
    this.root.append(el('div', 'top', knight, gear), this.trouble, this.limit, this.quests, el('div', 'actions', button('Nowa wyprawa', 'B', actions.embark), this.read, button('Arena', 'X', actions.trial, 'arena')));
  }

  setFace(src: string): void {
    this.face.src = src;
  }

  setLink(link: Link): void {
    this.trouble.hidden = link === 'online';
    if (link !== 'online') this.trouble.textContent = TROUBLE[link];
  }

  update(state: State): void {
    const { level, into, needed } = levelOf(state.hero.xp);
    const points = talentPoints(state.hero);
    write(this.level, String(level));
    write(this.rank, rankOf(level));
    this.bar.style.width = `${(into / needed) * 100}%`;
    write(this.points, points > 0 ? `Talenty do rozdania: ${points}` : `${into} / ${needed} doświadczenia`);
    this.points.classList.toggle('fresh', points > 0);

    const { limit } = state;
    this.limit.hidden = !limit;
    if (limit) {
      const when = limit.resetsAt ? `, odnowi się ${new Date(limit.resetsAt * 1000).toLocaleString('pl-PL', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
      write(this.limit, limit.blocked ? `Limit planu Claude wyczerpany${when}` : `Limit planu Claude: ${Math.round((limit.used ?? 0) * 100)}%${when}`);
    }

    const unread = state.quest?.unread.length ?? 0;
    write(this.read.firstChild as unknown as Element, unread ? `Nowe zwoje: ${unread}` : 'Rozmowa');
    this.read.classList.toggle('fresh', unread > 0);
    this.read.disabled = !state.quest;

    keyed(this.quests, [...state.quests.values()], (q) => q.id, (q) => this.card(q), (node, quest, i) => {
      const mood = moodOf(state, quest);
      const active = quest.id === state.active;
      node.className = `quest ${mood.tone}${active ? ' active' : ''}`;
      const [face, text, key] = node.firstElementChild!.children as unknown as [HTMLImageElement, HTMLElement, HTMLElement];
      const src = this.portrait(quest);
      if (face.src !== src) face.src = src;
      const [title, place, status] = text.children as unknown as [HTMLElement, HTMLElement, HTMLElement];
      write(title, quest.title);
      const where = `${quest.project}${quest.branch ? ` · ${quest.branch}` : ''}`;
      if (place.dataset.where !== where) {
        place.dataset.where = where;
        place.replaceChildren(...(quest.branch ? [icon('branch')] : []), where);
      }
      if (status.dataset.tests !== String(quest.tests)) {
        status.dataset.tests = String(quest.tests);
        status.replaceChildren(el('span'), ...(quest.tests ? [icon(quest.tests, quest.tests === 'green' ? 'testy przechodzą' : 'testy nie przechodzą')] : []));
      }
      write(status.firstElementChild!, mood.text);
      write(key, i < 9 ? String(i + 1) : '');
      key.hidden = i > 8;
      node.firstElementChild!.setAttribute('aria-current', String(active));
      node.style.setProperty('--memory', `${quest.context ? (quest.context.used / quest.context.max) * 100 : 0}%`);
    });
  }

  private card(quest: Quest): HTMLElement {
    const image = el('img');
    image.alt = '';
    const face = button('', null, () => this.actions.pick(quest.id), 'face');
    face.title = quest.path;
    face.replaceChildren(image, el('span', 'text', el('strong'), el('small', 'place'), el('small', 'status')), el('kbd'));
    const row = el('li', '', face);
    row.style.setProperty('--banner', bannerOf(quest));
    return row;
  }
}
