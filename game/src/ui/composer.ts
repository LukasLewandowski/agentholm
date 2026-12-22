import { type Actor, COMPANION } from '../../shared/protocol.ts';
import { button, el } from './dom.ts';

/** Pole promptu. Domyślnie do towarzysza, a po podejściu do mieszkańca albo przez Tab do niego. */
export class Composer {
  readonly root = el('div', 'composer');
  private bar = button('Napisz do Claude’a', 'Enter', () => this.open());
  private box = el('div', 'box');
  private chip = el('button', 'chip');
  private input = el('textarea');
  private people: Actor[] = [];
  private to: string | null = null;
  private history: string[] = [];
  private back = 0;
  private send: (text: string, to: string | null) => boolean;

  constructor(send: (text: string, to: string | null) => boolean) {
    this.send = send;
    this.bar.className = 'bar';
    this.box.hidden = true;
    this.chip.type = 'button';
    this.chip.title = 'Zmień adresata (Tab)';
    this.chip.onclick = () => {
      this.turn(1);
      this.input.focus();
    };
    this.input.rows = 3;
    this.input.setAttribute('aria-label', 'Prompt');
    this.input.onkeydown = (e) => this.key(e);
    this.box.append(el('div', 'line', this.chip, el('small', '', 'Enter wysyła, Shift+Enter nowa linia, Tab zmienia adresata')), this.input);
    this.root.append(this.bar, this.box);
  }

  get isOpen(): boolean {
    return !this.box.hidden;
  }

  setPeople(actors: Actor[]): void {
    this.people = actors.filter((a) => a.role === 'resident');
    if (this.to && !this.people.some((p) => p.id === this.to)) this.address(null);
  }

  /** Bez argumentu zostaje poprzedni szkic i adresat. */
  open(to?: string | null): void {
    if (to !== undefined) this.address(to === COMPANION ? null : to);
    else this.address(this.to);
    this.box.hidden = false;
    this.bar.hidden = true;
    this.input.focus();
  }

  close(): void {
    this.box.hidden = true;
    this.bar.hidden = false;
    this.input.blur();
  }

  private address(to: string | null): void {
    this.to = to;
    const person = this.people.find((p) => p.id === to);
    this.chip.textContent = person ? person.name : 'Claude';
    this.input.placeholder = person ? `Zleć zadanie: ${person.description}` : 'Co robimy?';
  }

  private turn(step: number): void {
    const order = [null, ...this.people.map((p) => p.id)];
    this.address(order[(order.indexOf(this.to) + step + order.length) % order.length]!);
  }

  private key(e: KeyboardEvent): void {
    // Enter zatwierdza też słowo w edytorach IME i nie może wtedy wysyłać.
    if (e.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const text = this.input.value.trim();
      if (!text || !this.send(text, this.to)) return;
      this.history.push(text);
      this.back = 0;
      this.input.value = '';
      this.address(null);
      this.close();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      this.turn(e.shiftKey ? -1 : 1);
    } else if (e.key === 'ArrowUp' && (this.input.value === '' || this.back > 0) && this.back < this.history.length) {
      e.preventDefault();
      this.input.value = this.history.at(-++this.back)!;
    } else if (e.key === 'ArrowDown' && this.back > 0) {
      e.preventDefault();
      this.input.value = --this.back ? this.history.at(-this.back)! : '';
    }
  }
}
