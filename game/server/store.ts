import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { tr } from '../../shared/lang.ts';
import type { Effort, EngineKind, Model, Outfit, Quest } from '../shared/protocol.ts';
import { type Tally, newTally } from './allowance.ts';
import { type Hero, newHero } from '../shared/rpg.ts';

export interface SavedQuest {
  quest: Quest;
  cwd: string;
  proofs: string[];
  /** Poziom effort wybrany dla tej wyprawy; bez niego rządzą ustawienia Claude Code. */
  effort?: Effort | null;
}
interface Saved {
  version: 1;
  hero: Hero;
  quests: SavedQuest[];
  engine: EngineKind;
  allowance: Tally;
  /** Kogo zatrzymał ostatni postój. Tylko oni ruszają sami po odnowieniu. */
  halted: string[];
  /** Nie usypiaj Maca, gdy ktoś pracuje. */
  awake: boolean;
  outfit: Outfit;
  models: Model[];
}

const newOutfit = (): Outfit => ({ model: null, effort: null, mode: 'default' });
const SAVE_DELAY_MS = 400;

/** Stan gry na dysku. Bez pliku (demo i testy) żyje tylko w pamięci. */
export class Store {
  data: Saved = { version: 1, hero: newHero(), quests: [], engine: 'installed', allowance: newTally(), halted: [], awake: true, outfit: newOutfit(), models: [] };
  /** Co powiedzieć graczowi, gdy zapisu nie dało się odczytać. */
  trouble: string | null = null;
  private file: string | null;
  private timer: NodeJS.Timeout | null = null;

  constructor(file: string | null) {
    this.file = file;
    if (!file) return;
    let raw: string;
    try {
      raw = readFileSync(file, 'utf8');
    } catch {
      return; // Pierwsze uruchomienie.
    }
    try {
      const saved = JSON.parse(raw) as Partial<Saved>;
      if (saved.version !== 1) throw new Error(tr(`nieznana wersja zapisu: ${saved.version}`, `unknown save version: ${saved.version}`));
      const hero = { ...newHero(), ...saved.hero };
      hero.tally = { ...newHero().tally, ...hero.tally };
      this.data = { ...this.data, ...saved, hero, allowance: newTally(saved.allowance), outfit: { ...newOutfit(), ...saved.outfit } };
    } catch (error) {
      // Uszkodzonego zapisu nie nadpisujemy: może da się go odratować.
      const aside = `${file}.uszkodzony-${Date.now()}`;
      renameSync(file, aside);
      this.trouble = tr(`Zapis gry był nieczytelny (${error instanceof Error ? error.message : String(error)}). Leży teraz w ${aside}, a gra zaczyna od nowa.`, `The saved game was unreadable (${error instanceof Error ? error.message : String(error)}). It is now in ${aside}, and the game starts over.`);
    }
  }

  save(): void {
    if (this.file) this.timer ??= setTimeout(() => this.flush(), SAVE_DELAY_MS);
  }

  /** Najpierw plik obok, potem podmiana: przerwany zapis nie zniszczy poprzedniego. */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    const fresh = `${this.file}.nowy`;
    writeFileSync(fresh, JSON.stringify(this.data), { mode: 0o600 });
    renameSync(fresh, this.file);
  }
}
