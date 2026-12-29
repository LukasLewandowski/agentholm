import { locale, tr } from '../../../shared/lang.ts';
import type { Changes, FileChange, Lore, Mode, Quest } from '../../shared/protocol.ts';
import { MODE_LABEL } from '../../shared/protocol.ts';
import type { Forms } from '../../shared/rpg.ts';
import { bannerOf } from '../state.ts';
import { button, clock, el, keyed, plural, select, write } from './dom.ts';
import { effortTag, showEffort } from './effort.ts';
import { icon } from './icon.ts';
import { markdown } from './markdown.ts';
import { type Scroll, type Talk, isScroll } from './talk.ts';

export type View = 'talk' | 'goals' | 'changes' | number;

export interface ReaderActions {
  seen: (quest: string, ids: number[]) => void;
  changes: (quest: string) => Promise<Changes>;
  lore: (quest: string) => Promise<Lore>;
  tune: (quest: string, patch: { model?: string; mode?: Mode }) => void;
  rename: (quest: string, title: string) => void;
  interrupt: () => void;
  finish: () => void;
}

const STATE_LABEL: Record<FileChange['state'], string> = { new: tr('nowy', 'new'), edited: tr('zmieniony', 'edited'), deleted: tr('usunięty', 'deleted'), renamed: tr('przeniesiony', 'renamed') };
const FILES: Forms = [['plik', 'pliki', 'plików'], ['file', 'files']];
/** Dłuższy diff i tak czyta się w edytorze, a tysiące węzłów dusiłyby stronę. */
const MAX_LINES = 1500;

/** Panel do czytania i prowadzenia jednej wyprawy: rozmowa, zwoje, cele i zmiany w plikach. */
export class Reader {
  readonly root = el('aside', 'reader');
  /** Woła się, gdy panel się otwiera albo zamyka. */
  onToggle = () => {};
  view: View = 'talk';
  private quest: Quest | null = null;
  private talk: Talk | null = null;
  private title = el('h2');
  private place = el('p', 'place');
  private memory = el('span', 'memory', el('i'), el('small'));
  private effort = effortTag();
  private model: HTMLSelectElement;
  private mode: HTMLSelectElement;
  private stop: HTMLButtonElement;
  private tabs: Record<Exclude<View, number>, HTMLButtonElement>;
  /** Modele zna dopiero działające Claude Code. Lista jest wspólna dla wszystkich wypraw. */
  private models: Lore['models'] | null = null;
  private asking = false;
  private list = el('div', 'list');
  private page = el('div', 'page');
  private actions: ReaderActions;

  constructor(actions: ReaderActions) {
    this.actions = actions;
    this.root.hidden = true;
    this.root.setAttribute('aria-label', tr('Wyprawa', 'Quest'));
    this.page.tabIndex = -1;
    this.model = select('Model', [], '', (model) => this.quest && actions.tune(this.quest.id, { model }));
    // Śpiącej wyprawy nie budzimy dla samej listy, dopóki ktoś po nią nie sięgnie.
    this.model.addEventListener('focus', () => void this.learnModels());
    this.mode = select(tr('Kiedy pyta o zgodę', 'When it asks for approval'), Object.entries(MODE_LABEL) as [Mode, string][], 'default', (mode) => this.quest && actions.tune(this.quest.id, { mode }));
    this.stop = button(tr('Przerwij', 'Interrupt'), 'P', actions.interrupt, 'no');
    const rename = button('', null, () => this.rename(), 'bare');
    rename.ariaLabel = rename.title = tr('Zmień nazwę wyprawy', 'Rename the quest');
    rename.append(icon('pen'));
    this.tabs = {
      talk: button(tr('Rozmowa', 'Conversation'), null, () => this.open('talk')), goals: button(tr('Cele', 'Goals'), null, () => this.open('goals')), changes: button(tr('Zmiany', 'Changes'), 'G', () => this.open('changes')),
    };
    this.root.append(
      el('header', 'about', el('div', 'name', this.title, rename), this.place,
        el('div', 'knobs', this.model, this.effort, this.mode, this.memory),
        el('div', 'actions', this.stop, button(tr('Zakończ wyprawę', 'Finish the quest'), null, actions.finish), button(tr('Zamknij', 'Close'), 'Esc', () => this.close(), 'close'))),
      el('nav', 'scrolls', ...Object.values(this.tabs), this.list), this.page,
    );
    this.list.setAttribute('aria-label', tr('Zwoje', 'Scrolls'));
    this.page.dataset.waiting = tr('Otwieram rozmowę…', 'Opening the conversation…');
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Pokazuje inną wyprawę. Rozmowa może dojść chwilę później, gdy serwer ją wczyta. */
  show(quest: Quest | null, talk: Talk | null): void {
    const changed = quest?.id !== this.quest?.id;
    this.quest = quest;
    if (talk !== this.talk || changed) {
      this.talk = talk;
      if (talk) talk.around = (change) => this.keepAtBottom(change);
      if (typeof this.view === 'number' && !talk?.get(this.view)) this.view = 'talk';
      this.draw();
    }
    this.update();
  }

  /** Świeży stan wyprawy: nagłówek, liczniki i lista zwojów. */
  update(): void {
    const { quest, talk } = this;
    if (!quest || !this.isOpen) return;
    this.root.style.setProperty('--banner', bannerOf(quest));
    if (this.title.isConnected) write(this.title, quest.title);
    const where = `${quest.path}${quest.branch ? ` · ${quest.branch}` : ''}${quest.worktree ? ' (worktree)' : ''}`;
    write(this.place, where);
    this.stop.hidden = quest.state !== 'busy';
    this.drawModels();
    if (quest.state !== 'asleep') void this.learnModels();
    if (this.mode.value !== quest.mode) this.mode.value = quest.mode;
    showEffort(this.effort, quest);
    const { context, cost } = quest;
    this.memory.hidden = !context;
    if (context) {
      const used = Math.round((context.used / context.max) * 100);
      (this.memory.firstElementChild as HTMLElement).style.setProperty('--used', `${used}%`);
      write(this.memory.lastElementChild!, `${tr('pamięć', 'memory')} ${used}%${cost ? `, ${cost.toLocaleString(locale(), { style: 'currency', currency: 'USD' })}` : ''}`);
      const [taken, room] = [context.used, context.max].map((n) => n.toLocaleString(locale()));
      this.memory.title = tr(`Rozmowa zajmuje ${taken} z ${room} tokenów. Komenda /compact ją skróci. Koszt liczony jest według cennika API.`, `The conversation takes ${taken} of ${room} tokens. The /compact command shortens it. The cost follows the API price list.`);
    }
    const done = quest.objectives.filter((o) => o.status === 'completed').length;
    write(this.tabs.goals.firstChild as unknown as Element, quest.objectives.length ? tr(`Cele ${done}/${quest.objectives.length}`, `Goals ${done}/${quest.objectives.length}`) : tr('Cele', 'Goals'));
    for (const [view, tab] of Object.entries(this.tabs)) tab.classList.toggle('current', view === this.view);
    keyed(this.list, talk?.scrolls() ?? [], (s) => String(s.id), (scroll) => {
      const node = button('', null, () => this.open(scroll.id));
      node.replaceChildren(el('strong', '', titleOf(scroll)), el('small', '', `${authorOf(scroll)}, ${clock(scroll.at)}`));
      return node;
    }, (node, scroll) => {
      node.className = [scroll.id === this.view && 'current', quest.unread.includes(scroll.id) && 'unread'].filter(Boolean).join(' ');
    });
    if (this.view === 'goals') this.drawGoals();
    const read = quest.unread.filter((id) => id === this.view || (this.view === 'talk' && talk?.get(id)?.type === 'say'));
    // Karta w tle niczego nie czyta, choćby panel był otwarty.
    if (read.length && document.visibilityState === 'visible') this.actions.seen(quest.id, read);
  }

  /** Najnowszy nieprzeczytany zwój, a gdy go nie ma, rozmowa. */
  openLatest(): void {
    this.open(this.quest?.unread.at(-1) ?? 'talk');
  }

  open(view: View): void {
    if (!this.quest) return;
    this.view = view;
    const opening = this.root.hidden;
    this.root.hidden = false;
    this.draw();
    this.update();
    this.page.focus({ preventScroll: true });
    if (opening) this.onToggle();
  }

  close(): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.onToggle();
  }

  private draw(): void {
    const { view, talk, page } = this;
    page.classList.toggle('waiting', !talk);
    if (typeof view === 'number') {
      const scroll = talk?.get(view);
      if (!isScroll(scroll)) return;
      page.replaceChildren(el('article', 'parchment', el('header', '', el('h2', '', scroll.type === 'report' ? scroll.title : tr('Odpowiedź', 'Answer')), el('p', '', `${authorOf(scroll)}, ${clock(scroll.at)}`)), el('div', 'prose', markdown(scroll.text))));
      page.scrollTop = 0;
    } else if (view === 'talk') {
      page.replaceChildren(...(talk ? [talk.root] : []));
      page.scrollTop = page.scrollHeight;
    } else if (view === 'goals') {
      this.drawGoals();
    } else {
      void this.drawChanges();
    }
  }

  private drawGoals(): void {
    const { objectives } = this.quest!;
    const list = el('ul', 'goals', ...objectives.map(({ text, status }) => el('li', status, text)));
    this.page.replaceChildren(objectives.length ? list : el('p', 'empty', tr('Przy większych zadaniach Claude sam rozpisuje cele i odhacza je po kolei. Pojawią się tutaj.', 'For bigger tasks Claude writes down goals and ticks them off one by one. They will appear here.')));
  }

  private async drawChanges(): Promise<void> {
    const { page } = this;
    const quest = this.quest!;
    if (!page.querySelector('.changes')) page.replaceChildren(el('p', 'empty', tr('Zaglądam do repozytorium…', 'Looking into the repository…')));
    // Po każdej nowinie z serwera wyprawa jest nowym obiektem, więc poznajemy ją po numerze.
    const still = () => this.quest?.id === quest.id && this.view === 'changes';
    try {
      const { base, commits, files, hidden } = await this.actions.changes(quest.id);
      if (!still()) return;
      const total = files.reduce((sum, f) => [sum[0]! + f.added, sum[1]! + f.removed], [0, 0]);
      const node = el('div', 'changes',
        el('div', 'summary', el('p', '', files.length ? `${plural(files.length + hidden, ...FILES)} ${base}${hidden ? '.' : ', '}` : `${tr('Bez zmian', 'No changes')} ${base}.`, // Suma linii bez pominiętych plików byłaby nieprawdziwa.
          ...(files.length && !hidden ? [el('b', 'plus', `+${total[0]}`), ' ', el('b', 'minus', `−${total[1]}`)] : [])), button(tr('Odśwież', 'Refresh'), null, () => void this.drawChanges())),
        ...(commits.length ? [el('ul', 'commits', ...commits.map((c) => el('li', '', el('code', '', c.hash), ` ${c.subject}`)))] : []),
        ...files.map((file) => fileNode(file, files.length <= 3)));
      if (hidden) node.append(el('p', 'empty', `${tr('Pominięto', 'Left out')} ${plural(hidden, ...FILES)}, ${tr('bo zmian jest za dużo na jeden ekran', 'because there are too many changes for one screen')}.`));
      page.replaceChildren(node);
    } catch (error) {
      if (still()) page.replaceChildren(el('p', 'empty', tr(`Nie widzę zmian: ${(error as Error).message}`, `Cannot see the changes: ${(error as Error).message}`)));
    }
  }

  private async learnModels(): Promise<void> {
    if (!this.quest || this.models || this.asking) return;
    this.asking = true;
    this.models = await this.actions.lore(this.quest.id).then((lore) => lore.models, () => null);
    this.asking = false;
    this.drawModels();
  }

  private drawModels(): void {
    const { quest, model } = this;
    const models = this.models ?? [];
    if (!quest) return;
    // Podmiana pozycji zamyka rozwiniętą listę, więc robimy to tylko wtedy, gdy coś się zmieniło.
    const shown = `${quest.model} ${models.length}`;
    if (model.dataset.shown === shown) return;
    model.dataset.shown = shown;
    // Claude Code podaje pełną nazwę modelu, a na liście jest skrót, który do niej prowadzi.
    const current = models.find((m) => m.value === quest.model) ?? models.find((m) => m.id === quest.model && m.value !== 'default');
    const options = models.map((m) => Object.assign(new Option(m.name, m.value), { title: m.description }));
    if (!quest.model) options.unshift(new Option(tr('Model z Twoich ustawień', 'Model from your settings'), ''));
    else if (!current) options.unshift(new Option(quest.model, quest.model));
    model.replaceChildren(...options);
    model.value = current?.value ?? quest.model ?? '';
  }

  private rename(): void {
    const quest = this.quest!;
    const input = el('input', 'reply');
    input.value = quest.title;
    input.maxLength = 200;
    input.setAttribute('aria-label', tr('Nazwa wyprawy', 'Quest name'));
    let done = false;
    // Zabranie pola ze strony samo wywołuje jego blur, więc drugie wołanie przychodzi w środku pierwszego.
    const finish = (save: boolean) => {
      if (done) return;
      done = true;
      const title = input.value.trim();
      input.replaceWith(this.title);
      if (save && title && title !== quest.title) this.actions.rename(quest.id, title);
    };
    input.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.stopPropagation();
      finish(e.key === 'Enter');
    };
    input.onblur = () => finish(true);
    this.title.replaceWith(input);
    input.select();
  }

  /** Nowe słowa przewijają rozmowę tylko wtedy, gdy czytasz jej koniec. */
  private keepAtBottom(change: () => void): void {
    const { page } = this;
    const follow = this.isOpen && this.view === 'talk' && page.scrollHeight - page.scrollTop - page.clientHeight < 80;
    change();
    if (follow) page.scrollTop = page.scrollHeight;
  }
}

function fileNode(file: FileChange, open: boolean): HTMLElement {
  const node = el('details', 'file-change', el('summary', '', el('code', '', file.path), el('small', '', STATE_LABEL[file.state]), el('b', 'plus', `+${file.added}`), el('b', 'minus', `−${file.removed}`)));
  // Linie powstają dopiero po rozwinięciu.
  node.ontoggle = () => {
    if (!node.open || node.children.length > 1) return;
    const lines = file.patch.split('\n');
    node.append(el('div', 'diff', ...lines.slice(0, MAX_LINES).map((line) => {
      const kind = line.startsWith('@@') ? 'gap' : line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : 'same';
      return el('div', kind, el('span', 'line', line || ' '));
    })));
    if (lines.length > MAX_LINES) node.append(el('p', 'empty', `${tr('Jeszcze', 'Another')} ${plural(lines.length - MAX_LINES, ['linia', 'linie', 'linii'], ['line', 'lines'])}.`));
  };
  node.open = open;
  return node;
}

const authorOf = (scroll: Scroll) => (scroll.type === 'report' ? scroll.who : 'Claude');
const titleOf = (scroll: Scroll) => (scroll.type === 'report' ? scroll.title
  : scroll.text.split('\n').map((l) => l.replace(/^[#>*\-\s]+/, '').replace(/[*_`]/g, '').trim()).find(Boolean)?.slice(0, 80) ?? tr('Odpowiedź', 'Answer'));
