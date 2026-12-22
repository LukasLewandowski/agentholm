import type { Entry } from '../../shared/protocol.ts';
import { button, el } from './dom.ts';
import { markdown } from './markdown.ts';
import { renderPreview } from './preview.ts';

type Scroll = Extract<Entry, { type: 'say' | 'report' }>;

const isScroll = (entry: Entry): entry is Scroll => entry.type === 'report' || (entry.type === 'say' && entry.final);
const clock = (at: number) => new Date(at).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });

/** Panel do czytania: rozmowa na żywo i zwoje, czyli raporty subagentów oraz odpowiedzi towarzysza. */
export class Reader {
  readonly root = el('aside', 'reader');
  /** Woła się, gdy zmienia się panel albo liczba nieprzeczytanych. */
  onChange = () => {};
  private entries = new Map<number, Entry>();
  private nodes = new Map<number, HTMLElement>();
  private unread = new Set<number>();
  private selected: number | 'talk' = 'talk';
  private list = el('nav', 'scrolls');
  private page = el('div', 'page');
  private talk = el('div', 'talk');
  private stale = new Set<number>();

  constructor() {
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Rozmowa i zwoje');
    this.list.setAttribute('aria-label', 'Zwoje');
    this.page.tabIndex = -1;
    this.root.append(this.list, this.page, button('Zamknij', 'Esc', () => this.close(), 'close'));
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  get unreadCount(): number {
    return this.unread.size;
  }

  /** Kto przyniósł zwój, którego jeszcze nie czytałeś. */
  couriers(): Set<string> {
    return new Set([...this.unread].map((id) => this.entries.get(id)).filter((e) => e?.type === 'report').map((e) => (e as { actorId: string }).actorId));
  }

  reset(entries: Entry[]): void {
    this.entries = new Map(entries.map((e) => [e.id, e]));
    this.unread = new Set([...this.unread].filter((id) => this.entries.has(id)));
    this.nodes.clear();
    this.talk.replaceChildren(...entries.map((e) => this.nodeFor(e)));
    if (this.selected !== 'talk' && !this.entries.has(this.selected)) this.selected = 'talk';
    this.show();
  }

  upsert(entry: Entry): void {
    const known = this.entries.get(entry.id);
    this.entries.set(entry.id, entry);
    const fresh = isScroll(entry) && !(known && isScroll(known));
    if (fresh && !this.isReading(entry)) this.unread.add(entry.id);
    this.keepAtBottom(() => {
      const old = this.nodes.get(entry.id);
      const wasOpen = old instanceof HTMLDetailsElement && old.open;
      const node = this.nodeFor(entry);
      if (node instanceof HTMLDetailsElement && wasOpen) node.open = true;
      if (old) old.replaceWith(node);
      else this.talk.append(node);
    });
    if (fresh) this.drawList();
    this.onChange();
  }

  /** Słowa na żywo. Markdown składamy najwyżej raz na klatkę. */
  append(id: number, text: string): void {
    const entry = this.entries.get(id);
    if (entry?.type !== 'say') return;
    entry.text += text;
    if (this.stale.size === 0) requestAnimationFrame(() => this.flush());
    this.stale.add(id);
  }

  /** Najnowszy nieprzeczytany zwój, a gdy go nie ma, rozmowa. `from` zawęża do jednej postaci. */
  openLatest(from?: string): void {
    const waiting = [...this.unread].filter((id) => {
      const entry = this.entries.get(id);
      return from === undefined || (entry?.type === 'report' && entry.actorId === from);
    });
    this.open(waiting.at(-1) ?? 'talk');
  }

  open(selected: number | 'talk'): void {
    this.selected = selected;
    this.root.hidden = false;
    this.show();
    this.page.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.onChange();
  }

  private isReading(entry: Scroll): boolean {
    return this.isOpen && (this.selected === entry.id || (this.selected === 'talk' && entry.type === 'say'));
  }

  private show(): void {
    if (this.isOpen) for (const id of [...this.unread]) if (this.isReading(this.entries.get(id) as Scroll)) this.unread.delete(id);
    const entry = this.selected === 'talk' ? null : (this.entries.get(this.selected) as Scroll);
    if (entry) {
      this.page.replaceChildren(el('article', 'parchment',
        el('header', '', el('h2', '', entry.type === 'report' ? entry.title : 'Odpowiedź'), el('p', '', `${entry.type === 'report' ? entry.who : 'Claude'}, ${clock(entry.at)}`)),
        el('div', 'prose', markdown(entry.text))));
      this.page.scrollTop = 0;
    } else {
      this.page.replaceChildren(this.talk);
      this.page.scrollTop = this.page.scrollHeight;
    }
    this.drawList();
    this.onChange();
  }

  private drawList(): void {
    const talk = button('Rozmowa', null, () => this.open('talk'), this.selected === 'talk' ? 'current' : '');
    const scrolls = [...this.entries.values()].filter(isScroll).reverse().map((entry) => {
      const node = button('', null, () => this.open(entry.id), [this.selected === entry.id && 'current', this.unread.has(entry.id) && 'unread'].filter(Boolean).join(' '));
      node.replaceChildren(el('strong', '', entry.type === 'report' ? entry.title : firstLine(entry.text)), el('small', '', `${entry.type === 'report' ? entry.who : 'Claude'}, ${clock(entry.at)}`));
      return node;
    });
    this.list.replaceChildren(talk, ...scrolls);
  }

  private flush(): void {
    this.keepAtBottom(() => {
      for (const id of this.stale) {
        const entry = this.entries.get(id);
        if (entry?.type === 'say') this.nodes.get(id)?.replaceChildren(markdown(entry.text));
      }
    });
    this.stale.clear();
  }

  /** Nowe słowa przewijają rozmowę tylko wtedy, gdy czytasz jej koniec. */
  private keepAtBottom(change: () => void): void {
    const { page } = this;
    const follow = this.selected === 'talk' && page.scrollHeight - page.scrollTop - page.clientHeight < 80;
    change();
    if (follow) page.scrollTop = page.scrollHeight;
  }

  private nodeFor(entry: Entry): HTMLElement {
    const node = this.draw(entry);
    this.nodes.set(entry.id, node);
    return node;
  }

  private draw(entry: Entry): HTMLElement {
    switch (entry.type) {
      case 'prompt': return el('div', 'prompt', el('small', '', entry.to ? `Ty → ${entry.to}` : 'Ty'), el('p', '', entry.text));
      case 'say': return el('div', 'say prose', markdown(entry.text));
      case 'notice': return el('p', entry.urgent ? 'notice urgent' : 'notice', entry.text);
      case 'report': {
        const card = button('', null, () => this.open(entry.id), 'report');
        card.replaceChildren(el('strong', '', entry.title), el('small', '', `${entry.who} ${entry.ok ? 'przynosi zwój' : 'wraca bez wyniku'}. Otwórz`));
        return card;
      }
      case 'tool': {
        const summary = el('summary', '', el('b', '', entry.tool), entry.detail ? ` ${entry.detail}` : '');
        const node = el('details', `tool ${entry.state}`, summary);
        if (entry.preview && entry.preview.kind !== 'questions') node.append(renderPreview(entry.preview));
        if (entry.result) node.append(el('pre', 'result', entry.result));
        if (node.children.length === 1) node.classList.add('plain');
        return node;
      }
    }
  }
}

function firstLine(markdown: string): string {
  return markdown.split('\n').map((l) => l.replace(/^[#>*\-\s]+/, '').replace(/[*_`]/g, '').trim()).find(Boolean)?.slice(0, 80) ?? 'Odpowiedź';
}
