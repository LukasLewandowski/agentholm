import { lang, locale, tr } from '../../../shared/lang.ts';
import type { Forms } from '../../shared/rpg.ts';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** Przycisk z podpowiedzią klawisza. */
export function button(label: string, key: string | null, onClick: () => void, className = ''): HTMLButtonElement {
  const node = el('button', className, label);
  node.type = 'button';
  if (key) node.append(' ', el('kbd', '', key));
  node.onclick = onClick;
  return node;
}

/** Zmienia tekst tylko wtedy, gdy jest inny, żeby nie budzić przeglądarki bez potrzeby. */
export function write(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/**
 * Dopasowuje dzieci listy do danych, a istniejące węzły zostawia na miejscu.
 * Lista odświeża się kilka razy na sekundę, więc przycisk nie może znikać spod palca ani gubić fokusu.
 */
export function keyed<T, N extends HTMLElement>(parent: HTMLElement, items: readonly T[], key: (item: T) => string, create: (item: T) => N, update: (node: N, item: T, index: number) => void): void {
  const old = new Map([...parent.children].map((node) => [(node as HTMLElement).dataset.key, node as N]));
  items.forEach((item, i) => {
    const id = key(item);
    let node = old.get(id);
    old.delete(id);
    if (!node) {
      node = create(item);
      node.dataset.key = id;
    }
    if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null);
    update(node, item, i);
  });
  for (const node of old.values()) node.remove();
}

/** Okno na środku ekranu. Natywny <dialog> sam pilnuje fokusu, Esc i tego, co pod spodem. */
export function modal(className: string, label: string, ...children: (Node | string)[]): HTMLDialogElement {
  const dialog = el('dialog', className, ...children);
  dialog.setAttribute('aria-label', label);
  // Kliknięcie w tło, czyli w sam element dialog, a nie w jego zawartość.
  dialog.addEventListener('pointerdown', (e) => {
    const box = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)) dialog.close();
  });
  return dialog;
}

export const modalOpen = (): boolean => document.querySelector('dialog[open]') !== null;

export function select<T extends string>(label: string, options: [value: T, text: string][], value: T, onChange: (value: T) => void): HTMLSelectElement {
  const node = el('select', '', ...options.map(([v, text]) => new Option(text, v, false, v === value)));
  node.setAttribute('aria-label', label);
  node.onchange = () => onChange(node.value as T);
  return node;
}

export const clock = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

/** „przed chwilą”, „2 godz. temu”, „wczoraj” albo to samo po angielsku. */
export function ago(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 2) return tr('przed chwilą', 'just now');
  const words = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto', style: 'short' });
  if (minutes < 60) return words.format(-minutes, 'minute');
  if (minutes < 60 * 24) return words.format(-Math.round(minutes / 60), 'hour');
  return words.format(-Math.round(minutes / 1440), 'day');
}

/** Liczba z rzeczownikiem w dobrej formie. */
export function plural(count: number, ...[[one, few, many], [single, others]]: Forms): string {
  const [tens, units] = [count % 100, count % 10];
  const polish = count === 1 ? one : units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? few : many;
  return `${count} ${tr(polish, count === 1 ? single : others)}`;
}
