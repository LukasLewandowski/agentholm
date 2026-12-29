import { tr } from '../../../shared/lang.ts';
import type { Ask } from '../../server/acts.ts';
import { EFFORTS, type Effort, MODES, MODE_LABEL, type Mode, type Model, type Outfit, type Project, type Quest, type Survey } from '../../shared/protocol.ts';
import { ago, button, el, modal, select, write } from './dom.ts';
import { icon } from './icon.ts';

export interface BoardActions {
  projects: () => Promise<Project[]>;
  folders: (typed: string) => Promise<string[]>;
  survey: (path: string) => Promise<Survey>;
  embark: (request: Extract<Ask, { act: 'embark' }>) => Promise<void>;
  quests: () => Quest[];
  /** Ostatni wybór i modele, które zna gra. */
  outfit: () => { outfit: Outfit; models: Model[] };
}

const NEW = 'new';

/** Tablica wypraw: gdzie, w którym worktree i co jest do zrobienia. */
export class Board {
  readonly root: HTMLDialogElement;
  private filter = el('input', 'reply');
  private list = el('div', 'projects');
  private plan = el('form', 'plan');
  private task = el('textarea');
  private branch = el('input', 'reply');
  private from: string | null = null;
  /** Nazwa nowej gałęzi i to, od czego ma wyrosnąć. */
  private fork = el('span', 'fork');
  private go = button(tr('Wyrusz', 'Set out'), '⌘ Enter', () => {}, 'yes');
  private problem = el('p', 'trouble');
  /** Co się dzieje między kliknięciem „Wyrusz” a pierwszym słowem bohatera: worktree i start Claude Code potrafią trwać kilkanaście sekund. */
  private progress = el('p', 'progress');
  private ticking: ReturnType<typeof setInterval> | undefined;
  /** Zadanie, którego serwer nie przyjął. Czeka tu na następne otwarcie tablicy. */
  private refused = '';
  private known: Promise<Project[]> = Promise.resolve([]);
  private chosen: Survey | null = null;
  /** Ścieżka worktree, 'new' albo główny folder. */
  private place = '';
  private resume: string | null = null;
  private named = false;
  private outfit: Outfit = { model: null, effort: null, mode: 'default' };
  private knobs = el('div', 'outfit');
  /** Numery ostatniego szukania i ostatniego wyboru. Spóźniona odpowiedź na wcześniejsze się nie liczy. */
  private asked = 0;
  private picked = 0;
  private actions: BoardActions;

  constructor(actions: BoardActions) {
    this.actions = actions;
    this.filter.placeholder = tr('Szukaj projektu albo wpisz ścieżkę, np. ~/dev/sklep', 'Find a project or type a path, e.g. ~/dev/shop');
    this.filter.setAttribute('aria-label', tr('Projekt', 'Project'));
    this.filter.oninput = () => void this.search();
    this.filter.onkeydown = (e) => {
      if (e.key === 'Enter') void this.pickFirst();
      else if (e.key === 'ArrowDown') (this.list.querySelector('button') as HTMLButtonElement | null)?.focus();
      else return;
      e.preventDefault();
    };
    this.list.onkeydown = (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? document.activeElement?.nextElementSibling : document.activeElement?.previousElementSibling ?? this.filter;
      (next as HTMLElement | null)?.focus();
    };
    this.task.rows = 5;
    this.task.placeholder = tr('Co jest do zrobienia? Możesz też zostawić puste i napisać później.', 'What needs to be done? You can also leave this empty and write later.');
    this.task.setAttribute('aria-label', tr('Zadanie', 'Task'));
    this.task.oninput = () => {
      if (!this.named) this.branch.value = slug(this.task.value);
    };
    this.branch.setAttribute('aria-label', tr('Nazwa nowej gałęzi', 'Name of the new branch'));
    this.branch.placeholder = tr('nazwa-galezi', 'branch-name');
    this.branch.oninput = () => { this.named = this.branch.value !== ''; };
    this.go.type = 'submit';
    this.problem.setAttribute('role', 'alert');
    this.progress.setAttribute('role', 'status');
    this.progress.hidden = true;
    this.plan.onsubmit = (e) => {
      e.preventDefault();
      void this.embark();
    };
    this.plan.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        this.plan.requestSubmit();
      }
    };
    this.root = modal('board', tr('Tablica wypraw', 'Quest board'), el('h2', '', tr('Tablica wypraw', 'Quest board')), el('section', 'choose', this.filter, this.list), this.plan);
  }

  async open(near: Quest | null): Promise<void> {
    if (this.root.open) return;
    this.picked++;
    this.chosen = null;
    this.filter.value = this.branch.value = '';
    // Zadanie, które wróciło, czeka razem ze swoim wyborem.
    if (!this.refused) this.outfit = { ...this.actions.outfit().outfit };
    this.task.value = this.refused;
    this.named = false;
    this.drawPlan();
    this.root.showModal();
    this.filter.focus();
    this.list.replaceChildren(el('p', 'empty', tr('Szukam Twoich projektów…', 'Looking for your projects…')));
    this.known = this.load(near);
    await this.search();
  }

  private async load(near: Quest | null): Promise<Project[]> {
    const known = await this.actions.projects().catch((): Project[] => []);
    // Najpierw to, przy czym właśnie siedzisz.
    const here = known.findIndex((p) => near?.path === p.path || near?.path.startsWith(`${p.path}/`));
    if (here > 0) known.unshift(...known.splice(here, 1));
    return known;
  }

  /** Enter w wyszukiwarce. Kto pisze szybko, naciska go, zanim lista się wczyta, więc wybór czeka na gotową. */
  private async pickFirst(): Promise<void> {
    if (await this.search() && this.root.open) this.list.querySelector('button')?.click();
  }

  /** Zwraca false, gdy w międzyczasie ktoś wpisał coś innego. */
  private async search(): Promise<boolean> {
    const mine = ++this.asked;
    const typed = this.filter.value.trim();
    const byPath = /^[~/]/.test(typed);
    const wanted = typed.toLowerCase();
    const known = await this.known;
    const found = known.filter((p) => p.name.toLowerCase().includes(wanted) || p.path.toLowerCase().includes(wanted));
    const folders = byPath ? await this.actions.folders(typed).catch(() => []) : [];
    if (mine !== this.asked) return false;
    const rows = [
      ...found.map((p) => ({ name: p.name, path: p.path, note: ago(p.at) })),
      ...folders.filter((path) => !found.some((p) => p.path === path)).map((path) => ({ name: path.split('/').pop()!, path, note: 'folder' })),
    ].slice(0, 40);
    // Dokładnie wpisany folder jest na liście, nawet gdy podpowiedzi pokazują tylko jego wnętrze.
    if (byPath && typed.length > 1 && !rows.some((r) => r.path === typed.replace(/\/$/, ''))) rows.unshift({ name: typed.replace(/\/$/, '').split('/').pop()!, path: typed, note: tr('wpisany', 'typed') });
    this.list.replaceChildren(...rows.map(({ name, path, note }) => {
      const node = button('', null, () => void this.choose(path), this.chosen?.path === path ? 'current' : '');
      node.replaceChildren(el('strong', '', name), el('small', '', el('bdi', '', path)), el('small', 'when', note));
      return node;
    }));
    if (!rows.length) this.list.append(el('p', 'empty', known.length ? tr('Nic takiego nie znam. Wpisz pełną ścieżkę do folderu.', 'Nothing like that here. Type the full path to the folder.') : tr('Wpisz ścieżkę do folderu projektu.', 'Type the path to your project folder.')));
    return true;
  }

  private async choose(path: string): Promise<void> {
    const mine = ++this.picked;
    this.problem.hidden = true;
    try {
      const survey = await this.actions.survey(path);
      if (mine !== this.picked) return;
      this.chosen = survey;
      this.resume = null;
      this.from = survey.bases[0] ?? null;
      const main = survey.worktrees?.find((w) => w.main)?.path ?? survey.path;
      // Dwie wyprawy w jednym folderze nadpisywałyby sobie pliki, więc druga dostaje własną kopię.
      this.place = this.busyIn(main) && survey.worktrees ? NEW : main;
      this.drawPlan();
      this.task.focus();
      await this.search();
    } catch (error) {
      if (mine === this.picked) this.complain(error);
    }
  }

  private busyIn(path: string): Quest | undefined {
    return this.actions.quests().find((q) => q.path === path);
  }

  private drawPlan(): void {
    const { chosen, plan } = this;
    this.problem.hidden = true;
    if (!chosen) return plan.replaceChildren(el('p', 'empty', tr('Wybierz projekt po lewej. Każda wyprawa dostaje własnego bohatera i własną rozmowę, więc możesz prowadzić kilka naraz.', 'Pick a project on the left. Every quest gets its own hero and its own conversation, so you can run several at once.')), this.problem);
    const options = chosen.worktrees?.length ? chosen.worktrees : [{ path: chosen.path, branch: null, main: true }];
    const places = options.map((w) => {
      const guest = this.busyIn(w.path);
      return this.radio(w.path, w.main ? tr('Główny folder', 'Main folder') : `Worktree ${w.path.split('/').pop()}`, `${w.branch ?? ''}${guest ? tr(` · pracuje tu już: ${guest.title}`, ` · already working here: ${guest.title}`) : ''}`);
    });
    if (chosen.worktrees) {
      const { bases } = chosen;
      const from = bases.length > 1 ? [select(tr('Od której gałęzi', 'From which branch'), bases.map((b): [string, string] => [b, tr(`od gałęzi ${b}`, `from branch ${b}`)]), this.from!, (b) => { this.from = b; })] : [];
      this.fork = el('span', 'fork', this.branch, ...from);
      this.fork.hidden = this.place !== NEW;
      places.push(this.radio(NEW, tr('Nowy worktree', 'New worktree'), tr(`osobna kopia plików${bases.length === 1 ? ` od gałęzi ${bases[0]}` : ''}, nikt nikomu nie przeszkadza`, `a separate copy of the files${bases.length === 1 ? ` from branch ${bases[0]}` : ''}, so nobody gets in the way`), this.fork));
    }
    const talks = chosen.talks.map((t): [string, string] => [t.id, `${t.title.slice(0, 70)} (${ago(t.at)})`]);
    this.drawOutfit();
    plan.replaceChildren(
      el('h3', '', chosen.name), this.task, this.knobs,
      el('fieldset', 'places', el('legend', '', tr('Gdzie', 'Where')), ...places),
      ...(talks.length ? [el('label', 'resume', tr('Rozmowa', 'Conversation'), select(tr('Rozmowa', 'Conversation'), [['', tr('zacznij nową', 'start a new one')], ...talks], '', (id) => { this.resume = id || null; }))] : []),
      this.problem, this.progress, el('div', 'actions', this.go, button(tr('Wróć', 'Back'), 'Esc', () => this.root.close())),
    );
  }

  /** Model, effort i zgody. Od modelu zależy, jakie poziomy effort w ogóle istnieją. */
  private drawOutfit(): void {
    const { outfit } = this;
    const { models } = this.actions.outfit();
    const { efforts, auto } = abilities(models, outfit.model);
    const listed = models.filter((m) => m.value !== 'default').map((m): [string, string] => [m.value, m.name]);
    if (outfit.model && !listed.some(([value]) => value === outfit.model)) listed.unshift([outfit.model, outfit.model]);
    const { model, effort, mode } = fitting(outfit, models);
    const knob = (label: string, node: HTMLElement) => el('label', '', label, node);
    this.knobs.replaceChildren(
      knob('Model', select('Model', [['', tr('domyślny', 'default')], ...listed], model ?? '', (value) => {
        outfit.model = value || null;
        this.drawOutfit();
        this.knobs.querySelector('select')!.focus();
      })),
      knob('Effort', select('Effort', [['', tr('domyślny', 'default')], ...efforts.map((level): [string, string] => [level, level])], effort ?? '', (value) => { outfit.effort = (value || null) as Effort | null; })),
      knob(tr('Zgody', 'Approvals'), select(tr('Kiedy pyta o zgodę', 'When it asks for approval'), MODES.filter((m) => m !== 'auto' || auto).map((m): [Mode, string] => [m, MODE_LABEL[m]]), mode, (value) => { outfit.mode = value; })),
    );
  }

  private radio(value: string, label: string, note: string, extra?: HTMLElement): HTMLElement {
    const input = el('input');
    Object.assign(input, { type: 'radio', name: 'place', value, checked: this.place === value });
    input.onchange = () => {
      this.place = value;
      this.fork.hidden = value !== NEW;
      if (value === NEW) this.branch.focus();
    };
    const text = el('span', '', el('strong', '', label), ' ', el('small', '', note));
    if (!input.checked && value === NEW) text.prepend(icon('branch'));
    return el('label', '', input, text, ...(extra ? [extra] : []));
  }

  private async embark(): Promise<void> {
    if (!this.chosen || this.go.disabled) return;
    const fresh = this.place === NEW;
    const branch = fresh ? this.branch.value.trim() || slug(this.task.value) || `${tr('wyprawa', 'quest')}-${Date.now().toString(36).slice(-4)}` : null;
    this.go.disabled = true;
    this.problem.hidden = true;
    write(this.go.firstChild as unknown as Element, tr('Wyruszam…', 'Setting out…'));
    if (branch) this.tell(this.from ? tr(`Zakładam worktree ${branch} od gałęzi ${this.from}`, `Creating the worktree ${branch} from branch ${this.from}`) : tr(`Zakładam worktree ${branch}`, `Creating the worktree ${branch}`));
    else this.founded();
    try {
      await this.actions.embark({ act: 'embark', path: fresh ? this.chosen.path : this.place, task: this.task.value, branch, from: fresh ? this.from : null, resume: this.resume, ...fitting(this.outfit, this.actions.outfit().models) });
      this.refused = '';
      this.root.close();
    } catch (error) {
      this.refused = this.task.value;
      this.complain(error);
    } finally {
      this.go.disabled = false;
      write(this.go.firstChild as unknown as Element, tr('Wyrusz', 'Set out'));
      clearInterval(this.ticking);
      this.progress.hidden = true;
    }
  }

  /** Serwer ma już folder nowej wyprawy, więc zostało tylko Claude Code. */
  founded(): void {
    if (this.go.disabled) this.tell(tr('Budzę Claude Code', 'Waking Claude Code'));
  }

  /** Sekundy biegną tylko dla oczu: czytnik ekranu mówi, co się dzieje, i nie liczy na głos. */
  private tell(text: string): void {
    const since = Date.now();
    const clock = el('span', 'clock');
    clock.ariaHidden = 'true';
    const tick = () => write(clock, `${Math.round((Date.now() - since) / 1000)} s`);
    tick();
    clearInterval(this.ticking);
    this.ticking = setInterval(tick, 1000);
    this.progress.replaceChildren(`${text}… `, clock);
    this.progress.hidden = false;
    this.progress.scrollIntoView({ block: 'nearest' });
  }

  private complain(error: unknown): void {
    this.problem.textContent = (error as Error).message;
    this.problem.hidden = false;
  }
}

/** Co umie wybrany model. Domyślny jest na liście pod nazwą „default”; o nieznanym zakładamy, że umie wszystko. */
function abilities(models: Model[], chosen: string | null): Pick<Model, 'efforts' | 'auto'> {
  return models.find((m) => m.value === (chosen ?? 'default')) ?? { efforts: [...EFFORTS], auto: true };
}

/** Wybór przycięty do tego, co umie model. Zapamiętany poziom wraca, gdy wróci model, który go zna. */
export function fitting(outfit: Outfit, models: Model[]): Outfit {
  const { efforts, auto } = abilities(models, outfit.model);
  return { model: outfit.model, effort: outfit.effort && efforts.includes(outfit.effort) ? outfit.effort : null, mode: outfit.mode === 'auto' && !auto ? 'default' : outfit.mode };
}

/** Kilka pierwszych słów zadania jako nazwa gałęzi: „Dodaj eksport do CSV” → dodaj-eksport-do-csv. */
export function slug(text: string): string {
  const words = text.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/\p{M}/gu, '').split(/[^a-z0-9]+/).filter(Boolean).slice(0, 5);
  // „…-cennik-md-z”: urwany przyimek na końcu niczego nie mówi.
  while (words.length > 1 && words.at(-1)!.length < 3) words.pop();
  return words.join('-').slice(0, 48).replace(/-$/, '');
}
