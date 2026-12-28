import { locale, tr } from '../../../shared/lang.ts';
import { type LocationId, placeName } from '../../../shared/protocol.ts';
import { DEEDS, type DeedKind, type Hero, RARITY_LABEL, RELICS, SLOT_LABEL, type Slot, TALENTS, type TalentId, WORKS, canLearn, doneAt, growthOf, levelOf, rankOf, talentPoints } from '../../shared/rpg.ts';
import { button, el, modal, plural } from './dom.ts';

export interface SheetActions {
  learn: (talent: TalentId) => void;
  wear: (slot: Slot, relic: string | null) => void;
}

const TALLY: [DeedKind[], string][] = [[['quest'], tr('wyprawy', 'quests')], [['commit'], tr('commity', 'commits')], [['pr'], tr('pull requesty', 'pull requests')], [['tests', 'mended'], tr('zielone testy', 'green tests')], [['objective'], tr('cele', 'goals')]];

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
    this.root = modal('sheet', tr('Karta postaci', 'Character sheet'), this.body);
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
      el('header', 'bearer', face, el('div', '', el('h2', '', rankOf(level)), el('p', '', tr(`Poziom ${level}, ${into} z ${needed} do następnego`, `Level ${level}, ${into} of ${needed} to the next`)), bar),
        el('ul', 'tally', ...TALLY.map(([kinds, label]) => el('li', '', el('b', '', String(kinds.reduce((sum, kind) => sum + hero.tally[kind], 0))), ` ${label}`)), el('li', '', el('b', '', String(hero.wave)), tr(' najwyższa fala', ' highest wave'))),
        button(tr('Zamknij', 'Close'), 'Esc', () => this.root.close(), 'close')),
      this.talents(hero), this.relics(hero), this.camp(hero), this.chronicle(hero),
    );
    this.body.scrollTop = scroll;
    if (focused) this.body.querySelector<HTMLElement>(`[data-act="${focused}"]`)?.focus();
  }

  private talents(hero: Hero): HTMLElement {
    const points = talentPoints(hero);
    return el('section', 'talents', el('h3', '', tr('Talenty ', 'Talents '), el('small', '', points > 0 ? `${tr('do rozdania:', 'to spend:')} ${plural(points, ['punkt', 'punkty', 'punktów'], ['point', 'points'])}` : tr('punkt dostajesz za każdy poziom', 'one point for every level'))),
      el('p', 'note', tr('Działają na arenie. Agentów nie przyspieszą, ale pomogą Ci umilić czekanie.', 'They work in the arena. They will not speed up your agents, but they make the wait more fun.')),
      el('div', 'cards', ...(Object.entries(TALENTS) as [TalentId, (typeof TALENTS)[TalentId]][]).map(([id, talent]) => {
        const rank = hero.talents[id] ?? 0;
        const early = levelOf(hero.xp).level < talent.from;
        const node = button('', null, () => this.actions.learn(id), `card${rank ? ' owned' : ''}`);
        node.dataset.act = id;
        node.disabled = !canLearn(hero, id);
        node.replaceChildren(el('strong', '', talent.name), el('span', 'pips', ...Array.from({ length: talent.max }, (_, i) => el('i', i < rank ? 'on' : ''))), el('small', '', early ? tr(`Od poziomu ${talent.from}. ${talent.text}`, `From level ${talent.from}. ${talent.text}`) : talent.text));
        return node;
      })));
  }

  private relics(hero: Hero): HTMLElement {
    const owned = hero.relics.filter((id) => RELICS[id]);
    const total = Object.keys(RELICS).length;
    return el('section', 'relics', el('h3', '', tr('Relikty ', 'Relics '), el('small', '', tr(`${owned.length} z ${total}`, `${owned.length} of ${total}`))),
      owned.length ? el('div', 'cards', ...owned.map((id) => {
        const relic = RELICS[id]!;
        const worn = hero.worn[relic.slot] === id;
        const node = button('', null, () => this.actions.wear(relic.slot, worn ? null : id), `card ${relic.rarity}${worn ? ' owned' : ''}`);
        node.dataset.act = id;
        node.setAttribute('aria-pressed', String(worn));
        node.style.setProperty('--relic', relic.color);
        node.replaceChildren(el('strong', '', relic.name), el('small', 'kind', `${SLOT_LABEL[relic.slot]}, ${RARITY_LABEL[relic.rarity]}${worn ? tr(', założone', ', worn') : ''}`), el('small', '', relic.text));
        return node;
      })) : el('p', 'note', tr('Relikt czeka na końcu każdej ukończonej wyprawy. Im więcej w niej commitów, naprawionych testów i pull requestów, tym rzadszy.', 'A relic waits at the end of every finished quest. The more commits, fixed tests and pull requests in it, the rarer the relic.')));
  }

  private camp(hero: Hero): HTMLElement {
    const stages = growthOf(hero);
    return el('section', 'camp', el('h3', '', tr('Obóz ', 'Encampment '), el('small', '', tr('rośnie z tego, co w nim zrobiono', 'grows from the work done in it'))),
      el('ul', '', ...(Object.keys(WORKS) as LocationId[]).map((id) => {
        const { steps, unit, gains } = WORKS[id];
        const stage = stages[id];
        const next = steps[stage];
        return el('li', '', el('strong', '', placeName(id)), el('span', 'pips', ...steps.map((_, i) => el('i', i < stage ? 'on' : ''))),
          el('small', '', next ? `${tr('Jeszcze', 'Another')} ${plural(next - doneAt(hero, id), ...unit)}: ${gains[stage]}.` : tr('W pełnym blasku.', 'In full splendour.')));
      })));
  }

  private chronicle(hero: Hero): HTMLElement {
    const days = new Map<string, HTMLElement[]>();
    for (const { kind, text, project, xp, at } of hero.chronicle.toReversed()) {
      const day = new Date(at).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
      days.set(day, [...(days.get(day) ?? []), el('li', kind, el('b', '', `+${xp}`), el('span', '', `${DEEDS[kind].label}: ${text}`), el('small', '', project))]);
    }
    return el('section', 'chronicle', el('h3', '', tr('Kronika ', 'Chronicle '), el('small', '', tr('co naprawdę zrobiono', 'what was really done'))),
      ...(days.size ? [...days].flatMap(([day, rows]) => [el('h4', '', day), el('ul', '', ...rows)]) : [el('p', 'note', tr('Pierwszy wpis pojawi się po pierwszym commicie, zielonych testach albo osiągniętym celu.', 'The first entry appears after your first commit, green tests or reached goal.'))]));
  }

  refresh(hero: Hero): void {
    if (this.root.open && hero !== this.hero) this.update(hero);
  }
}
