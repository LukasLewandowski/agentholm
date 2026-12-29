import { randomBytes } from 'node:crypto';
import { sep } from 'node:path';
import { tr } from '../../shared/lang.ts';
import { BANNERS } from '../../shared/protocol.ts';
import { HEROES, leastUsed } from '../../shared/looks.ts';
import { clip } from '../../shared/tools.ts';
import type { Deed, Effort, Engines, Gives, Limit, Quest, Reward, ServerMessage } from '../shared/protocol.ts';
import { DEEDS, RELICS, canLearn, pickRelic, rarityFor } from '../shared/rpg.ts';
import { type Stop, whyStopped } from '../shared/allowance.ts';
import type { Act, ActOf } from './acts.ts';
import { type Tally, allowanceOf, choose, decide, fromUsage, lift, observe, unmetered } from './allowance.ts';
import type { Feat } from './deeds.ts';
import { enginePath } from './engine.ts';
import { type Lands, checkFolder, searchFiles, shorten } from './lands.ts';
import { type RunAgent, Session } from './session.ts';
import type { Store } from './store.ts';
import { World, headline } from './world.ts';

/** Każdy proces Claude Code zajmuje kilkaset MB, więc bezczynny idzie spać. */
const SLEEP_AFTER_MS = 15 * 60_000;
const MINUTE = 60_000;
const FILES_FRESH_MS = 8000;
/** Zegary Claude i tego komputera mogą się trochę różnić, a zbyt wczesny prompt zostałby odrzucony. */
const RESUME_AFTER_MS = 30_000;
/** Na dłuższe czekanie szkoda baterii: praca ruszy, gdy Mac się obudzi. */
const LONGEST_WAIT_MS = 5 * 60 * MINUTE;
/** Komenda w tle bywa serwerem, który nigdy się nie kończy. */
const LONGEST_ERRAND_MS = 60 * MINUTE;
const MAX_QUESTS = 24;
const MAX_CHRONICLE = 300;
const untitled = () => tr('Nowa wyprawa', 'New quest');
/** Zapisana wyprawa mogła dostać to imię w drugim języku. */
const UNNAMED = ['Nowa wyprawa', 'New quest'];
/** Rycerzem jest gracz. */
const LEADERS = HEROES.filter((species) => species !== 'knight');

export interface GuildOptions {
  run: RunAgent;
  store: Store;
  lands: Lands;
  engines: Engines;
  emit: (message: ServerMessage) => void;
  demo?: boolean;
  /** Trzyma komputer na nogach albo pozwala mu zasnąć. */
  awake?: (on: boolean) => void;
  resumeAfterMs?: number;
}

interface Band {
  quest: Quest;
  cwd: string;
  world: World;
  session: Session;
  /** Historia sprzed uruchomienia gry, wczytywana przy pierwszym otwarciu. */
  recalled: Promise<void> | null;
  files: { at: number; list: Promise<string[]> } | null;
}

/** Wszystkie wyprawy naraz i rycerz, który je zleca. */
export class Guild {
  invite: string | null = null;
  private bands = new Map<string, Band>();
  private options: GuildOptions;
  private limit: Limit | null = null;
  private nightWatch: NodeJS.Timeout;
  /** Postój na progu zużycia planu. Dopóki trwa, nikt nie zaczyna pracy. */
  private stop: Stop | null = null;
  /** Kto już przeczytał w rozmowie, dlaczego stoi. */
  private told: Set<string>;
  private renewal: NodeJS.Timeout | undefined;
  /** Okno się odnowiło i zaraz ruszą ci, których zatrzymał próg. */
  private resuming: NodeJS.Timeout | undefined;
  private shown = '';
  private askedAt = 0;

  constructor(options: GuildOptions) {
    this.options = options;
    this.told = new Set(options.store.data.halted);
    // Postój sprzed restartu trwa dalej, a nie zaczyna się od nowa.
    this.stop = decide(options.store.data.allowance, Date.now());
    for (const { quest, cwd, proofs, effort } of options.store.data.quests) {
      // Numery wpisów liczą się od nowa, więc dawne „nieprzeczytane” nic już nie znaczą.
      const { world } = this.enlist({ ...quest, stopped: quest.stopped ?? null, state: 'asleep', effort: null, errands: 0, unread: [] }, cwd, proofs, effort);
      void this.look(world, cwd);
    }
    this.nightWatch = setInterval(() => {
      this.lull();
      this.reckon();
      void this.gauge();
      this.guard();
    }, MINUTE);
    this.nightWatch.unref();
    this.reckon(true);
  }

  get engines(): Engines {
    return this.options.engines;
  }

  get quests(): Quest[] {
    return [...this.bands.values()].map((band) => band.quest);
  }

  snapshot(): ServerMessage {
    const { outfit, models } = this.options.store.data;
    const worlds = [...this.bands.values()].map(({ world }) => world.snapshot());
    return {
      type: 'snapshot', quests: this.quests, actors: worlds.flatMap((w) => w.actors), petitions: worlds.flatMap((w) => w.petitions),
      hero: this.options.store.data.hero, engines: this.options.engines, limit: this.limit, allowance: allowanceOf(this.options.store.data.allowance, Date.now()), awake: this.options.store.data.awake, demo: this.options.demo ?? false, outfit, models, invite: this.invite,
    };
  }

  /** Wyprawa w tym folderze: istniejąca albo nowa, żeby po starcie z terminala od razu pisać. */
  async welcome(path: string, resume: string | null = null): Promise<string> {
    const cwd = await checkFolder(path);
    const known = [...this.bands.values()].find((band) => (resume ? band.quest.sessionId === resume : band.cwd === cwd));
    this.invite = known?.quest.id ?? await this.embark({ act: 'embark', path: cwd, title: '', branch: null, from: null, resume, task: '', model: null, effort: null, mode: 'default' });
    this.options.emit({ type: 'invite', quest: this.invite });
    return this.invite;
  }

  async act(message: Act): Promise<unknown> {
    const { store, lands } = this.options;
    const { hero } = store.data;
    switch (message.act) {
      case 'prompt': return this.prompt(message);
      case 'verdict': return this.band(message.id.slice(0, message.id.indexOf(':'))).session.answer(message.id, message.verdict);
      case 'interrupt': return this.band(message.quest).session.interrupt();
      case 'dismiss': return this.band(message.actor.split('/')[0]!).session.dismiss(message.actor);
      case 'read': return this.read(this.band(message.quest));
      case 'seen': return this.band(message.quest).world.seen(message.ids);

      case 'projects': return lands.projects([...this.bands.values()].map(({ cwd, quest }) => ({ cwd, at: quest.touchedAt })));
      case 'folders': return lands.folders(message.typed);
      case 'survey': return lands.survey(this.options.demo ? message.path : await checkFolder(message.path));
      case 'embark': {
        const { model, effort, mode } = message;
        const quest = await this.embark(message);
        store.data.outfit = { model, effort, mode };
        store.save();
        this.shareOutfit();
        return quest;
      }
      case 'welcome': return this.welcome(message.path, message.resume);
      case 'rename': return this.band(message.quest).world.update({ title: message.title });
      case 'tune': return this.band(message.quest).session.tune(message);
      case 'finish': return this.finish(message);
      case 'lore': return this.band(message.quest).session.lore();
      case 'files': return this.findFiles(this.band(message.quest), message.query);
      case 'changes': return lands.changes(this.band(message.quest).cwd);

      case 'learn':
        if (!canLearn(hero, message.talent)) throw new Error(tr('Tego talentu jeszcze nie możesz rozwinąć.', 'You cannot improve this talent yet.'));
        hero.talents[message.talent] = (hero.talents[message.talent] ?? 0) + 1;
        return this.shareHero();
      case 'wear':
        if (message.relic === null) delete hero.worn[message.slot];
        else if (hero.relics.includes(message.relic) && RELICS[message.relic]?.slot === message.slot) hero.worn[message.slot] = message.relic;
        else throw new Error(tr('Nie masz takiego reliktu.', 'You do not have this relic.'));
        return this.shareHero();
      case 'trial':
        hero.wave = Math.max(hero.wave, message.wave);
        return this.shareHero();
      case 'engine': {
        store.data.engine = this.options.engines.chosen = message.kind;
        store.save();
        // Zajęci dokończą na starym silniku, a wolni obudzą się już na nowym.
        for (const { session } of this.bands.values()) if (session.idle) session.close();
        return this.options.emit({ type: 'engines', engines: this.options.engines });
      }
      case 'share': return this.note(choose(store.data.allowance, message.window, message.share));
      case 'resume': return this.note({ ...store.data.allowance, resume: message.on });
      case 'awake':
        store.data.awake = message.on;
        store.save();
        this.guard();
        return this.options.emit({ type: 'awake', awake: message.on });
      case 'onward': return this.note(lift(store.data.allowance, Date.now()));
    }
  }

  close(): void {
    clearInterval(this.nightWatch);
    clearTimeout(this.renewal);
    clearTimeout(this.resuming);
    for (const { session } of this.bands.values()) session.close();
    this.remember();
    this.options.awake?.(false);
    this.options.store.flush();
  }

  private band(id: string): Band {
    const band = this.bands.get(id);
    if (!band) throw new Error(tr('Tej wyprawy już nie ma.', 'This quest is gone.'));
    return band;
  }

  private enlist(quest: Quest, cwd: string, proofs: string[] = [], effort: Effort | null = null): Band {
    const { run, engines, store } = this.options;
    const world = new World(quest, cwd, {
      emit: (message) => {
        this.options.emit(message);
        this.guard();
        if (message.type !== 'quest') return;
        this.remember();
        if (message.quest.state === 'busy') void this.gauge();
      },
      onFeat: (feat) => this.reward(quest.id, feat),
      onLimit: (limit) => {
        this.limit = limit.blocked || limit.used !== null ? limit : null;
        this.options.emit({ type: 'limit', limit: this.limit });
      },
      onUse: (use) => this.note(observe(this.options.store.data.allowance, use, Date.now())),
      onStir: () => {
        this.reckon();
        if (this.stop) this.halt(band);
      },
      onGit: (since) => void this.look(world, cwd, since),
    }, proofs);
    const session = new Session({
      run, world, cwd, engine: () => enginePath(engines), effort,
      onModels: (models) => {
        // Pusta lista niczego nie uczy, a tę samą dostajemy przy każdej pobudce.
        if (!models.length || JSON.stringify(models) === JSON.stringify(store.data.models)) return;
        store.data.models = models;
        store.save();
        this.shareOutfit();
      },
    });
    const band: Band = { quest, cwd, world, session, recalled: null, files: null };
    this.bands.set(quest.id, band);
    return band;
  }

  private async embark({ path, title, branch, from, resume, task, model, effort, mode }: ActOf<'embark'>): Promise<string> {
    const { lands, demo, emit } = this.options;
    if (task.trim()) this.refuse();
    if (this.bands.size >= MAX_QUESTS) throw new Error(tr(`W obozie mieści się ${MAX_QUESTS} wypraw. Zakończ którąś.`, `The encampment holds ${MAX_QUESTS} quests. Finish one of them.`));
    const twin = resume && this.quests.find((q) => q.sessionId === resume);
    if (twin) throw new Error(tr(`Tę rozmowę prowadzi już wyprawa „${twin.title}”.`, `The quest “${twin.title}” already runs this conversation.`));
    const folder = demo ? path : await checkFolder(path);
    const cwd = branch ? await lands.fork(folder, branch, from) : folder;
    const place = await lands.locate(cwd);
    const talk = resume ? (await lands.survey(cwd)).talks.find((t) => t.id === resume) : null;
    const { quest, world } = this.enlist({
      id: randomBytes(6).toString('base64url').replace(/^-/, '_'), title: title || titleOf(task) || (talk && clip(talk.title, 60)) || untitled(),
      project: place.name, path: shorten(cwd), branch: place.branch, worktree: place.worktree,
      species: leastUsed(LEADERS, this.quests.map((q) => q.species), cwd), color: leastUsed(BANNERS.map((_, i) => i), this.quests.map((q) => q.color), cwd),
      state: 'asleep', stopped: null, errands: 0, model, mode, effort: null, sessionId: resume, context: null, cost: 0, objectives: [], unread: [], tests: null, xp: 0, touchedAt: Date.now(),
    }, cwd, [], effort);
    emit({ type: 'quest', quest });
    for (const actor of world.snapshot().actors) emit({ type: 'actor', actor });
    this.remember();
    const { session } = this.band(quest.id);
    if (task.trim()) {
      const sent = session.prompt(task, null);
      // Próg mógł paść, gdy powstawał worktree.
      this.reckon();
      await sent;
    }
    // Budzimy od razu, żeby podpowiedzi komend i pierwszy prompt nie czekały na start.
    else session.start().catch(() => {});
    return quest.id;
  }

  private async prompt({ quest: id, text, to, images }: ActOf<'prompt'>): Promise<void> {
    const { quest, world, session } = this.band(id);
    this.refuse();
    await this.read(this.band(id));
    this.refuse();
    if (UNNAMED.includes(quest.title) && !text.startsWith('/')) world.update({ title: titleOf(text) || untitled() });
    await session.prompt(text, to, images);
  }

  /** Agent sam przełącza gałęzie, a Ty możesz to zrobić w terminalu, więc podpis wyprawy i ciche commity czytamy z repo. */
  private async look(world: World, cwd: string, since: number | null = null): Promise<void> {
    const { lands } = this.options;
    const place = await lands.locate(cwd).catch(() => null);
    if (place?.branch) world.update({ branch: place.branch });
    const tip = since === null ? null : await lands.tip(cwd).catch(() => null);
    // Git zapisuje czas w pełnych sekundach.
    if (tip && this.bands.has(world.quest.id) && tip.at > since! - 1000) world.committed(tip.hash, tip.subject);
  }

  private async read(band: Band): Promise<Gives['read']> {
    const { quest, world, cwd } = band;
    band.recalled ??= quest.sessionId && !world.snapshot().entries.length
      ? this.options.lands.history(quest.sessionId, cwd).then((messages) => world.recall(messages), () => world.notice(tr('Nie udało się wczytać wcześniejszej rozmowy.', 'Could not load the earlier conversation.')))
      : Promise.resolve();
    await band.recalled;
    return world.snapshot().entries;
  }

  private async findFiles(band: Band, query: string): Promise<string[]> {
    if (!band.files || Date.now() - band.files.at > FILES_FRESH_MS) band.files = { at: Date.now(), list: this.options.lands.files(band.cwd) };
    return searchFiles(await band.files.list, query);
  }

  /** Koniec wyprawy. Rozmowa zostaje na dysku, więc zawsze da się do niej wrócić. */
  private async finish({ quest: id, success, removeWorktree }: ActOf<'finish'>): Promise<Reward> {
    const { quest, session, cwd, world } = this.band(id);
    const { store, lands, emit } = this.options;
    const guest = removeWorktree && [...this.bands.values()].find((band) => band.quest !== quest && (band.cwd + sep).startsWith(cwd + sep));
    if (guest) throw new Error(tr(`W tym worktree jest też wyprawa „${guest.quest.title}”. Najpierw zakończ ją albo zostaw folder.`, `The quest “${guest.quest.title}” is in this worktree too. Finish it first or keep the folder.`));
    session.close();
    if (removeWorktree) await lands.unfork(cwd);
    const { hero } = store.data;
    // Nagroda należy się za zrobioną pracę, a nie za samo założenie i zamknięcie wyprawy.
    const proven = success && (quest.xp > 0 || world.snapshot().entries.some((e) => e.type === 'say' && e.final));
    let relic: string | null = null;
    const before = quest.xp;
    if (proven) {
      relic = pickRelic(hero.relics, rarityFor(before), Math.random());
      if (relic) hero.relics.push(relic);
      this.reward(id, { kind: 'quest', text: quest.title });
    }
    this.bands.delete(id);
    if (this.invite === id) this.invite = null;
    emit({ type: 'farewell', id });
    this.remember();
    this.guard();
    return { xp: quest.xp - before, relic };
  }

  private reward(id: string, feat: Feat): void {
    const { quest, world } = this.band(id);
    const { hero } = this.options.store.data;
    const { xp } = DEEDS[feat.kind];
    const deed: Deed = { ...feat, xp, at: Date.now(), quest: id, project: quest.project };
    hero.xp += xp;
    hero.tally[feat.kind]++;
    hero.chronicle.push({ kind: feat.kind, text: feat.text, project: quest.project, xp, at: deed.at });
    hero.chronicle.splice(0, hero.chronicle.length - MAX_CHRONICLE);
    world.deed(feat, xp);
    this.options.emit({ type: 'deed', deed, hero });
    this.remember();
  }

  private shareHero(): void {
    const { store, emit } = this.options;
    emit({ type: 'hero', hero: store.data.hero });
    store.save();
  }

  private shareOutfit(): void {
    const { outfit, models } = this.options.store.data;
    this.options.emit({ type: 'outfit', outfit, models });
  }

  private remember(): void {
    const { store } = this.options;
    store.data.quests = [...this.bands.values()].map(({ quest, cwd, world, session }) => ({ quest, cwd, proofs: [...world.ledger.proofs], effort: session.effort }));
    store.save();
  }

  private note(tally: Tally): void {
    const { store } = this.options;
    store.data.allowance = tally;
    store.save();
    this.reckon();
  }

  /** Jedyne miejsce, które zaczyna i kończy postój. Można je wołać zawsze: kto już stoi, tego nie rusza. */
  private reckon(quiet = false): void {
    const now = Date.now();
    const allowance = allowanceOf(this.options.store.data.allowance, now);
    const { stop } = allowance;
    const ended = stop ? null : this.stop;
    if (stop && !this.stop) this.told.clear();
    this.stop = stop;
    // Tylko odnowienie rusza wyprawy. Kto sam zniósł postój, sam też decyduje, co dalej.
    if (ended?.until && ended.until <= now && allowance.resume) this.resumeSoon();
    const seen = JSON.stringify(allowance);
    if (seen !== this.shown && !quiet) this.options.emit({ type: 'allowance', allowance });
    this.shown = seen;
    if (stop) for (const band of this.bands.values()) if (band.session.working && band.quest.stopped !== 'limit') this.halt(band);
    clearTimeout(this.renewal);
    if (stop?.until) this.renewal = setTimeout(() => this.reckon(), stop.until - now).unref();
    this.guard();
  }

  private resumeSoon(): void {
    clearTimeout(this.resuming);
    this.resuming = setTimeout(() => {
      this.resuming = undefined;
      if (this.options.store.data.allowance.resume) {
        for (const { quest, world } of this.halted()) {
          this.prompt({ act: 'prompt', quest: quest.id, text: tr('Limit planu się odnowił. Dokończ przerwaną pracę.', 'The plan limit has renewed. Go on with the interrupted work.'), to: null, images: [] })
            .catch((error: unknown) => world.notice(error instanceof Error ? error.message : String(error), true));
        }
      }
      this.guard();
    }, this.options.resumeAfterMs ?? RESUME_AFTER_MS).unref();
  }

  /** Zatrzymani przez ostatni postój, których gracz nie wziął jeszcze w swoje ręce. */
  private halted(): Band[] {
    return [...this.bands.values()].filter(({ quest }) => quest.stopped === 'limit' && this.told.has(quest.id));
  }

  /** Wołane po każdej zmianie w obozie, bo decyzja jest tania, a komputer zasypia minutę po ostatnim ruchu. */
  private guard(): void {
    this.options.awake?.(this.options.store.data.awake && this.needed());
  }

  private needed(): boolean {
    const now = Date.now();
    if (this.resuming) return true;
    const { stop } = this;
    if (stop?.until && this.options.store.data.allowance.resume && stop.until - now <= LONGEST_WAIT_MS && this.halted().length) return true;
    return [...this.bands.values()].some(({ quest, session, world }) =>
      (session.working && !world.waiting) || (quest.errands > 0 && now - quest.touchedAt < LONGEST_ERRAND_MS));
  }

  private halt({ quest, world, session }: Band): void {
    if (!this.told.has(quest.id)) world.notice(whyStopped(this.stop!, this.options.store.data.allowance.resume), true);
    this.told.add(quest.id);
    this.options.store.data.halted = [...this.told];
    this.options.store.save();
    // Kto nie reaguje na przerwanie, nie może po cichu zużywać planu dalej. Rozmowa zostaje na dysku.
    session.interrupt('limit').catch(() => session.close());
  }

  /** Wyjątek trafia na ekran gracza, a jego tekst zostaje w polu. */
  private refuse(): void {
    this.reckon();
    if (this.stop) throw new Error(`${whyStopped(this.stop, this.options.store.data.allowance.resume)} ${tr('Esc, a potem L: pracuj mimo to.', 'To go on anyway, press Esc and then L.')}`);
  }

  /** Raz na minutę, dopóki ktoś pracuje, i tylko przez proces, który już działa. */
  private async gauge(): Promise<void> {
    const now = Date.now();
    const band = now - this.askedAt < MINUTE - 1000 ? null : [...this.bands.values()].find(({ session }) => session.working && session.awake);
    if (!band) return;
    this.askedAt = now;
    const answer = await band.session.usage();
    if (answer === null) return;
    const { allowance } = this.options.store.data;
    const use = fromUsage(answer);
    this.note(use ? observe(allowance, use, Date.now()) : unmetered(allowance));
  }

  private lull(): void {
    for (const { quest, session } of this.bands.values()) if (session.idle && Date.now() - quest.touchedAt > SLEEP_AFTER_MS) session.close();
  }
}

/** Pierwsze zdanie zadania; gdy jest zbyt krótkie („Cześć!”), początek całości. */
export function titleOf(task: string): string {
  const first = headline(task).replace(/[.:]$/, '');
  return clip(first.length < 12 ? task : first, 60);
}
