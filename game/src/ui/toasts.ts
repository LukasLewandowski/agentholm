import { tr } from '../../../shared/lang.ts';
import type { Deed } from '../../shared/protocol.ts';
import { DEEDS, RARITY_LABEL, RELICS, SLOT_LABEL, rankOf } from '../../shared/rpg.ts';
import { button, el, modal } from './dom.ts';

const STAY_MS = 5200;

/** Krótkie wieści nad sceną: czyny, awanse i kłopoty. Same znikają. */
export class Toasts {
  readonly root = el('div', 'toasts');

  constructor() {
    this.root.setAttribute('role', 'status');
  }

  deed(deed: Deed): void {
    this.push(el('p', 'toast gold', el('b', '', `+${deed.xp}`), el('span', '', `${DEEDS[deed.kind].label}: ${deed.text}`), el('small', '', deed.project)));
  }

  level(level: number): void {
    const banner = el('div', 'toast ascend', el('small', '', tr('Awans', 'Level up')), el('strong', '', tr(`Poziom ${level}`, `Level ${level}`)), el('span', '', tr(`${rankOf(level)}. Masz punkt talentu do rozdania.`, `${rankOf(level)}. You have a talent point to spend.`)), el('kbd', '', 'C'));
    this.push(banner, 7500);
  }

  growth(place: string, gain: string): void {
    this.push(el('p', 'toast gold', el('b', '', tr('Obóz rośnie', 'The encampment grows')), el('span', '', `${place}: ${gain}`)), 6500);
  }

  news(text: string): void {
    this.push(el('p', 'toast', text));
  }

  trouble(text: string): void {
    this.push(el('p', 'toast bad', text), 9000);
  }

  private push(node: HTMLElement, stay = STAY_MS): void {
    this.root.append(node);
    while (this.root.children.length > 5) this.root.firstElementChild!.remove();
    setTimeout(() => node.classList.add('gone'), stay);
    setTimeout(() => node.remove(), stay + 500);
  }
}

/** Skrzynia po ukończonej wyprawie. */
export function showReward(relicId: string, wear: () => void): void {
  const relic = RELICS[relicId]!;
  const dialog = modal(`reward ${relic.rarity}`, tr('Nagroda', 'Reward'), el('small', '', tr(`Relikt ${RARITY_LABEL[relic.rarity]}, ${SLOT_LABEL[relic.slot].toLowerCase()}`, `${SLOT_LABEL[relic.slot]}, ${RARITY_LABEL[relic.rarity]} relic`)), el('div', 'gem'), el('h2', '', relic.name), el('p', '', relic.text),
    el('div', 'actions', button(tr('Załóż', 'Put it on'), null, () => { wear(); dialog.close(); }, 'yes'), button(tr('Do skarbca', 'To the vault'), 'Esc', () => dialog.close())));
  dialog.style.setProperty('--relic', relic.color);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}
