import { LANGS, type Lang, lang, switchLang, tr } from '../../../shared/lang.ts';
import { supportLink } from '../../../shared/support.ts';
import { QUALITIES, type Quality, type QualityName } from '../../../src/world/render/quality.ts';
import type { SceneSettings, Stage } from '../../../src/world/stage.ts';
import { type Allowance, SHARES, type Share, WINDOWS, type WindowKey, percent, renews } from '../../shared/allowance.ts';
import type { EngineKind, Engines } from '../../shared/protocol.ts';
import { type Prefs, VIEWS, type ViewName, prefs, setPrefs } from '../prefs.ts';
import { button, el, modal, select, write } from './dom.ts';

const QUALITY_LABEL: Record<QualityName | 'auto' | 'custom', string> = { auto: tr('Automatyczna', 'Automatic'), low: tr('Niska', 'Low'), medium: tr('Średnia', 'Medium'), high: tr('Wysoka', 'High'), ultra: 'Ultra', custom: tr('Własna', 'Custom') };
type Steps = [value: number, label: string][];
export const KNOBS: { key: Exclude<keyof Quality, 'ao' | 'lens'>; label: string; note: string; steps: Steps }[] = [
  { key: 'pixelRatio', label: tr('Rozdzielczość sceny', 'Scene resolution'), note: tr('Najmocniej wpływa na płynność. Tekst zawsze zostaje ostry.', 'Has the biggest effect on smoothness. Text always stays sharp.'), steps: [[0.5, '50%'], [0.75, '75%'], [1, '100%'], [1.25, '125%'], [1.35, '135%'], [1.5, '150%'], [2, '200%']] },
  { key: 'samples', label: tr('Wygładzanie krawędzi', 'Edge smoothing'), note: '', steps: [[0, tr('wyłączone', 'off')], [2, '2×'], [4, '4×']] },
  { key: 'shadow', label: tr('Cienie słońca i księżyca', 'Sun and moon shadows'), note: '', steps: [[1024, tr('miękkie', 'soft')], [2048, tr('średnie', 'medium')], [3072, tr('ostre', 'sharp')], [4096, tr('najostrzejsze', 'sharpest')]] },
  { key: 'fireShadow', label: tr('Cienie od ogniska', 'Campfire shadows'), note: '', steps: [[0, tr('wyłączone', 'off')], [512, tr('włączone', 'on')], [1024, tr('ostre', 'sharp')]] },
  { key: 'fog', label: tr('Mgła i smugi światła', 'Fog and light shafts'), note: '', steps: [[0, tr('zwykła mgła', 'plain fog')], [10, tr('lekkie smugi', 'light shafts, few')], [12, tr('średnie smugi', 'light shafts, medium')], [16, tr('gęste smugi', 'light shafts, dense')], [28, tr('pełne smugi', 'light shafts, full')]] },
  { key: 'grass', label: tr('Trawa', 'Grass'), note: '', steps: [[0, tr('bez trawy', 'no grass')], [5000, tr('rzadka', 'sparse')], [13000, tr('średnia', 'medium')], [20000, tr('gęsta', 'dense')], [38000, tr('łąka', 'meadow')]] },
  { key: 'maps', label: tr('Faktury', 'Textures'), note: '', steps: [[256, tr('małe', 'small')], [512, tr('średnie', 'medium')], [1024, tr('duże', 'large')]] },
];
const DAYTIMES: [SceneSettings['daytime'], string][] = [['auto', tr('jak za oknem', 'as outside your window')], ['dawn', tr('świt', 'dawn')], ['day', tr('dzień', 'day')], ['dusk', tr('zmierzch', 'dusk')], ['night', tr('noc', 'night')]];
const KEYS: [string, string][] = [
  ['Enter', tr('napisz do wybranej wyprawy', 'write to the chosen quest')], ['1–9', tr('przejdź do wyprawy', 'go to a quest')], ['Q', tr('następna wyprawa, która czeka na Ciebie', 'the next quest that waits for you')], ['B', tr('tablica: nowa wyprawa', 'quest board: a new quest')],
  ['R', tr('rozmowa albo najnowszy zwój', 'the conversation or the newest scroll')], ['G', tr('zmiany w plikach', 'changes in files')], ['T / N', tr('pozwól / odmów', 'allow / deny')], ['P', tr('przerwij pracę Claude', 'interrupt Claude')], ['L', tr('pracuj mimo osiągniętego progu planu', 'go on past the plan limit you chose')],
  ['W A S D', tr('chodzenie, a Shift to unik', 'walk, and Shift to dodge')], ['↑ ↓', tr('idź do przodu albo do tyłu', 'walk forward or back')], ['← →', tr('obróć rycerza razem z widokiem, a z Shiftem odskocz w bok', 'turn the knight and the view, with Shift dodge to that side')],
  ['E', tr('porozmawiaj albo użyj tego, co obok', 'talk, or use what is next to you')], [tr('Klik', 'Click'), tr('idź tam, zagadaj albo uderz', 'go there, talk or strike')], [tr('Mysz', 'Mouse'), tr('przeciągnij, żeby obrócić kamerę, kółko przybliża', 'drag to turn the camera, wheel to zoom')],
  ['V', tr('widok z góry, zza pleców albo z pierwszej osoby. W dwóch ostatnich mysz obraca rycerza, klik zagaduje albo uderza, a Esc oddaje kursor', 'view from above, from behind or first person. In the last two the mouse turns the knight, a click talks or strikes, and Esc frees the cursor')],
  ['X', tr('próba na arenie', 'arena trial')], [tr('Spacja, F', 'Space, F'), tr('cios mieczem i wir ostrzy', 'sword strike and whirlwind')], ['C', tr('karta postaci', 'character sheet')], ['M', tr('wycisz dźwięk', 'mute the sound')], ['Esc', tr('zamknij, zakończ próbę albo otwórz to menu', 'close, end the trial or open this menu')],
];

/** Zakładka „Claude Code”. */
const ENGINE_TAB = 2;

export interface MenuActions {
  engine: (kind: EngineKind) => void;
  engines: () => Engines;
  allowance: () => Allowance;
  share: (window: WindowKey, share: Share) => void;
  /** Czy przerwane wyprawy ruszają same po odnowieniu limitu. */
  resume: (on: boolean) => void;
  /** Czy pracujące wyprawy trzymają Maca na nogach. */
  awake: (on: boolean) => void;
  isAwake: () => boolean;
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
  /** Zużycie okien na zakładce Claude Code. */
  private uses: Record<WindowKey, HTMLElement> = { fiveHour: el('small', 'block'), week: el('small', 'block') };
  private drawn = '';

  constructor(stage: Stage, actions: MenuActions) {
    this.stage = stage;
    this.actions = actions;
    this.tabs = [tr('Grafika', 'Graphics'), tr('Dźwięk i tekst', 'Sound and text'), 'Claude Code', tr('Sterowanie', 'Controls')].map((label, i) => button(label, null, () => this.show(i)));
    const leave = actions.leave ? [button(tr('Wyjdź do menu startowego', 'Leave to the start menu'), null, actions.leave, 'leave')] : [];
    if (leave[0]) leave[0].title = tr('Wyprawy pracują dalej i czekają na Twój powrót.', 'Your quests keep working and wait for you to return.');
    this.root = modal('menu', 'Menu', el('nav', '', el('h2', '', 'Agentholm'), ...this.tabs, supportLink(), ...leave, button(tr('Wróć do gry', 'Back to the game'), 'Esc', () => this.root.close(), 'yes')), this.page);
    setInterval(() => {
      if (this.root.open && this.speed.isConnected) write(this.speed, tr(`${Math.round(stage.speed)} kl./s`, `${Math.round(stage.speed)} fps`));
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

  /** Zużycie rośnie co chwilę. Przerysowanie zamknęłoby listę, z której ktoś właśnie wybiera, więc zmieniamy tylko liczby. */
  refreshUse(): void {
    const { choice, metered, resume } = this.actions.allowance();
    if (this.root.open && this.current === ENGINE_TAB && this.drawn !== JSON.stringify([choice, metered, resume])) this.refresh();
    else this.writeUse();
  }

  private writeUse(): void {
    const { use } = this.actions.allowance();
    for (const key of WINDOWS) {
      const now = use[key];
      write(this.uses[key], now ? `${tr('teraz', 'now')} ${percent(now.used)}${now.resetsAt ? `, ${renews(now.resetsAt)}` : ''}` : tr('Zużycie pokaże się, gdy Claude zacznie pracować.', 'The use shows up when Claude starts to work.'));
    }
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
    const now = settings.quality === 'custom' ? tr('Własne ustawienia', 'Custom settings') : `${tr('Teraz', 'Now')}: ${QUALITY_LABEL[stage.qualityName ?? 'custom'].toLowerCase()}`;
    const set = (patch: Partial<SceneSettings>) => { stage.set(patch); this.show(0); };
    const tweak = (patch: Partial<Quality>) => { stage.tweak(patch); this.show(0); };
    const presets = el('div', 'presets', ...(['auto', ...QUALITIES] as const).map((name) => {
      const node = button(QUALITY_LABEL[name], null, () => set({ quality: name }), settings.quality === name ? 'current' : '');
      node.setAttribute('aria-pressed', String(settings.quality === name));
      node.ariaLabel = tr(`Jakość: ${QUALITY_LABEL[name]}`, `Quality: ${QUALITY_LABEL[name]}`);
      return node;
    }));
    return [
      el('h3', '', tr('Jakość grafiki ', 'Graphics quality '), el('small', '', now, ', ', this.speed)), presets,
      el('p', 'note', tr('Automatyczna sama schodzi o poziom, gdy komputer nie nadąża. Zmiana dowolnego pokrętła poniżej tworzy własny zestaw.', 'Automatic goes down a level by itself when the computer cannot keep up. Changing any setting below makes your own set.')),
      ...KNOBS.map(({ key, label, note, steps }) => {
        const nearest = steps.reduce((best, step) => (Math.abs(step[0] - quality[key]) < Math.abs(best[0] - quality[key]) ? step : best));
        return row(label, note, select(label, steps.map(([v, text]) => [String(v), text]), String(nearest[0]), (v) => tweak({ [key]: Number(v) })));
      }),
      row(tr('Cienie w zagłębieniach', 'Contact shadows'), '', toggle(tr('Cienie w zagłębieniach', 'Contact shadows'), quality.ao, (ao) => tweak({ ao }))),
      row(tr('Efekty obiektywu', 'Lens effects'), tr('Lekkie rozszczepienie barw i ostrość na brzegach.', 'Slight colour fringing and sharper edges.'), toggle(tr('Efekty obiektywu', 'Lens effects'), quality.lens, (lens) => tweak({ lens }))),
      row(tr('Limit klatek', 'Frame limit'), tr('Niższy oszczędza baterię i wycisza wentylator.', 'A lower one saves the battery and quiets the fan.'), select(tr('Limit klatek', 'Frame limit'), [['0', tr('bez limitu', 'no limit')], ['60', '60'], ['30', '30']], String(settings.fps), (v) => set({ fps: Number(v) }))),
      row(tr('Licznik klatek', 'Frame counter'), '', toggle(tr('Licznik klatek', 'Frame counter'), prefs.showFps, (showFps) => setPrefs({ showFps }))),
      el('h3', '', tr('Nastrój', 'Mood')),
      row(tr('Pora dnia', 'Time of day'), '', select(tr('Pora dnia', 'Time of day'), DAYTIMES, settings.daytime, (daytime) => set({ daytime }))),
      row(tr('Wstrząsy i błyski', 'Shakes and flashes'), tr('Wyłącz, jeśli ruch kamery albo pioruny Ci przeszkadzają.', 'Turn off if camera movement or lightning bothers you.'), toggle(tr('Wstrząsy i błyski', 'Shakes and flashes'), settings.motion, (motion) => set({ motion }))),
    ];
  }

  private sound(): Node[] {
    return [
      el('h3', '', tr('Dźwięk', 'Sound')), row(tr('Wycisz wszystko', 'Mute everything'), tr('Klawisz M.', 'M key.'), toggle(tr('Wycisz wszystko', 'Mute everything'), prefs.muted, (muted) => setPrefs({ muted }))),
      slider('master', tr('Głośność', 'Volume')), slider('music', tr('Muzyka', 'Music')), slider('effects', tr('Efekty', 'Effects')), slider('ambience', tr('Otoczenie', 'Ambience')),
      el('h3', '', tr('Czytanie i wieści', 'Reading and news')),
      // Podpis w obu językach: kto trafił na obcy, ma go znaleźć.
      row('Język / Language', tr('Gra wczyta się od nowa, a wyprawy pracują dalej.', 'The game reloads and your quests keep working.'), select('Język / Language', Object.entries(LANGS) as [Lang, string][], lang(), switchLang)),
      row(tr('Wielkość tekstu', 'Text size'), tr('W rozmowie, zwojach i zmianach.', 'In conversations, scrolls and changes.'), select(tr('Wielkość tekstu', 'Text size'), [['0.9', tr('mała', 'small')], ['1', tr('zwykła', 'normal')], ['1.15', tr('duża', 'large')], ['1.3', tr('największa', 'largest')]], String(prefs.text), (v) => setPrefs({ text: Number(v) }))),
      row(tr('Powiadomienia systemowe', 'System notifications'), tr('Gdy gra jest w tle, a ktoś kończy pracę, prosi o zgodę albo staje na progu planu.', 'When the game is in the background and someone finishes, asks for approval or stops at your plan limit.'), toggle(tr('Powiadomienia systemowe', 'System notifications'), prefs.notify, (notify) => void this.allowNotices(notify))),
    ];
  }

  private async allowNotices(notify: boolean): Promise<void> {
    const allowed = notify && (await Notification.requestPermission()) === 'granted';
    setPrefs({ notify: allowed });
    this.show(this.current);
    if (notify && !allowed) this.page.append(el('p', 'trouble', tr('Przeglądarka blokuje powiadomienia tej strony. Odblokujesz je przy pasku adresu.', 'The browser blocks notifications from this page. You can allow them next to the address bar.')));
  }

  private engine(): Node[] {
    const { chosen, installed, bundled } = this.actions.engines();
    const option = (kind: EngineKind, label: string, version: string | undefined | null, note: string) => {
      const input = el('input');
      Object.assign(input, { type: 'radio', name: 'engine', checked: chosen === kind, disabled: !version });
      input.setAttribute('aria-label', label);
      input.onchange = () => this.actions.engine(kind);
      return el('label', 'engine', input, el('span', '', el('strong', '', label), ' ', el('small', '', version ? tr(`wersja ${version}`, `version ${version}`) : tr('nie znaleziono', 'not found')), el('small', 'block', note)));
    };
    return [
      el('h3', '', tr('Którego Claude Code używać', 'Which Claude Code to use')),
      option('installed', tr('Zainstalowane na tym komputerze', 'Installed on this computer'), installed?.version, tr(`To samo, co w terminalu: aktualizuje się samo, niezależnie od gry.${installed ? ` ${installed.path}` : ''}`, `The same one as in your terminal: it updates itself, independently of the game.${installed ? ` ${installed.path}` : ''}`)),
      option('bundled', tr('Wbudowane w grę', 'Bundled with the game'), bundled, tr('Wersja sprawdzona z tą grą. Zmienia się tylko razem z nią, więc nic Cię nie zaskoczy.', 'The version tested with this game. It changes only together with it, so there are no surprises.')),
      el('p', 'note', tr('Oba czytają te same ustawienia, logowanie i rozmowy. Zmiana działa od następnego promptu; kto właśnie pracuje, dokończy po staremu. Gdy wybrane nie ruszy, gra spróbuje drugiego i powie, dlaczego.', 'Both use the same settings, login and conversations. A change takes effect with the next prompt; whoever is working now finishes the old way. If the chosen one does not start, the game tries the other and tells you why.')),
      ...this.shares(),
      ...this.vigil(),
    ];
  }

  private shares(): Node[] {
    const { choice, metered, resume } = this.actions.allowance();
    this.drawn = JSON.stringify([choice, metered, resume]);
    const title = tr('Zatrzymaj przy', 'Stop at');
    if (!metered) return [el('h3', '', title), el('p', 'note', tr('To konto nie ma limitów planu (na przykład używa klucza API), więc nie ma przy czym się zatrzymać.', 'This account has no plan limits (it uses an API key, for example), so there is nothing to stop at.'))];
    this.writeUse();
    const label: Record<WindowKey, string> = { fiveHour: tr('Okno pięciogodzinne', 'Five-hour window'), week: tr('Tydzień', 'Week') };
    return [
      el('h3', '', title),
      el('p', 'note', tr('Gdy zużycie planu Claude dojdzie do progu, wszystkie wyprawy staną. Liczy się całe konto, także praca w terminalu.', 'When the use of your Claude plan reaches this share, all quests stop. The whole account counts, also work in the terminal.')),
      ...WINDOWS.map((key) => {
        const pick = select(`${title}: ${label[key]}`, [['', tr('nigdy', 'never')], ...SHARES.map((share): [string, string] => [String(share), `${share}%`])], String(choice[key] ?? ''), (value) => this.actions.share(key, (Number(value) || null) as Share));
        return el('div', 'row', el('span', '', label[key], this.uses[key]), pick);
      }),
      row(tr('Pracuj dalej po odnowieniu', 'Go on after it renews'), tr('Przerwane wyprawy ruszą same. Działa też bez progu, gdy plan się skończy. Wyłączone: zaczekają na prompt.', 'Interrupted quests go on by themselves. Also with no share chosen, when the plan runs out. Off: they wait for a prompt.'), toggle(tr('Pracuj dalej po odnowieniu', 'Go on after it renews'), resume, this.actions.resume)),
    ];
  }

  /** Serwer gry działa na tym samym komputerze co przeglądarka. */
  private vigil(): Node[] {
    if (!navigator.platform.startsWith('Mac')) return [];
    const label = tr('Nie usypiaj Maca', 'Keep the Mac awake');
    return [
      el('h3', '', tr('Długa praca', 'Long work')),
      row(label, tr('Gdy ktoś pracuje albo czeka na odnowienie limitu, żeby ruszyć dalej. Także na baterii. Ekran może zgasnąć, a zamknięcie klapy i tak usypia Maca.', 'While someone works, or waits for the limit to renew before going on. Also on battery. The screen may turn off, and closing the lid still puts the Mac to sleep.'), toggle(label, this.actions.isAwake(), this.actions.awake)),
    ];
  }

  private keys(): Node[] {
    return [
      el('h3', '', tr('Kamera', 'Camera')),
      row(tr('Widok', 'View'), tr('Klawisz V przełącza je po kolei.', 'The V key goes through them in turn.'), select(tr('Widok', 'View'), Object.entries(VIEWS) as [ViewName, string][], prefs.view, (view) => setPrefs({ view }))),
      slider('look', tr('Czułość myszy', 'Mouse sensitivity'), 0.2, 3),
      el('h3', '', tr('Klawisze', 'Keys')), el('dl', 'keys', ...KEYS.flatMap(([key, text]) => [el('dt', '', el('kbd', '', key)), el('dd', '', text)])),
      el('p', 'note', tr('Chodzenie jest dla przyjemności: do każdej rzeczy prowadzi też klawisz.', 'Walking is for pleasure: there is a key for everything too.')),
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
