import { QUALITIES, type Quality, type QualityName } from '../../../src/world/render/quality.ts';
import type { SceneSettings, Stage } from '../../../src/world/stage.ts';
import type { EngineKind, Engines } from '../../shared/protocol.ts';
import { type Prefs, VIEWS, type ViewName, prefs, setPrefs } from '../prefs.ts';
import { button, el, modal, select, write } from './dom.ts';

const QUALITY_LABEL: Record<QualityName | 'auto' | 'custom', string> = { auto: 'Automatyczna', low: 'Niska', medium: 'Średnia', high: 'Wysoka', ultra: 'Ultra', custom: 'Własna' };
type Steps = [value: number, label: string][];
export const KNOBS: { key: Exclude<keyof Quality, 'ao' | 'lens'>; label: string; note: string; steps: Steps }[] = [
  { key: 'pixelRatio', label: 'Rozdzielczość sceny', note: 'Najmocniej wpływa na płynność. Tekst zawsze zostaje ostry.', steps: [[0.5, '50%'], [0.75, '75%'], [1, '100%'], [1.25, '125%'], [1.35, '135%'], [1.5, '150%'], [2, '200%']] },
  { key: 'samples', label: 'Wygładzanie krawędzi', note: '', steps: [[0, 'wyłączone'], [2, '2×'], [4, '4×']] },
  { key: 'shadow', label: 'Cienie słońca i księżyca', note: '', steps: [[1024, 'miękkie'], [2048, 'średnie'], [3072, 'ostre'], [4096, 'najostrzejsze']] },
  { key: 'fireShadow', label: 'Cienie od ogniska', note: '', steps: [[0, 'wyłączone'], [512, 'włączone'], [1024, 'ostre']] },
  { key: 'fog', label: 'Mgła i smugi światła', note: '', steps: [[0, 'zwykła mgła'], [10, 'lekkie smugi'], [12, 'średnie smugi'], [16, 'gęste smugi'], [28, 'pełne smugi']] },
  { key: 'grass', label: 'Trawa', note: '', steps: [[0, 'bez trawy'], [5000, 'rzadka'], [13000, 'średnia'], [20000, 'gęsta'], [38000, 'łąka']] },
  { key: 'maps', label: 'Faktury', note: '', steps: [[256, 'małe'], [512, 'średnie'], [1024, 'duże']] },
];
const DAYTIMES: [SceneSettings['daytime'], string][] = [['auto', 'jak za oknem'], ['dawn', 'świt'], ['day', 'dzień'], ['dusk', 'zmierzch'], ['night', 'noc']];
const KEYS: [string, string][] = [
  ['Enter', 'napisz do wybranej wyprawy'], ['1–9', 'przejdź do wyprawy'], ['Q', 'następna wyprawa, która czeka na Ciebie'], ['B', 'tablica: nowa wyprawa'],
  ['R', 'rozmowa albo najnowszy zwój'], ['G', 'zmiany w plikach'], ['T / N', 'pozwól / odmów'], ['P', 'przerwij pracę Claude'],
  ['W A S D', 'chodzenie, a Shift to unik'], ['↑ ↓', 'idź do przodu albo do tyłu'], ['← →', 'obróć rycerza razem z widokiem, a z Shiftem odskocz w bok'],
  ['E', 'porozmawiaj albo użyj tego, co obok'], ['Klik', 'idź tam, zagadaj albo uderz'], ['Mysz', 'przeciągnij, żeby obrócić kamerę, kółko przybliża'],
  ['V', 'widok z góry, zza pleców albo z pierwszej osoby. W dwóch ostatnich mysz obraca rycerza, klik zagaduje albo uderza, a Esc oddaje kursor'],
  ['X', 'próba na arenie'], ['Spacja, F', 'cios mieczem i wir ostrzy'], ['C', 'karta postaci'], ['M', 'wycisz dźwięk'], ['Esc', 'zamknij, zakończ próbę albo otwórz to menu'],
];

export interface MenuActions {
  engine: (kind: EngineKind) => void;
  engines: () => Engines;
  /** Powrót na ekran startowy; null, gdy gra ruszyła bez niego. */
  leave: (() => void) | null;
}

/** Ustawienia. Scena pod spodem żyje dalej, więc każdą zmianę grafiki od razu widać. */
export class Menu {
  readonly root: HTMLDialogElement;
  private stage: Stage;
  private actions: MenuActions;
  private page = el('div', 'settings');
  private tabs: HTMLButtonElement[];
  private current = 0;
  private speed = el('b');

  constructor(stage: Stage, actions: MenuActions) {
    this.stage = stage;
    this.actions = actions;
    this.tabs = ['Grafika', 'Dźwięk i tekst', 'Claude Code', 'Sterowanie'].map((label, i) => button(label, null, () => this.show(i)));
    const leave = actions.leave ? [button('Wyjdź do menu startowego', null, actions.leave, 'leave')] : [];
    if (leave[0]) leave[0].title = 'Wyprawy pracują dalej i czekają na Twój powrót.';
    this.root = modal('menu', 'Menu', el('nav', '', el('h2', '', 'Agentholm'), ...this.tabs, ...leave, button('Wróć do gry', 'Esc', () => this.root.close(), 'yes')), this.page);
    setInterval(() => {
      if (this.root.open && this.speed.isConnected) write(this.speed, `${Math.round(stage.speed)} kl./s`);
    }, 400);
  }

  open(): void {
    if (this.root.open) return;
    this.show(this.current);
    this.root.showModal();
  }

  /** Po zmianie z zewnątrz, na przykład silnika. */
  refresh(): void {
    if (this.root.open) this.show(this.current);
  }

  private show(index: number): void {
    const focused = (document.activeElement as HTMLElement | null)?.getAttribute('aria-label');
    const scroll = index === this.current ? this.page.scrollTop : 0;
    this.current = index;
    this.tabs.forEach((tab, i) => tab.classList.toggle('current', i === index));
    this.page.replaceChildren(...[() => this.graphics(), () => this.sound(), () => this.engine(), () => this.keys()][index]!());
    this.page.scrollTop = scroll;
    // Przerysowanie nie może zabrać fokusu temu, kto ustawia strzałkami.
    if (focused) this.page.querySelector<HTMLElement>(`[aria-label="${CSS.escape(focused)}"]`)?.focus();
  }

  private graphics(): Node[] {
    const { stage } = this;
    const { settings, quality } = stage;
    const now = settings.quality === 'custom' ? 'Własne ustawienia' : `Teraz: ${QUALITY_LABEL[stage.qualityName ?? 'custom'].toLowerCase()}`;
    const set = (patch: Partial<SceneSettings>) => { stage.set(patch); this.show(0); };
    const tweak = (patch: Partial<Quality>) => { stage.tweak(patch); this.show(0); };
    const presets = el('div', 'presets', ...(['auto', ...QUALITIES] as const).map((name) => {
      const node = button(QUALITY_LABEL[name], null, () => set({ quality: name }), settings.quality === name ? 'current' : '');
      node.setAttribute('aria-pressed', String(settings.quality === name));
      node.ariaLabel = `Jakość: ${QUALITY_LABEL[name]}`;
      return node;
    }));
    return [
      el('h3', '', 'Jakość grafiki ', el('small', '', now, ', ', this.speed)), presets,
      el('p', 'note', 'Automatyczna sama schodzi o poziom, gdy komputer nie nadąża. Zmiana dowolnego pokrętła poniżej tworzy własny zestaw.'),
      ...KNOBS.map(({ key, label, note, steps }) => {
        const nearest = steps.reduce((best, step) => (Math.abs(step[0] - quality[key]) < Math.abs(best[0] - quality[key]) ? step : best));
        return row(label, note, select(label, steps.map(([v, text]) => [String(v), text]), String(nearest[0]), (v) => tweak({ [key]: Number(v) })));
      }),
      row('Cienie w zagłębieniach', '', toggle('Cienie w zagłębieniach', quality.ao, (ao) => tweak({ ao }))),
      row('Efekty obiektywu', 'Lekkie rozszczepienie barw i ostrość na brzegach.', toggle('Efekty obiektywu', quality.lens, (lens) => tweak({ lens }))),
      row('Limit klatek', 'Niższy oszczędza baterię i wycisza wentylator.', select('Limit klatek', [['0', 'bez limitu'], ['60', '60'], ['30', '30']], String(settings.fps), (v) => set({ fps: Number(v) }))),
      row('Licznik klatek', '', toggle('Licznik klatek', prefs.showFps, (showFps) => setPrefs({ showFps }))),
      el('h3', '', 'Nastrój'),
      row('Pora dnia', '', select('Pora dnia', DAYTIMES, settings.daytime, (daytime) => set({ daytime }))),
      row('Wstrząsy i błyski', 'Wyłącz, jeśli ruch kamery albo pioruny Ci przeszkadzają.', toggle('Wstrząsy i błyski', settings.motion, (motion) => set({ motion }))),
    ];
  }

  private sound(): Node[] {
    return [
      el('h3', '', 'Dźwięk'), row('Wycisz wszystko', 'Klawisz M.', toggle('Wycisz wszystko', prefs.muted, (muted) => setPrefs({ muted }))),
      slider('master', 'Głośność'), slider('music', 'Muzyka'), slider('effects', 'Efekty'), slider('ambience', 'Otoczenie'),
      el('h3', '', 'Czytanie i wieści'),
      row('Wielkość tekstu', 'W rozmowie, zwojach i zmianach.', select('Wielkość tekstu', [['0.9', 'mała'], ['1', 'zwykła'], ['1.15', 'duża'], ['1.3', 'największa']], String(prefs.text), (v) => setPrefs({ text: Number(v) }))),
      row('Powiadomienia systemowe', 'Gdy gra jest w tle, a ktoś kończy pracę albo prosi o zgodę.', toggle('Powiadomienia systemowe', prefs.notify, (notify) => void this.allowNotices(notify))),
    ];
  }

  private async allowNotices(notify: boolean): Promise<void> {
    const allowed = notify && (await Notification.requestPermission()) === 'granted';
    setPrefs({ notify: allowed });
    this.show(this.current);
    if (notify && !allowed) this.page.append(el('p', 'trouble', 'Przeglądarka blokuje powiadomienia tej strony. Odblokujesz je przy pasku adresu.'));
  }

  private engine(): Node[] {
    const { chosen, installed, bundled } = this.actions.engines();
    const option = (kind: EngineKind, label: string, version: string | undefined | null, note: string) => {
      const input = el('input');
      Object.assign(input, { type: 'radio', name: 'engine', checked: chosen === kind, disabled: !version });
      input.setAttribute('aria-label', label);
      input.onchange = () => this.actions.engine(kind);
      return el('label', 'engine', input, el('span', '', el('strong', '', label), ' ', el('small', '', version ? `wersja ${version}` : 'nie znaleziono'), el('small', 'block', note)));
    };
    return [
      el('h3', '', 'Którego Claude Code używać'),
      option('installed', 'Zainstalowane na tym komputerze', installed?.version, `To samo, co w terminalu: aktualizuje się samo, niezależnie od gry.${installed ? ` ${installed.path}` : ''}`),
      option('bundled', 'Wbudowane w grę', bundled, 'Wersja sprawdzona z tą grą. Zmienia się tylko razem z nią, więc nic Cię nie zaskoczy.'),
      el('p', 'note', 'Oba czytają te same ustawienia, logowanie i rozmowy. Zmiana działa od następnego promptu; kto właśnie pracuje, dokończy po staremu. Gdy wybrane nie ruszy, gra spróbuje drugiego i powie, dlaczego.'),
    ];
  }

  private keys(): Node[] {
    return [
      el('h3', '', 'Kamera'),
      row('Widok', 'Klawisz V przełącza je po kolei.', select('Widok', Object.entries(VIEWS) as [ViewName, string][], prefs.view, (view) => setPrefs({ view }))),
      slider('look', 'Czułość myszy', 0.2, 3),
      el('h3', '', 'Klawisze'), el('dl', 'keys', ...KEYS.flatMap(([key, text]) => [el('dt', '', el('kbd', '', key)), el('dd', '', text)])),
      el('p', 'note', 'Chodzenie jest dla przyjemności: do każdej rzeczy prowadzi też klawisz.'),
    ];
  }
}

function row(label: string, note: string, control: HTMLElement): HTMLElement {
  return el('div', 'row', el('span', '', label, ...(note ? [el('small', 'block', note)] : [])), control);
}

function slider(key: 'master' | 'music' | 'effects' | 'ambience' | 'look', label: string, min = 0, max = 1): HTMLElement {
  const input = el('input');
  Object.assign(input, { type: 'range', min: String(min), max: String(max), step: '0.05', value: String(prefs[key]) });
  input.setAttribute('aria-label', label);
  input.oninput = () => setPrefs({ [key]: Number(input.value) } as Partial<Prefs>);
  return row(label, '', input);
}

function toggle(label: string, on: boolean, onChange: (on: boolean) => void): HTMLInputElement {
  const node = el('input', 'toggle');
  node.type = 'checkbox';
  node.checked = on;
  node.setAttribute('role', 'switch');
  node.setAttribute('aria-label', label);
  node.onchange = () => onChange(node.checked);
  return node;
}
