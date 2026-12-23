import { LOCATION_LABEL, type LocationId } from '../../../shared/protocol.ts';
import { DEEDS, type DeedKind, type Hero, RARITY_LABEL, RELICS, SLOT_LABEL, type Slot, TALENTS, type TalentId, WORKS, canLearn, doneAt, growthOf, levelOf, rankOf, talentPoints } from '../../shared/rpg.ts';
import { button, el, modal, plural } from './dom.ts';

export interface SheetActions {
  learn: (talent: TalentId) => void;
  wear: (slot: Slot, relic: string | null) => void;
}

const TALLY: [DeedKind[], string][] = [[['quest'], 'wyprawy'], [['commit'], 'commity'], [['pr'], 'pull requesty'], [['tests', 'mended'], 'zielone testy'], [['objective'], 'cele']];

/** Karta postaci: talenty, relikty i kronika, czyli dziennik tego, co naprawdę zrobiono. */
export class Sheet {
  readonly root: HTMLDialogElement;
  private body = el('div', 'sheet-body');
  private hero: Hero | null = null;
  private face: () => string;
  private actions: SheetActions;

  constructor(face: () => string, actions: SheetActions) {
    this.face = face;
    this.actions = actions;
    this.root = modal('sheet', 'Karta postaci', this.body);
  }

  /** `section`: od którego działu zacząć. */
  open(hero: Hero, section: 'talents' | 'relics' | 'chronicle' | null = null): void {
    this.update(hero);
    if (!this.root.open) this.root.showModal();
    this.body.scrollTop = 0;
    if (section) this.body.querySelector(`.${section}`)?.scrollIntoView();
  }

  update(hero: Hero): void {
    this.hero = hero;
    const { level, into, needed } = levelOf(hero.xp);
    const face = el('img');
    face.src = this.face();
    face.alt = '';
    const bar = el('span', 'xp', el('i'));
    (bar.firstElementChild as HTMLElement).style.width = `${(into / needed) * 100}%`;
    const focused = (document.activeElement as HTMLElement | null)?.dataset.act;
    const scroll = this.body.scrollTop;
    this.body.replaceChildren(
      el('header', 'bearer', face, el('div', '', el('h2', '', rankOf(level)), el('p', '', `Poziom ${level}, ${into} z ${needed} do następnego`), bar),
        el('ul', 'tally', ...TALLY.map(([kinds, label]) => el('li', '', el('b', '', String(kinds.reduce((sum, kind) => sum + hero.tally[kind], 0))), ` ${label}`)), el('li', '', el('b', '', String(hero.wave)), ' najwyższa fala')),
        button('Zamknij', 'Esc', () => this.root.close(), 'close')),
      this.talents(hero), this.relics(hero), this.camp(hero), this.chronicle(hero),
    );
    this.body.scrollTop = scroll;
    if (focused) this.body.querySelector<HTMLElement>(`[data-act="${focused}"]`)?.focus();
  }

  private talents(hero: Hero): HTMLElement {
    const points = talentPoints(hero);
    return el('section', 'talents', el('h3', '', 'Talenty ', el('small', '', points > 0 ? `do rozdania: ${plural(points, 'punkt', 'punkty', 'punktów')}` : 'punkt dostajesz za każdy poziom')),
      el('p', 'note', 'Działają na arenie. Agentów nie przyspieszą, ale pomogą Ci umilić czekanie.'),
      el('div', 'cards', ...(Object.entries(TALENTS) as [TalentId, (typeof TALENTS)[TalentId]][]).map(([id, talent]) => {
        const rank = hero.talents[id] ?? 0;
        const early = levelOf(hero.xp).level < talent.from;
        const node = button('', null, () => this.actions.learn(id), `card${rank ? ' owned' : ''}`);
        node.dataset.act = id;
        node.disabled = !canLearn(hero, id);
        node.replaceChildren(el('strong', '', talent.name), el('span', 'pips', ...Array.from({ length: talent.max }, (_, i) => el('i', i < rank ? 'on' : ''))), el('small', '', early ? `Od poziomu ${talent.from}. ${talent.text}` : talent.text));
        return node;
      })));
  }

  private relics(hero: Hero): HTMLElement {
    const owned = hero.relics.filter((id) => RELICS[id]);
    const total = Object.keys(RELICS).length;
    return el('section', 'relics', el('h3', '', 'Relikty ', el('small', '', `${owned.length} z ${total}`)),
      owned.length ? el('div', 'cards', ...owned.map((id) => {
        const relic = RELICS[id]!;
        const worn = hero.worn[relic.slot] === id;
        const node = button('', null, () => this.actions.wear(relic.slot, worn ? null : id), `card ${relic.rarity}${worn ? ' owned' : ''}`);
        node.dataset.act = id;
        node.setAttribute('aria-pressed', String(worn));
        node.style.setProperty('--relic', relic.color);
        node.replaceChildren(el('strong', '', relic.name), el('small', 'kind', `${SLOT_LABEL[relic.slot]}, ${RARITY_LABEL[relic.rarity]}${worn ? ', założone' : ''}`), el('small', '', relic.text));
        return node;
      })) : el('p', 'note', 'Relikt czeka na końcu każdej ukończonej wyprawy. Im więcej w niej commitów, naprawionych testów i pull requestów, tym rzadszy.'));
  }

  private camp(hero: Hero): HTMLElement {
    const stages = growthOf(hero);
    return el('section', 'camp', el('h3', '', 'Obóz ', el('small', '', 'rośnie z tego, co w nim zrobiono')),
      el('ul', '', ...(Object.keys(WORKS) as LocationId[]).map((id) => {
        const { steps, unit, gains } = WORKS[id];
        const stage = stages[id];
        const next = steps[stage];
        return el('li', '', el('strong', '', LOCATION_LABEL[id]), el('span', 'pips', ...steps.map((_, i) => el('i', i < stage ? 'on' : ''))),
          el('small', '', next ? `Jeszcze ${plural(next - doneAt(hero, id), ...unit)}: ${gains[stage]}.` : 'W pełnym blasku.'));
      })));
  }

  private chronicle(hero: Hero): HTMLElement {
    const days = new Map<string, HTMLElement[]>();
    for (const { kind, text, project, xp, at } of hero.chronicle.toReversed()) {
      const day = new Date(at).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
      days.set(day, [...(days.get(day) ?? []), el('li', kind, el('b', '', `+${xp}`), el('span', '', `${DEEDS[kind].label}: ${text}`), el('small', '', project))]);
    }
    return el('section', 'chronicle', el('h3', '', 'Kronika ', el('small', '', 'co naprawdę zrobiono')),
      ...(days.size ? [...days].flatMap(([day, rows]) => [el('h4', '', day), el('ul', '', ...rows)]) : [el('p', 'note', 'Pierwszy wpis pojawi się po pierwszym commicie, zielonych testach albo osiągniętym celu.')]));
  }

  refresh(hero: Hero): void {
    if (this.root.open && hero !== this.hero) this.update(hero);
  }
}
