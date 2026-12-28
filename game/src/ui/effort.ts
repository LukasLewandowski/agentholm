import type { Quest } from '../../shared/protocol.ts';
import { el, write } from './dom.ts';

/** Znacznik z poziomem effort, który naprawdę obowiązuje w rozmowie. */
export function effortTag(): HTMLElement {
  const tag = el('span', 'effort');
  tag.title = 'Z takim poziomem effort ruszy następny prompt. Zmienisz go komendą /effort.';
  return tag;
}

export function showEffort(tag: HTMLElement, { effort }: Quest): void {
  tag.hidden = !effort;
  write(tag, effort ? `effort: ${effort}` : '');
}
