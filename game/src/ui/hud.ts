import { type Actor, BANNERS, LOCATION_LABEL, type Realm } from '../../shared/protocol.ts';
import type { Link } from '../net.ts';
import { button, el } from './dom.ts';

export interface HudActions {
  talkTo: (id: string) => void;
  read: () => void;
  interrupt: () => void;
  dismiss: (id: string) => void;
}

const TROUBLE: Record<Exclude<Link, 'online'>, string> = {
  offline: 'Brak połączenia z grą. Uruchom ją ponownie w terminalu.',
  stranger: 'Ta karta ma stary klucz. Otwórz link, który gra wypisała w terminalu.',
};

/** Drużyna, stan pracy i najważniejsze klawisze. */
export class Hud {
  readonly root = el('aside', 'hud');
  private title = el('h1');
  private model = el('p', 'model');
  private trouble = el('p', 'trouble');
  private party = el('ul', 'party');
  private read: HTMLButtonElement;
  private stop: HTMLButtonElement;
  private actions: HudActions;
  private portrait: (actor: Actor) => string;

  constructor(portrait: (actor: Actor) => string, actions: HudActions) {
    this.portrait = portrait;
    this.actions = actions;
    this.root.setAttribute('aria-label', 'Drużyna');
    this.trouble.setAttribute('role', 'status');
    this.trouble.hidden = true;
    this.read = button('Rozmowa i zwoje', 'R', actions.read);
    this.stop = button('Przerwij', 'P', actions.interrupt, 'no');
    this.root.append(this.title, this.model, this.trouble, this.party, el('div', 'actions', this.read, this.stop),
      el('p', 'keys', el('kbd', '', 'WASD'), ' chodzenie ', el('kbd', '', 'E'), ' rozmowa z najbliższym ', el('kbd', '', '1-9'), ' zlecenie bez chodzenia'));
  }

  setRealm(realm: Realm): void {
    this.title.textContent = realm.project;
    this.title.title = realm.path;
    this.model.textContent = realm.alive ? `${realm.model ?? 'Claude Code'}, ${realm.busy ? 'pracuje' : 'gotowy'}` : 'Claude Code się budzi albo śpi';
    this.stop.hidden = !realm.busy;
  }

  setLink(link: Link): void {
    this.trouble.hidden = link === 'online';
    if (link !== 'online') this.trouble.textContent = TROUBLE[link];
  }

  setUnread(count: number): void {
    this.read.firstChild!.textContent = count ? `Nowe zwoje: ${count}` : 'Rozmowa i zwoje';
    this.read.classList.toggle('fresh', count > 0);
  }

  setParty(actors: Actor[]): void {
    let number = 0;
    this.party.replaceChildren(...actors.map((actor) => {
      const image = el('img');
      image.src = this.portrait(actor);
      image.alt = '';
      const key = actor.role === 'resident' ? el('kbd', '', String(++number)) : '';
      const face = button('', null, () => this.actions.talkTo(actor.id), 'face');
      face.title = actor.description;
      face.replaceChildren(image, el('span', 'text', el('strong', '', actor.name), el('small', '', statusOf(actor))), key);
      const row = el('li', `${actor.role} ${actor.status}`, face);
      row.style.setProperty('--banner', BANNERS[actor.color % BANNERS.length]!);
      if (actor.role !== 'companion' && actor.status !== 'idle') {
        const dismiss = button('✕', null, () => this.actions.dismiss(actor.id), 'dismiss');
        dismiss.ariaLabel = dismiss.title = `Odeślij: ${actor.name}`;
        row.append(dismiss);
      }
      return row;
    }));
  }
}

function statusOf(actor: Actor): string {
  switch (actor.status) {
    case 'idle': return actor.role === 'companion' ? 'przy Tobie' : 'wolny';
    case 'waiting': return 'czeka na Ciebie';
    case 'thinking': return 'rozmyśla';
    case 'working': return actor.location === 'player' ? 'pracuje' : LOCATION_LABEL[actor.location];
  }
}
