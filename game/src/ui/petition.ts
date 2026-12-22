import type { Petition, Question, Verdict } from '../../shared/protocol.ts';
import { button, el } from './dom.ts';
import { renderPreview } from './preview.ts';

/** Tyle okno musi być na ekranie, zanim klawisz coś zatwierdzi. Chroni przed literą wpisywaną gdzie indziej. */
const ARM_MS = 500;

/** Jedna prośba naraz; reszta czeka w kolejce. */
export class Petitions {
  readonly root = el('section', 'petition');
  private queue: Petition[] = [];
  private shownAt = 0;
  private send: (id: string, verdict: Verdict) => void;

  constructor(send: (id: string, verdict: Verdict) => void) {
    this.send = send;
    this.root.hidden = true;
    this.root.setAttribute('aria-live', 'polite');
  }

  get count(): number {
    return this.queue.length;
  }

  reset(petitions: Petition[]): void {
    this.queue = petitions;
    this.show();
  }

  add(petition: Petition): void {
    this.queue.push(petition);
    if (this.queue.length === 1) this.show();
    else this.root.querySelector('.more')!.textContent = this.more();
  }

  remove(id: string): void {
    const first = this.queue[0]?.id === id;
    this.queue = this.queue.filter((p) => p.id !== id);
    if (first) this.show();
    else if (this.queue.length) this.root.querySelector('.more')!.textContent = this.more();
  }

  /** Klawisze T i N. Zwraca true, gdy klawisz coś rozstrzygnął. */
  press(code: string): boolean {
    const petition = this.queue[0];
    if (!petition || petition.preview.kind === 'questions' || performance.now() - this.shownAt < ARM_MS) return false;
    if (code === 'KeyT' && !petition.careful) this.send(petition.id, { decision: 'allow' });
    else if (code === 'KeyN') this.send(petition.id, { decision: 'deny', message: '' });
    else return false;
    return true;
  }

  private more(): string {
    return this.queue.length > 1 ? `Czeka jeszcze: ${this.queue.length - 1}` : '';
  }

  private show(): void {
    const petition = this.queue[0];
    this.root.hidden = !petition;
    if (!petition) return this.root.replaceChildren();
    this.shownAt = performance.now();
    const { preview, id, who, tool } = petition;
    const more = el('span', 'more', this.more());
    if (preview.kind === 'questions') {
      this.root.replaceChildren(el('header', '', el('h2', '', `${who} pyta`), more), this.form(id, preview.questions));
      return;
    }
    const reply = el('input', 'reply');
    reply.placeholder = 'Dlaczego nie? Co zrobić inaczej? (Enter odmawia z tym powodem)';
    reply.setAttribute('aria-label', 'Powód odmowy');
    const deny = () => this.send(id, { decision: 'deny', message: reply.value });
    reply.onkeydown = (e) => { if (e.key === 'Enter' && reply.value.trim()) deny(); };
    const actions = el('div', 'actions',
      button(preview.kind === 'plan' ? 'Przyjmij plan' : 'Pozwól', petition.careful ? null : 'T', () => this.send(id, { decision: 'allow' }), 'yes'),
      button('Odmów', 'N', deny, 'no'));
    if (petition.always) {
      const always = button('Zawsze pozwalaj', null, () => this.send(id, { decision: 'always' }));
      actions.append(always, el('small', 'scope', `Zawsze: ${petition.always}`));
    }
    const body = el('div', 'body', renderPreview(preview));
    if (petition.reason) body.prepend(el('p', 'note', petition.reason));
    this.root.replaceChildren(el('header', '', el('h2', '', preview.kind === 'plan' ? `${who} ma plan` : `${who} prosi o zgodę: ${tool}`), more), body, reply, actions);
  }

  private form(id: string, questions: Question[]): HTMLElement {
    const form = el('form', 'questions');
    const fields = questions.map((q, i) => {
      const other = el('input', 'reply');
      other.placeholder = 'Własna odpowiedź';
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
    const submit = button('Odpowiedz', null, () => {}, 'yes');
    submit.type = 'submit';
    form.append(el('div', 'actions', submit, button('Nie odpowiadam', null, () => this.send(id, { decision: 'deny', message: 'Użytkownik nie chce teraz odpowiadać na to pytanie.' }), 'no'), problem));
    form.onsubmit = (e) => {
      e.preventDefault();
      const answers = fields.map((read) => read());
      if (answers.some((a) => a.length === 0)) {
        problem.textContent = 'Odpowiedz na każde pytanie.';
        return;
      }
      this.send(id, { decision: 'answer', answers: Object.fromEntries(questions.map((q, i) => [q.question, answers[i]!])) });
    };
    return form;
  }
}
