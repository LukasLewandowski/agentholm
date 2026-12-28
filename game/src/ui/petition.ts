import { tr } from '../../../shared/lang.ts';
import type { Verdict } from '../../server/acts.ts';
import type { Petition, Question } from '../../shared/protocol.ts';
import { type State, bannerOf } from '../state.ts';
import { button, el, write } from './dom.ts';
import { renderPreview } from './preview.ts';

/** Tyle okno musi być na ekranie, zanim klawisz coś zatwierdzi. Chroni przed literą wpisywaną gdzie indziej. */
const ARM_MS = 500;

/** Jedna prośba naraz; reszta czeka w kolejce. Pierwsze są te z wyprawy, na którą patrzysz. */
export class Petitions {
  readonly root = el('section', 'petition');
  private current: Petition | null = null;
  private shownAt = 0;
  private more = el('span', 'more');
  private send: (id: string, verdict: Verdict) => void;
  private visit: (quest: string) => void;

  constructor(send: (id: string, verdict: Verdict) => void, visit: (quest: string) => void) {
    this.send = send;
    this.visit = visit;
    this.root.hidden = true;
    this.root.setAttribute('aria-live', 'polite');
  }

  update(state: State): void {
    const { petitions, active } = state;
    // Prośby, którą ktoś właśnie czyta, nie podmieniamy, dopóki sam nie przejdzie do innej wyprawy.
    const own = petitions.find((p) => p.quest === active);
    const shown = petitions.find((p) => p.id === this.current?.id);
    const next = shown && (shown.quest === active || !own) ? shown : own ?? petitions[0] ?? null;
    if (next?.id !== this.current?.id) this.show(next, state);
    write(this.more, petitions.length > 1 ? tr(`Czeka jeszcze: ${petitions.length - 1}`, `Waiting: ${petitions.length - 1} more`) : '');
  }

  /** Klawisze T i N. Zwraca true, gdy klawisz coś rozstrzygnął. */
  press(code: string): boolean {
    const petition = this.current;
    if (!petition || petition.preview.kind === 'questions' || performance.now() - this.shownAt < ARM_MS) return false;
    if (code === 'KeyT' && !petition.careful) this.send(petition.id, { decision: 'allow' });
    else if (code === 'KeyN') this.send(petition.id, { decision: 'deny', message: '' });
    else return false;
    return true;
  }

  private show(petition: Petition | null, state: State): void {
    this.current = petition;
    this.root.hidden = !petition;
    if (!petition) return this.root.replaceChildren();
    this.shownAt = performance.now();
    const { preview, id, who, tool } = petition;
    const quest = state.quests.get(petition.quest);
    if (quest) this.root.style.setProperty('--banner', bannerOf(quest));
    const origin = button(quest?.title ?? '', null, () => this.visit(petition.quest), 'origin');
    origin.title = quest ? tr(`Przejdź do wyprawy: ${quest.path}`, `Go to the quest: ${quest.path}`) : '';
    const { more } = this;
    if (preview.kind === 'questions') {
      this.root.replaceChildren(origin, el('header', '', el('h2', '', tr(`${who} pyta`, `${who} asks`)), more), this.form(id, preview.questions));
      return;
    }
    const reply = el('input', 'reply');
    reply.placeholder = tr('Dlaczego nie? Enter odmówi z tym powodem.', 'Why not? Enter denies with this reason.');
    reply.setAttribute('aria-label', tr('Powód odmowy', 'Reason for denying'));
    const deny = () => this.send(id, { decision: 'deny', message: reply.value });
    reply.onkeydown = (e) => { if (e.key === 'Enter' && reply.value.trim()) deny(); };
    const actions = el('div', 'actions',
      button(preview.kind === 'plan' ? tr('Przyjmij plan', 'Accept the plan') : tr('Pozwól', 'Allow'), petition.careful ? null : 'T', () => this.send(id, { decision: 'allow' }), 'yes'),
      button(tr('Odmów', 'Deny'), 'N', deny, 'no'));
    if (petition.always) {
      const always = button(tr('Zawsze pozwalaj', 'Always allow'), null, () => this.send(id, { decision: 'always' }));
      actions.append(always, el('small', 'scope', tr(`Zawsze: ${petition.always}`, `Always: ${petition.always}`)));
    }
    const body = el('div', 'body', renderPreview(preview));
    if (petition.reason) body.prepend(el('p', 'note', petition.reason));
    this.root.replaceChildren(origin, el('header', '', el('h2', '', preview.kind === 'plan' ? tr(`${who} ma plan`, `${who} has a plan`) : tr(`${who} prosi o zgodę: ${tool}`, `${who} asks for approval: ${tool}`)), more), body, reply, actions);
  }

  private form(id: string, questions: Question[]): HTMLElement {
    const form = el('form', 'questions');
    const fields = questions.map((q, i) => {
      const other = el('input', 'reply');
      other.placeholder = tr('Własna odpowiedź', 'Your own answer');
      const choices = q.options.map((option) => {
        const input = el('input');
        input.type = q.multiSelect ? 'checkbox' : 'radio';
        input.name = `q${i}`;
        input.value = option.label;
        return { input, node: el('label', '', input, el('span', '', el('strong', '', option.label), option.description ? ` ${option.description}` : '')) };
      });
      form.append(el('fieldset', '', el('legend', '', q.question), ...choices.map((c) => c.node), other));
      return () => {
        const picked = choices.filter((c) => c.input.checked).map((c) => c.input.value);
        const own = other.value.trim();
        if (q.multiSelect) return own ? [...picked, own] : picked;
        return own || (picked[0] ?? '');
      };
    });
    const problem = el('small', 'scope');
    const submit = button(tr('Odpowiedz', 'Answer'), null, () => {}, 'yes');
    submit.type = 'submit';
    form.append(el('div', 'actions', submit, button(tr('Nie odpowiadam', 'Not answering'), null, () => this.send(id, { decision: 'deny', message: tr('Użytkownik nie chce teraz odpowiadać na to pytanie.', 'The user does not want to answer this question now.') }), 'no'), problem));
    form.onsubmit = (e) => {
      e.preventDefault();
      const answers = fields.map((read) => read());
      if (answers.some((a) => a.length === 0)) {
        problem.textContent = tr('Odpowiedz na każde pytanie.', 'Answer every question.');
        return;
      }
      this.send(id, { decision: 'answer', answers: Object.fromEntries(questions.map((q, i) => [q.question, answers[i]!])) });
    };
    return form;
  }
}
