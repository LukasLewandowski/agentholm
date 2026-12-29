import { tr } from '../../../shared/lang.ts';
import { type Entry, MAX_ENTRIES } from '../../shared/protocol.ts';
import { DEEDS } from '../../shared/rpg.ts';
import { button, el } from './dom.ts';
import { markdown } from './markdown.ts';
import { renderPreview } from './preview.ts';

export type Scroll = Extract<Entry, { type: 'say' | 'report' }>;
export const isScroll = (entry: Entry | undefined): entry is Scroll => entry?.type === 'report' || (entry?.type === 'say' && entry.final);

/** Tyle razy na sekundę dokładamy słowa na żywo. Oko więcej nie potrzebuje, a Markdown kosztuje. */
const FLUSH_MS = 80;

/** Rozmowa jednej wyprawy jako gotowe węzły strony. */
export class Talk {
  readonly root = el('div', 'talk');
  /** Woła się tuż przed zmianą i tuż po niej, żeby panel mógł zostać na końcu rozmowy. */
  around: (change: () => void) => void = (change) => change();
  private entries = new Map<number, Entry>();
  private nodes = new Map<number, HTMLElement>();
  private live = new Map<number, LiveProse>();
  private flushing = false;
  private onOpen: (id: number) => void;
  private isUnread: (id: number) => boolean;

  constructor(entries: Entry[], onOpen: (id: number) => void, isUnread: (id: number) => boolean) {
    this.onOpen = onOpen;
    this.isUnread = isUnread;
    this.root.dataset.empty = tr('Tu pojawi się rozmowa. Naciśnij Enter i napisz, co robimy.', 'The conversation will appear here. Press Enter and write what we are doing.');
    for (const entry of entries) this.add(entry);
  }

  get(id: number): Entry | undefined {
    return this.entries.get(id);
  }

  /** Twoje wcześniejsze prompty, od najstarszego. */
  prompts(): string[] {
    return [...this.entries.values()].flatMap((entry) => (entry.type === 'prompt' && entry.text ? [entry.text] : []));
  }

  scrolls(): Scroll[] {
    return [...this.entries.values()].filter(isScroll).reverse();
  }

  upsert(entry: Entry): void {
    this.around(() => {
      this.live.delete(entry.id);
      const old = this.nodes.get(entry.id);
      if (!old) return this.add(entry);
      this.entries.set(entry.id, entry);
      const node = this.draw(entry);
      if (node instanceof HTMLDetailsElement && old instanceof HTMLDetailsElement) node.open = old.open;
      this.nodes.set(entry.id, node);
      old.replaceWith(node);
    });
  }

  /** Słowa na żywo. */
  append(id: number, text: string): void {
    const entry = this.entries.get(id);
    if (entry?.type !== 'say') return;
    entry.text += text;
    if (!this.live.has(id)) this.live.set(id, new LiveProse(this.nodes.get(id)!));
    if (this.flushing) return;
    this.flushing = true;
    setTimeout(() => {
      this.flushing = false;
      this.around(() => {
        for (const [key, prose] of this.live) prose.show((this.entries.get(key) as Scroll).text);
      });
    }, FLUSH_MS);
  }

  private add(entry: Entry): void {
    const node = this.draw(entry);
    this.entries.set(entry.id, entry);
    this.nodes.set(entry.id, node);
    this.root.append(node);
    if (this.entries.size <= MAX_ENTRIES) return;
    // Ta sama zasada co na serwerze: nieprzeczytany zwój czeka.
    const oldest = [...this.entries.keys()].find((id) => !this.isUnread(id))!;
    this.nodes.get(oldest)!.remove();
    this.nodes.delete(oldest);
    this.entries.delete(oldest);
  }

  private draw(entry: Entry): HTMLElement {
    switch (entry.type) {
      case 'prompt': {
        const who = `${entry.to ? tr(`Ty → ${entry.to}`, `You → ${entry.to}`) : tr('Ty', 'You')}${entry.images ? tr(`, obrazków: ${entry.images}`, `, images: ${entry.images}`) : ''}`;
        return el('div', 'prompt', el('small', '', who), el('p', '', entry.text));
      }
      case 'say': return el('div', 'say prose', markdown(entry.text));
      case 'notice': return el('p', entry.urgent ? 'notice urgent' : 'notice', entry.text);
      case 'deed': return el('p', 'deed', el('b', '', `+${entry.xp}`), ` ${DEEDS[entry.kind].label}`, el('small', '', entry.kind === 'quest' ? '' : entry.text));
      case 'report': {
        const card = button('', null, () => this.onOpen(entry.id), 'report');
        card.replaceChildren(el('strong', '', entry.title), el('small', '', `${entry.who} ${entry.ok ? tr('przynosi zwój', 'brings a scroll') : tr('wraca bez wyniku', 'returns empty-handed')}. ${tr('Otwórz', 'Open')}`));
        return card;
      }
      case 'tool': {
        const name = el('b', '', entry.tool);
        name.dataset.running = tr('trwa', 'running');
        const node = el('details', `tool ${entry.state}`, el('summary', '', name, entry.detail ? ` ${entry.detail}` : ''));
        if (entry.preview && entry.preview.kind !== 'questions') node.append(renderPreview(entry.preview));
        if (entry.result) node.append(el('pre', 'result', entry.result));
        if (node.children.length === 1) node.classList.add('plain');
        return node;
      }
    }
  }
}

/**
 * Tekst, który dopiero spływa. Gotowe akapity składamy raz, a w kółko tylko ostatni,
 * więc długa odpowiedź nie robi się tym wolniejsza, im jest dłuższa.
 */
class LiveProse {
  private settled = 0;
  private tail = el('div', 'tail');

  constructor(node: HTMLElement) {
    node.replaceChildren(this.tail);
  }

  show(text: string): void {
    const edge = this.settled + lastBreak(text.slice(this.settled));
    if (edge > this.settled) {
      this.tail.before(markdown(text.slice(this.settled, edge)));
      this.settled = edge;
    }
    this.tail.replaceChildren(markdown(text.slice(edge)));
  }
}

/** Koniec ostatniego zamkniętego akapitu. Pusta linia w bloku kodu, liście i tabeli niczego nie zamyka. */
export function lastBreak(text: string): number {
  let edge = 0;
  let at = 0;
  let fence: string | null = null;
  let blank = false;
  for (const line of text.split('\n')) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (blank && !fence && /^(?!\s|[-*+] |\d+[.)] )/.test(line) && line) edge = at;
    if (mark && (!fence || mark.startsWith(fence))) fence = fence ? null : mark;
    blank = line.trim() === '';
    at += line.length + 1;
  }
  return edge;
}
