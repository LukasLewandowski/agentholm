import '@fontsource/grenze/400.css';
import '@fontsource/grenze/600.css';
import '@fontsource-variable/grenze-gotisch';
import '../../shared/support.css';
import './style.css';
import * as THREE from 'three';
import { startScreen } from '../../src/token.ts';
import { BOARD, localTo } from '../../src/world/layout.ts';
import { ModelLibrary } from '../../src/world/models.ts';
import { Particles } from '../../src/world/particles.ts';
import { portrait } from '../../src/world/portraits.ts';
import { frame } from '../../src/world/render/frame.ts';
import { Stage } from '../../src/world/stage.ts';
import { Village } from '../../src/world/village.ts';
import type { Ask } from '../server/acts.ts';
import { tr } from '../../shared/lang.ts';
import { placeName } from '../../shared/protocol.ts';
import { whyStopped } from '../shared/allowance.ts';
import type { Actor, Quest, ServerMessage } from '../shared/protocol.ts';
import { WORKS, growthOf, levelOf } from '../shared/rpg.ts';
import { Sound } from './audio.ts';
import { Glory } from './glory.ts';
import { Growth } from './growth.ts';
import { Pointer } from './pointer.ts';
import { Server } from './net.ts';
import { Player } from './player.ts';
import { VIEWS, type ViewName, onPrefs, prefs, setPrefs } from './prefs.ts';
import { State, moodOf, scrollOf } from './state.ts';
import { Trial } from './trial.ts';
import { View } from './view.ts';
import { Board } from './ui/board.ts';
import { Composer } from './ui/composer.ts';
import { el, modalOpen, write } from './ui/dom.ts';
import { askFinish } from './ui/finish.ts';
import { Hud } from './ui/hud.ts';
import { Labels } from './ui/labels.ts';
import { Menu } from './ui/menu.ts';
import { Petitions } from './ui/petition.ts';
import { Reader } from './ui/reader.ts';
import { Sheet } from './ui/sheet.ts';
import { Talk } from './ui/talk.ts';
import { Toasts, showReward } from './ui/toasts.ts';

const REACH = 3.6;
/** Z tej odległości działa klawisz E przy tablicy, bramie areny i warsztatach. */
const SPOT_REACH = 2.7;
/** W bliskich widokach klik zagaduje najwyżej z tej odległości. Dalej to już zamach mieczem. */
const HAIL_REACH = 9;
const ACTIVE = 'agentholm-wyprawa';
/** Tyle bez ruchu i pracy, i scena rysuje się rzadziej. */
const REST_AFTER_MS = 25_000;

const stage = new Stage(document.querySelector<HTMLCanvasElement>('#world')!);
const models = await ModelLibrary.load();
const village = new Village(stage, models);
const player = new Player(models, new THREE.Vector3(2.6, 0, 10.4));
/** Iskry i kurz walki mają własny zegar, bo w chwili ciosu czas dla nich staje, a dla obozu nie. */
const sparks = new Particles(900, true);
const dust = new Particles(160, false, 'smoke');
sparks.points.renderOrder = 4;
dust.points.renderOrder = 1;
const sound = new Sound();
const glory = new Glory(village.fx.glow);
const growth = new Growth(village.fx);
const trial = new Trial(stage, player, sparks, dust, {
  play: (cue, power, at) => sound.play(cue, power, at),
  record: (wave) => { if (wave > state.hero.wave) act({ act: 'trial', wave }); },
});
stage.scene.add(player.root, player.trail.mesh, sparks.points, dust.points, trial.group, glory.mesh, growth.root);
stage.controls.enablePan = false;
stage.controls.minDistance = 7;
stage.controls.maxDistance = 45;
stage.controls.target.copy(player.root.position).setY(1.7);
stage.camera.position.copy(player.root.position).add(new THREE.Vector3(1.2, 8.6, 17.5));
/** W bliskich widokach klik uderza, a poza areną zagaduje tego, na kogo rycerz patrzy. */
const view = new View(stage, player, (ray) => {
  const id = trial.active || trial.under(ray) ? null : pointer.nearestTo(ray, village.figures);
  if (id && village.figures.get(id)!.root.position.distanceTo(player.position) < HAIL_REACH) approach(id);
  else player.attack();
});

const state = new State();
const talks = new Map<string, Talk>();
const loading = new Set<string>();
let nearest: string | null = null;
let spot: Spot | null = null;
let fighting = false;
let touched = performance.now();

interface Spot { at: THREE.Vector3; label: string; use: () => void; open?: () => boolean }
/** Miejsca, w których coś się robi. Każde z nich ma też klawisz działający zewsząd. */
const SPOTS: Spot[] = [
  { at: BOARD.at.clone().setY(3.2), label: tr('Nowa wyprawa', 'New quest'), use: embark },
  { at: localTo('arena', 0, 5.8).setY(2.6), label: tr('Próba na arenie', 'Arena trial'), use: () => trial.begin() },
  { at: localTo('library', 0, 3.4).setY(3.4), label: tr('Kronika', 'Chronicle'), use: () => sheet.open(state.hero, 'chronicle') },
  { at: localTo('forge', 0, 1.6).setY(2.7), label: tr('Relikty', 'Relics'), use: () => sheet.open(state.hero, 'relics') },
  { at: localTo('tavern', 0, 0.8).setY(2.7), label: tr('Talenty', 'Talents'), use: () => sheet.open(state.hero, 'talents') },
  { at: localTo('portal', 0, 0.8).setY(3), label: tr('Zakończ wyprawę', 'Finish the quest'), use: finish, open: () => state.quest !== null },
];

const server = new Server(receive, (link) => hud.setLink(link));
const complain = (error: unknown) => toasts.trouble((error as Error).message);
const act = (ask: Ask) => void server.ask(ask).catch(complain);
const face = (quest: Quest) => portrait(stage.renderer, models, stage.scene.environment, quest.species, quest.color);
const knight = () => portrait(stage.renderer, models, stage.scene.environment, 'knight', player.cloak);

const toasts = new Toasts();
const reader = new Reader({
  seen: (quest, ids) => act({ act: 'seen', quest, ids }),
  changes: (quest) => server.ask({ act: 'changes', quest }),
  lore: (quest) => server.ask({ act: 'lore', quest }),
  tune: (quest, patch) => act({ act: 'tune', quest, ...patch }),
  rename: (quest, title) => act({ act: 'rename', quest, title }),
  interrupt, finish,
});
const petitions = new Petitions((id, verdict) => act({ act: 'verdict', id, verdict }), pick);
const composer = new Composer({
  send: async (quest, text, to, images) => { await server.ask({ act: 'prompt', quest, text, to, images }); },
  lore: (quest) => server.ask({ act: 'lore', quest }),
  files: (quest, query) => server.ask({ act: 'files', quest, query }),
  history: (quest) => talks.get(quest)?.prompts() ?? [],
  stay: () => reader.isOpen,
  trouble: (message) => toasts.trouble(message),
});
const board = new Board({
  projects: () => server.ask({ act: 'projects' }),
  folders: (typed) => server.ask({ act: 'folders', typed }),
  survey: (path) => server.ask({ act: 'survey', path }),
  embark: async (request) => {
    pick(await server.ask(request));
    sound.play('depart');
  },
  quests: () => [...state.quests.values()],
  outfit: () => state,
});
const sheet = new Sheet(knight, { learn: (talent) => act({ act: 'learn', talent }), wear: (slot, relic) => act({ act: 'wear', slot, relic }) });
const start = startScreen();
const menu = new Menu(stage, {
  engine: (kind) => act({ act: 'engine', kind }), engines: () => state.engines,
  share: (window, share) => act({ act: 'share', window, share }), allowance: () => state.allowance,
  resume: (on) => act({ act: 'resume', on }), awake: (on) => act({ act: 'awake', on }), isAwake: () => state.awake,
  leave: start ? () => { location.href = start; } : null,
});
const hud = new Hud(face, { pick: (quest) => (quest === state.active ? greet(quest) : pick(quest)), embark, read: () => reader.openLatest(), trial: () => trial.begin(), sheet: () => sheet.open(state.hero), menu: () => menu.open(), onward });
const contest = trial.root.querySelectorAll('.tide, .vitals');
const labels = new Labels(approach, () => [hud.root, composer.root, petitions.root, toasts.root, ...(trial.active ? contest : [])]);
const speed = el('output', 'speed');
document.body.append(labels.root, view.root, trial.root, hud.root, reader.root, petitions.root, composer.root, toasts.root, speed, board.root, sheet.root, menu.root);
onPrefs(() => {
  document.body.style.setProperty('--text', String(prefs.text));
  speed.hidden = !prefs.showFps;
  labels.view = prefs.view;
  view.set(prefs.view);
});

/** Przełącza rozmowę na inną wyprawę. Jej wolny bohater od razu rusza za Tobą. */
function pick(id: string | null): void {
  state.active = id;
  sessionStorage.setItem(ACTIVE, id ?? '');
  for (const actor of state.actors.values()) seat(actor);
  if (id && !talks.has(id)) void load(id);
  refresh();
}

async function load(id: string): Promise<void> {
  if (loading.has(id)) return;
  loading.add(id);
  const entries = await server.ask({ act: 'read', quest: id }).catch(() => null);
  loading.delete(id);
  if (!entries || !state.quests.has(id)) return;
  talks.set(id, new Talk(entries, (scroll) => reader.open(scroll), (entry) => state.quests.get(id)?.unread.includes(entry) ?? false));
  refresh();
}

/** Najpierw odbierasz zwój, a dopiero potem zlecasz następne zadanie. */
function greet(id: string): void {
  pick(id);
  if (state.quest?.unread.length) reader.openLatest();
  else composer.open();
}

function approach(actorId: string): void {
  const actor = state.actors.get(actorId);
  if (!actor) return;
  if (actor.role === 'hero') return greet(actor.quest);
  pick(actor.quest);
  reader.open('talk');
}

function embark(): void {
  void board.open(state.quest);
}

function interrupt(): void {
  if (state.quest?.state === 'busy') act({ act: 'interrupt', quest: state.quest.id });
}

/** Pracuj mimo progu zużycia planu, aż okno się odnowi. */
function onward(): void {
  if (state.allowance.stop) act({ act: 'onward' });
}

function finish(): void {
  const { quest } = state;
  if (!quest) return;
  askFinish(quest, state.hero.relics, server.ask({ act: 'changes', quest: quest.id }), async (success, removeWorktree) => {
    const { relic } = await server.ask({ act: 'finish', quest: quest.id, success, removeWorktree });
    sound.play(relic ? 'relic' : 'depart');
    if (relic) showReward(relic, () => act({ act: 'wear', slot: relic.split('-')[0] as 'cloak' | 'blade' | 'aura', relic }));
  });
}

/** Następna wyprawa, która czegoś od Ciebie chce. Prośby przed zwojami. */
function nextInNeed(): void {
  const rank = { call: 0, news: 1, work: 2, calm: 2 };
  const quests = [...state.quests.values()];
  const start = quests.findIndex((q) => q.id === state.active) + 1;
  const waiting = [...quests.slice(start), ...quests.slice(0, start)].filter((q) => rank[moodOf(state, q).tone] < 2);
  const next = waiting.sort((a, b) => rank[moodOf(state, a).tone] - rank[moodOf(state, b).tone])[0];
  if (!next) return toasts.news(tr('Nikt teraz na Ciebie nie czeka.', 'Nobody is waiting for you right now.'));
  if (moodOf(state, next).tone === 'news') greet(next.id);
  else pick(next.id);
}

/** Wolny bohater wybranej wyprawy chodzi z Tobą, reszta czeka przy ognisku albo pracuje. */
function seat(actor: Actor, settled = false): void {
  // W czasie próby towarzysz wraca do ognia, żeby nie stać między mieczem a wrogiem.
  const free = actor.role === 'hero' && actor.quest === state.active && actor.status === 'idle' && !trial.active;
  village.upsert({ ...actor, kind: actor.role, location: free ? 'player' : actor.location }, settled);
}

// Po kliknięciu myszą przycisk trzymałby fokus, a wtedy Enter naciskałby go znowu, zamiast otworzyć pole do pisania.
// Kto chodzi po przyciskach klawiaturą (detail === 0), nie traci swojego miejsca.
for (const root of [hud.root, labels.root]) {
  root.addEventListener('click', (e) => {
    const focused = document.activeElement;
    if (e.detail > 0 && focused instanceof HTMLElement && root.contains(focused)) focused.blur();
  }, true);
}

/** Ostatni zwój każdej wyprawy, o którym już słyszałeś. */
const called = new Map<string, number>();

/** Zwój może czekać na koniec komend w tle, więc liczy się nie to, kiedy powstał, ale to, kiedy bohater zaczyna wołać. */
function callToScrolls(): void {
  for (const quest of state.quests.values()) {
    const scroll = scrollOf(state, quest);
    if (scroll === null || scroll <= (called.get(quest.id) ?? 0)) continue;
    called.set(quest.id, scroll);
    sound.play('scroll');
    announce(quest.title, tr('ma dla Ciebie nowy zwój', 'has a new scroll for you'), quest.id);
  }
}

function receive(message: ServerMessage): void {
  const before = levelOf(state.hero.xp).level;
  const stopped = state.allowance.stop !== null;
  if (message.type === 'quest' && !state.quests.has(message.quest.id)) board.founded();
  state.apply(message);
  switch (message.type) {
    case 'snapshot': {
      talks.clear();
      for (const id of [...village.figures.keys()]) if (!state.actors.has(id)) village.remove(id);
      const last = sessionStorage.getItem(ACTIVE);
      const active = [message.invite, state.active, last].find((id) => id && state.quests.has(id)) ?? state.quests.keys().next().value ?? null;
      state.active = active;
      called.clear();
      for (const quest of state.quests.values()) called.set(quest.id, quest.unread.at(-1) ?? 0);
      for (const actor of state.actors.values()) seat(actor, true);
      const hero = village.figures.get(active ?? '');
      if (hero?.agent.location === 'player') hero.root.position.copy(player.root.position).add(new THREE.Vector3(2.7, 0, -0.9));
      pick(active);
      if (!active) embark();
      break;
    }
    case 'invite': pick(message.quest); break;
    case 'farewell':
      talks.delete(message.id);
      for (const id of [...village.figures.keys()]) if (!state.actors.has(id)) village.remove(id);
      if (state.active === message.id) pick(state.quests.keys().next().value ?? null);
      break;
    case 'actor': seat(message.actor); break;
    case 'gone': village.remove(message.id); break;
    case 'entry': talks.get(message.quest)?.upsert(message.entry); break;
    case 'delta': return talks.get(message.quest)?.append(message.id, message.text);
    case 'petition':
      sound.play('horn');
      announce(state.quests.get(message.petition.quest)?.title ?? '', tr('czeka na Twoją decyzję', 'is waiting for your decision'), message.petition.quest);
      break;
    case 'deed': {
      const { deed } = message;
      const { level } = levelOf(state.hero.xp);
      toasts.deed(deed);
      glory.send(village.figures.get(deed.quest)?.root.position ?? player.position, 3 + Math.round(deed.xp / 14), () => {
        sound.play('deed', Math.min(1, deed.xp / 100));
        expand();
        if (level === before) return;
        glory.ascend(player.position);
        toasts.level(level);
        sound.play('level');
      });
      break;
    }
    case 'engines': case 'awake': menu.refresh(); break;
    case 'allowance':
      menu.refreshUse();
      if (state.allowance.stop && !stopped) announce(tr('Agentholm: praca zatrzymana', 'Agentholm: work stopped'), whyStopped(state.allowance.stop, state.allowance.resume), null);
      break;
  }
  if (message.type === 'quest' || message.type === 'gone') callToScrolls();
  if (message.type === 'snapshot') growth.set(growthOf(state.hero));
  if ('hero' in message) {
    player.dress(state.hero.worn);
    trial.equip(state.hero);
    hud.setFace(knight());
  }
  later();
}

/** Miejsca, w których zrobiono dość, dostają nowe sprzęty. */
function expand(): void {
  const stages = growthOf(state.hero);
  for (const id of growth.set(stages)) {
    growth.celebrate(id);
    sound.play('build');
    toasts.growth(placeName(id), WORKS[id].gains[stages[id] - 1]!);
  }
}

/** Systemowe powiadomienie, ale tylko gdy karta jest w tle i ktoś o nie prosił. */
function announce(title: string, body: string, quest: string | null): void {
  if (!prefs.notify || !document.hidden || Notification.permission !== 'granted') return;
  const notice = new Notification(title, { body, tag: quest ?? 'agentholm' });
  notice.onclick = () => {
    window.focus();
    if (quest) pick(quest);
    notice.close();
  };
}

let due = false;
/** Wiadomości przychodzą seriami, a ekran wystarczy odświeżyć raz na serię. */
function later(): void {
  if (due) return;
  due = true;
  setTimeout(() => {
    due = false;
    refresh();
  }, 16);
}

function refresh(): void {
  const { quest } = state;
  hud.update(state);
  petitions.update(state);
  composer.setQuest(quest);
  if (!quest) reader.close();
  reader.show(quest, talks.get(quest?.id ?? '') ?? null);
  sheet.refresh(state.hero);
  trial.setRed([...state.quests.values()].filter((q) => q.tests === 'red').length);
  for (const [id, figure] of village.figures) {
    const actor = state.actors.get(id);
    const quest = state.quests.get(actor?.quest ?? '');
    figure.calling = actor?.attention || (actor?.role === 'hero' && actor.status === 'idle' && !!quest && scrollOf(state, quest) !== null);
  }
  const waiting = [...state.quests.values()].filter((q) => ['call', 'news'].includes(moodOf(state, q).tone)).length;
  document.title = `${waiting ? `(${waiting}) ` : ''}${tr('Agentholm: gra', 'Agentholm: the game')}`;
  layout();
}

/** Bohater, prompt i prośby stoją na środku miejsca, które zostaje między panelami. */
function layout(): void {
  document.body.classList.toggle('reading', reader.isOpen);
  const right = reader.isOpen ? reader.root.offsetWidth : 0;
  const { right: left, bottom } = hud.root.getBoundingClientRect();
  labels.fit(left, bottom, innerWidth - right);
  document.body.style.setProperty('--left', `${left}px`);
  document.body.style.setProperty('--right', `${right}px`);
  // Na telefonie panel do czytania zasłania wszystko i nie ma czego wyśrodkować.
  stage.setRightInset(right >= innerWidth ? 0 : right - left);
}
reader.onToggle = () => {
  sound.play('page');
  layout();
};
addEventListener('resize', layout);

stage.onThunder = (power) => sound.play('thunder', power * 0.55);
village.onStrike = (place, at) => sound.work(place, at);
addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('button, summary, select, input')) sound.play('click'); });

for (const event of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(event, () => { touched = performance.now(); }, { passive: true });

addEventListener('keydown', (e) => {
  // Otwarte okno ma własną klawiaturę. Litera w jego polu nie może niczego zatwierdzić ani odmówić.
  if (modalOpen()) return;
  if (e.key === 'Escape') {
    // Zwykle przeglądarka zatrzymuje ten Esc dla siebie i sama oddaje kursor.
    if (view.aiming) return view.release();
    player.halt();
    const focused = document.activeElement as HTMLElement | null;
    if (composer.isOpen) composer.close();
    else if (focused?.closest('input, textarea, select')) focused.blur();
    else if (reader.isOpen) reader.close();
    else if (trial.active) trial.leave();
    else {
      // Bez tego ten sam Esc zaraz zamknąłby okno, które otworzył.
      e.preventDefault();
      menu.open();
    }
    return;
  }
  const at = e.target instanceof Element ? e.target : document.body;
  if (at.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
  // W panelu do czytania strzałki i spacja przewijają tekst, a Enter i spacja na przycisku go naciskają.
  if ((e.code.startsWith('Arrow') || e.code === 'Space') && at.closest('.reader')) return;
  if ((e.key === 'Enter' || e.code === 'Space') && at.closest('button, a, summary')) return;
  if (player.press(e.code)) return e.preventDefault();
  if (e.repeat) return;
  if (petitions.press(e.code)) return e.preventDefault();

  if (e.code === 'Space') player.attack();
  else if (e.code === 'KeyF') player.spin();
  else if (e.code === 'KeyV') setPrefs({ view: nextView() });
  else if (e.code.startsWith('Shift')) return player.evade(stage.camera);
  else if (command(e)) player.halt();
  else return;
  e.preventDefault();
});

function nextView(): ViewName {
  const names = Object.keys(VIEWS) as ViewName[];
  return names[(names.indexOf(prefs.view) + 1) % names.length]!;
}

function command(e: KeyboardEvent): boolean {
  const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
  if (digit) {
    const quest = [...state.quests.keys()][Number(digit) - 1];
    if (quest) (quest === state.active ? greet : pick)(quest);
    return quest !== undefined;
  }
  switch (e.code) {
    case 'Enter': case 'NumpadEnter':
      if (state.quest) composer.open();
      else embark();
      return true;
    case 'KeyE':
      if (spot) spot.use();
      else if (nearest) approach(nearest);
      else if (state.active) greet(state.active);
      return true;
    case 'KeyX': trial.begin(); return true;
    case 'KeyR':
      if (reader.isOpen && !state.quest?.unread.length) reader.close();
      else reader.openLatest();
      return true;
    case 'KeyG':
      if (reader.isOpen && reader.view === 'changes') reader.close();
      else reader.open('changes');
      return true;
    case 'KeyQ': nextInNeed(); return true;
    case 'KeyB': embark(); return true;
    case 'KeyC': sheet.open(state.hero); return true;
    case 'KeyP': interrupt(); return true;
    case 'KeyL': onward(); return true;
    case 'KeyM':
      setPrefs({ muted: !prefs.muted });
      toasts.news(prefs.muted ? tr('Dźwięk wyciszony', 'Sound off') : tr('Dźwięk włączony', 'Sound on'));
      return true;
    default: return false;
  }
}

/** Do kogo albo czego odnosi się klawisz E. Zawsze jest to jedna rzecz: ta najbliższa. */
function lookAround(): void {
  const { position } = player;
  [nearest, spot] = [null, null];
  let reach = REACH;
  for (const [id, figure] of village.figures) {
    // Towarzysz jest zawsze obok, więc pierwszeństwo ma każdy inny.
    const distance = figure.root.position.distanceTo(position) + (id === state.active ? 1.4 : 0);
    if (distance < reach) [nearest, reach] = [id, distance];
  }
  if (trial.active) return;
  reach = Math.min(reach, SPOT_REACH);
  for (const place of SPOTS) {
    const distance = Math.hypot(place.at.x - position.x, place.at.z - position.z);
    if (distance < reach && (place.open?.() ?? true)) [spot, nearest, reach] = [place, null, distance];
  }
}

/** Mysz jak w dawnych grach: klik w ziemię prowadzi rycerza, w postać zaczyna rozmowę, a we wroga uderza. */
const pointer = new Pointer(stage, (ray, e) => {
  if (view.near && e.pointerType === 'mouse') return view.capture();
  const foe = trial.under(ray);
  if (foe) return player.hunt(foe);
  const id = pointer.nearestTo(ray, village.figures);
  if (id) return approach(id);
  const at = pointer.ground(ray);
  if (!at) return;
  const place = trial.active ? undefined : SPOTS.find((s) => Math.hypot(s.at.x - at.x, s.at.z - at.z) < 1.7 && (s.open?.() ?? true));
  player.goTo(place ? place.at.clone().setY(0) : at, place?.use);
  pointer.ping(at);
});
stage.scene.add(pointer.mark);

/** Ktoś czyta, pisze albo decyduje. Walka wtedy czeka, a mysz jest kursorem. */
const engaged = () => composer.isOpen || reader.isOpen || !petitions.root.hidden || modalOpen();

const eye = new THREE.Vector3();
const lead = new THREE.Vector3();
stage.loop((dt, t) => {
  const step = trial.update(dt, t, engaged() || !document.hasFocus());
  player.update(step, t, stage.camera, sparks);
  village.update(dt, t, player.position);
  glory.update(dt, player.position);
  growth.update(dt, t);
  pointer.update(dt);
  sparks.update(step, stage.camera);
  dust.update(step, stage.camera);
  frame.hero.value.set(player.position.x, 1.5, player.position.z, 2.9 * (1 - stage.closeUp));
  if (fighting !== trial.active) {
    fighting = trial.active;
    for (const actor of state.actors.values()) seat(actor);
  }

  // Kamera idzie za bohaterem o tyle samo co cel, więc obrót i zbliżenie z myszy zostają. W walce wychyla się ku wrogom.
  lead.lerp(trial.focus(), 1 - Math.exp(-2.2 * dt));
  eye.copy(player.position).setY(1.7).add(lead).sub(stage.controls.target).multiplyScalar(1 - Math.exp(-7 * dt));
  stage.controls.target.add(eye);
  stage.camera.position.add(eye);
  view.update(dt, engaged(), trial.active);

  lookAround();
  labels.update(village.figures, state, nearest, spot, stage.camera);
  sound.update(dt, player.position, stage.camera, {
    fire: 1 / (1 + (Math.hypot(player.position.x, player.position.z) / 5) ** 2), wind: 0.25 + (frame.wind.value.y - 1) * 0.34, rain: stage.raining, night: frame.lampPower.value,
    fight: trial.heat, work: Math.min(4, [...state.quests.values()].filter((q) => q.state === 'busy').length),
  });
  if (prefs.showFps) write(speed, `${Math.round(stage.speed)}`);
  stage.resting = performance.now() - touched > REST_AFTER_MS && ![...state.quests.values()].some((q) => q.state === 'busy');
});

server.open();
