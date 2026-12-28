import { tr } from '../../../shared/lang.ts';
import type { Ask } from '../../server/acts.ts';
import { type Lore, MAX_IMAGES, MAX_IMAGE_BYTES, type Quest } from '../../shared/protocol.ts';
import { bannerOf } from '../state.ts';
import { button, el, write } from './dom.ts';
import { effortTag, showEffort } from './effort.ts';

type Images = NonNullable<Extract<Ask, { act: 'prompt' }>['images']>;
export interface ComposerActions {
  send: (quest: string, text: string, to: string | null, images: Images) => Promise<void>;
  lore: (quest: string) => Promise<Lore>;
  files: (quest: string, query: string) => Promise<string[]>;
  /** Wcześniejsze prompty tej wyprawy, od najstarszego. */
  history: (quest: string) => string[];
  /** Po wysłaniu wracamy do gry, chyba że obok otwarta jest rozmowa. */
  stay: () => boolean;
  trouble: (message: string) => void;
}

interface Hint {
  label: string;
  detail: string;
  /** Tekst do wstawienia albo subagent, który ma dostać zadanie. */
  insert?: string;
  agent?: string;
}

/** Większych Claude nie ogląda: sam zmniejsza je do tylu pikseli na dłuższym boku. */
const MAX_SIDE = 2576;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;

/** Pole promptu. Pisze do wybranej wyprawy, a dla każdej trzyma osobny szkic. */
export class Composer {
  readonly root = el('div', 'composer');
  private bar = button('', 'Enter', () => this.open());
  private invitation = el('span');
  /** Effort widać i na zwiniętym pasku, bo po wysłaniu komendy /effort tylko on zostaje na ekranie. */
  private efforts = [effortTag(), effortTag()] as const;
  private box = el('div', 'box');
  private where = el('span', 'where');
  private chip = el('button', 'chip');
  private input = el('textarea');
  private shelf = el('div', 'shelf');
  private hints = el('ul', 'hints');
  private found: Hint[] = [];
  private picked = 0;
  private asked = 0;
  private quest: Quest | null = null;
  private lore: Lore | null = null;
  private to: string | null = null;
  private images: Images = [];
  /** Wklejone obrazki, które jeszcze się wczytują. */
  private packing: Promise<void> | null = null;
  private drafts = new Map<string, { text: string; to: string | null; images: Images }>();
  private back = 0;
  private actions: ComposerActions;

  constructor(actions: ComposerActions) {
    this.actions = actions;
    this.bar.className = 'bar';
    this.bar.prepend(this.invitation, this.efforts[0]);
    this.box.hidden = this.hints.hidden = true;
    this.hints.id = 'hints';
    this.hints.setAttribute('role', 'listbox');
    this.chip.type = 'button';
    this.chip.title = tr('Zmień adresata (Tab)', 'Change the addressee (Tab)');
    this.chip.onclick = () => {
      this.turn(1);
      this.input.focus();
    };
    this.input.rows = 3;
    this.input.setAttribute('aria-label', 'Prompt');
    this.input.setAttribute('aria-controls', 'hints');
    this.input.onkeydown = (e) => this.key(e);
    this.input.oninput = () => void this.suggest();
    this.input.onpaste = (e) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) e.preventDefault();
      this.attach(files);
    };
    this.box.ondragover = (e) => e.preventDefault();
    this.box.ondrop = (e) => {
      e.preventDefault();
      this.attach([...(e.dataTransfer?.files ?? [])]);
    };
    this.box.append(this.hints, el('div', 'line', this.chip, this.where, this.efforts[1], el('small', '', tr('@ plik lub pomocnik, / komenda, Tab adresat', '@ file or helper, / command, Tab addressee'))), this.input, this.shelf);
    this.root.append(this.bar, this.box);
  }

  get isOpen(): boolean {
    return !this.box.hidden;
  }

  /** Zmiana wyprawy odkłada szkic i wyjmuje ten, który tam czekał. */
  setQuest(quest: Quest | null): void {
    if (quest?.id !== this.quest?.id) {
      if (this.quest) this.drafts.set(this.quest.id, { text: this.input.value, to: this.to, images: this.images });
      const draft = this.drafts.get(quest?.id ?? '');
      this.input.value = draft?.text ?? '';
      this.images = draft?.images ?? [];
      this.to = draft?.to ?? null;
      this.lore = null;
      this.back = 0;
      this.drawShelf();
      this.hideHints();
      if (this.isOpen && quest) void this.learn(quest);
    }
    this.quest = quest;
    this.root.hidden = !quest;
    if (!quest) return this.close();
    this.root.style.setProperty('--banner', bannerOf(quest));
    write(this.where, quest.title);
    write(this.invitation, tr(`Napisz: ${quest.title}`, `Write to: ${quest.title}`));
    for (const tag of this.efforts) showEffort(tag, quest);
    this.address(this.to);
  }

  open(): void {
    if (!this.quest) return;
    this.box.hidden = false;
    this.bar.hidden = true;
    this.input.focus();
    void this.learn(this.quest);
  }

  close(): void {
    this.box.hidden = true;
    this.bar.hidden = false;
    this.input.blur();
  }

  private async learn(quest: Quest): Promise<void> {
    const lore = await this.actions.lore(quest.id).catch(() => null);
    if (this.quest?.id === quest.id) this.lore = lore;
  }

  private address(to: string | null): void {
    this.to = to;
    write(this.chip, to ?? 'Claude');
    const agent = this.lore?.agents.find((a) => a.name === to);
    this.input.placeholder = agent ? tr(`Zleć zadanie: ${agent.description}`, `Give a task: ${agent.description}`) : tr('Co robimy?', 'What are we doing?');
  }

  private turn(step: number): void {
    const own = this.lore?.agents.filter((a) => a.own) ?? [];
    const order = [null, ...(own.length ? own : this.lore?.agents ?? []).map((a) => a.name)];
    this.address(order[(Math.max(0, order.indexOf(this.to)) + step + order.length) % order.length]!);
  }

  private key(e: KeyboardEvent): void {
    // Enter zatwierdza też słowo w edytorach IME i nie może wtedy wysyłać.
    if (e.isComposing) return;
    if (!this.hints.hidden && this.found.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        this.picked = (this.picked + (e.key === 'ArrowDown' ? 1 : -1) + this.found.length) % this.found.length;
        return this.drawHints();
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        return this.accept(this.found[this.picked]!);
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        return this.hideHints();
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void this.submit();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      this.turn(e.shiftKey ? -1 : 1);
    } else if ((e.key === 'ArrowUp' && (this.input.value === '' || this.back > 0)) || (e.key === 'ArrowDown' && this.back > 0)) {
      const history = this.actions.history(this.quest!.id);
      const back = this.back + (e.key === 'ArrowUp' ? 1 : -1);
      if (back > history.length) return;
      e.preventDefault();
      this.back = back;
      this.input.value = back ? history.at(-back)! : '';
    }
  }

  private async submit(): Promise<void> {
    const { quest, to, images, packing } = this;
    const text = this.input.value.trim();
    if (!quest || (!text && !images.length && !packing)) return;
    this.input.value = '';
    this.images = [];
    this.back = 0;
    this.drawShelf();
    this.hideHints();
    this.address(null);
    if (!this.actions.stay()) this.close();
    try {
      // Enter tuż po Ctrl+V też wysyła obrazek: dojdzie do tej samej listy.
      await packing;
      if (text || images.length) await this.actions.send(quest.id, text, to, images);
    } catch (error) {
      // Nie doszło, więc tekst wraca na miejsce, o ile nie piszesz już czegoś nowego.
      this.actions.trouble((error as Error).message);
      if (this.quest?.id !== quest.id) this.drafts.set(quest.id, { text, to, images });
      else if (!this.input.value) {
        this.input.value = text;
        this.images = images;
        this.drawShelf();
        this.address(to);
        this.open();
      }
    }
  }

  /** Podpowiedzi do słowa tuż przed kursorem: „/” na początku to komenda, „@” to plik albo pomocnik. */
  private async suggest(): Promise<void> {
    const mine = ++this.asked;
    const before = this.input.value.slice(0, this.input.selectionStart);
    const command = /^\/([\w:-]*)$/.exec(before)?.[1];
    const mention = /(?:^|\s)@([^\s@]*)$/.exec(before)?.[1];
    if ((command === undefined && mention === undefined) || !this.quest) return this.hideHints();
    if (command !== undefined) {
      const wanted = command.toLowerCase();
      const all = this.lore?.commands ?? [];
      this.found = [...all.filter((c) => c.name.toLowerCase().startsWith(wanted)), ...all.filter((c) => c.name.toLowerCase().indexOf(wanted) > 0)]
        .slice(0, 9).map((c) => ({ label: `/${c.name}`, detail: [c.hint, c.description].filter(Boolean).join('  '), insert: `/${c.name} ` }));
    } else {
      const wanted = mention!.toLowerCase();
      const agents = (this.lore?.agents ?? []).filter((a) => a.name.toLowerCase().includes(wanted)).slice(0, wanted ? 4 : 3);
      // Zanim przyjdzie nowa lista, ze starej zostaje tylko to, co nadal pasuje. Szybki Enter nie wstawi czego innego.
      this.found = this.found.filter((hint) => hint.label.toLowerCase().includes(wanted));
      this.picked = 0;
      this.drawHints();
      const files = await this.actions.files(this.quest.id, mention!).catch(() => []);
      if (mine !== this.asked) return; // W międzyczasie wpisano więcej.
      this.found = [...agents.map((a) => ({ label: a.name, detail: tr(`pomocnik: ${a.description}`, `helper: ${a.description}`), agent: a.name })), ...files.slice(0, 9 - agents.length).map((f) => ({ label: f, detail: '', insert: `@${f} ` }))];
    }
    this.picked = 0;
    this.drawHints();
  }

  private accept({ insert, agent }: Hint): void {
    const caret = this.input.selectionStart;
    const start = this.input.value.slice(0, caret).search(/(?:\/[\w:-]*|@[^\s@]*)$/);
    this.input.setRangeText(insert ?? '', start, caret, 'end');
    if (agent) this.address(agent);
    this.hideHints();
    this.input.focus();
  }

  private drawHints(): void {
    this.hints.hidden = !this.found.length;
    this.hints.replaceChildren(...this.found.map((hint, i) => {
      const row = el('li', '', el('b', '', hint.label), el('small', '', hint.detail));
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(i === this.picked));
      // pointerdown, bo click zabrałby najpierw fokus z pola.
      row.onpointerdown = (e) => {
        e.preventDefault();
        this.accept(hint);
      };
      return row;
    }));
  }

  private hideHints(): void {
    this.asked++;
    this.found = [];
    this.hints.hidden = true;
  }

  /** Zanim obrazek się wczyta, możesz być już przy innej wyprawie. Trafi do tej, w której go wklejono. */
  private attach(files: File[]): void {
    const mine = this.load(files, this.images, this.packing).finally(() => {
      if (this.packing === mine) this.packing = null;
      this.drawShelf();
    });
    this.packing = mine;
  }

  private async load(files: File[], images: Images, earlier: Promise<void> | null): Promise<void> {
    await earlier;
    for (const file of files) {
      try {
        if (images.length >= MAX_IMAGES) throw new Error(tr(`Do promptu mieści się ${MAX_IMAGES} obrazków.`, `A prompt can hold ${MAX_IMAGES} images.`));
        images.push(await pack(file));
      } catch (error) {
        this.actions.trouble((error as Error).message);
      }
    }
  }

  private drawShelf(): void {
    this.shelf.hidden = !this.images.length;
    this.shelf.replaceChildren(...this.images.map((image, i) => {
      const picture = el('img');
      picture.src = `data:${image.type};base64,${image.data}`;
      picture.alt = tr(`Obrazek ${i + 1}`, `Image ${i + 1}`);
      const remove = button('', null, () => {
        this.images = this.images.filter((other) => other !== image);
        this.drawShelf();
        this.input.focus();
      });
      remove.title = remove.ariaLabel = tr(`Usuń obrazek ${i + 1}`, `Remove image ${i + 1}`);
      remove.append(picture);
      return remove;
    }));
  }
}

/** Obrazek gotowy do wysłania. Zrzut z ekranu Retina bywa cięższy niż limit, więc zamiast go odrzucać, zmniejszamy. */
async function pack(file: File): Promise<Images[number]> {
  if (!IMAGE_TYPES.some((type) => type === file.type)) throw new Error(tr('Wkleić można obrazki PNG, JPEG, GIF i WebP. Zwykły plik wskaż przez @.', 'You can paste PNG, JPEG, GIF and WebP images. Point to other files with @.'));
  const picture = file.size > MAX_IMAGE_BYTES ? await shrink(file) : file;
  if (picture.size > MAX_IMAGE_BYTES) throw new Error(tr('Ten obrazek jest za duży. Zmniejsz go albo wytnij fragment.', 'This image is too large. Make it smaller or cut out a part.'));
  const url = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(new Error(tr('Nie udało się odczytać tego obrazka.', 'Could not read this image.')));
    reader.readAsDataURL(picture);
  });
  return { type: picture.type as Images[number]['type'], data: url.slice(url.indexOf(',') + 1) };
}

async function shrink(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file).catch(() => { throw new Error(tr('Nie udało się odczytać tego obrazka.', 'Could not read this image.')); });
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = new OffscreenCanvas(Math.round(picture.width * scale), Math.round(picture.height * scale));
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
}
