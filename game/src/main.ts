import '@fontsource/grenze/400.css';
import '@fontsource/grenze/600.css';
import '@fontsource-variable/grenze-gotisch';
import './style.css';
import * as THREE from 'three';
import { ModelLibrary } from '../../src/world/models.ts';
import { portrait } from '../../src/world/portraits.ts';
import { Stage } from '../../src/world/stage.ts';
import { Village } from '../../src/world/village.ts';
import { type Actor, COMPANION, type ServerMessage } from '../shared/protocol.ts';
import { connect } from './net.ts';
import { Player } from './player.ts';
import { Composer } from './ui/composer.ts';
import { Hud } from './ui/hud.ts';
import { Labels } from './ui/labels.ts';
import { Petitions } from './ui/petition.ts';
import { Reader } from './ui/reader.ts';

const REACH = 3.6;

const stage = new Stage(document.querySelector<HTMLCanvasElement>('#world')!);
const models = await ModelLibrary.load();
const village = new Village(stage, models);
const player = new Player(models.creature('knight', 1), new THREE.Vector3(1.5, 0, 8.5));
stage.scene.add(player.root);
stage.controls.enablePan = false;
stage.controls.minDistance = 9;
stage.controls.maxDistance = 45;
stage.controls.target.copy(player.root.position).setY(2);
stage.camera.position.copy(player.root.position).add(new THREE.Vector3(2, 13, 27));

const actors = new Map<string, Actor>();
let nearest: string | null = null;

const reader = new Reader();
const petitions = new Petitions((id, verdict) => send({ type: 'verdict', id, verdict }));
const composer = new Composer((text, to) => send({ type: 'prompt', text, to }));
const hud = new Hud(
  (actor) => portrait(stage.renderer, models, stage.scene.environment, actor.species, actor.color),
  { talkTo: approach, read: () => reader.openLatest(), interrupt: () => send({ type: 'interrupt' }), dismiss: (actorId) => send({ type: 'dismiss', actorId }) },
);
const labels = new Labels(approach);
document.body.append(labels.root, hud.root, reader.root, petitions.root, composer.root);

/** Rozmowa z postacią: najpierw odbierasz zwój, potem zlecasz następne zadanie. */
function approach(id: string): void {
  if (reader.couriers().has(id)) reader.openLatest(id);
  else if (actors.get(id)?.role !== 'summoned') composer.open(id);
}

function upsert(actor: Actor, settled = false): void {
  actors.set(actor.id, actor);
  village.upsert({ ...actor, kind: actor.role === 'companion' ? 'hero' : 'unit' }, settled);
}

function drop(id: string): void {
  actors.delete(id);
  village.remove(id);
}

function refresh(): void {
  const people = [...actors.values()];
  hud.setParty(people);
  composer.setPeople(people);
  hud.setUnread(reader.unreadCount);
  const couriers = reader.couriers();
  for (const [id, figure] of village.figures) figure.calling = couriers.has(id) || (actors.get(id)?.attention ?? false);
  const waiting = petitions.count + reader.unreadCount;
  document.title = waiting ? `(${waiting}) Agentholm: gra` : 'Agentholm: gra';
  // Bohater, prompt i prośby stoją na środku miejsca, które zostaje między panelami.
  document.body.classList.toggle('reading', reader.isOpen);
  const right = reader.isOpen ? reader.root.offsetWidth : 0;
  const left = hud.root.getBoundingClientRect().right;
  document.body.style.setProperty('--left', `${left}px`);
  document.body.style.setProperty('--right', `${right}px`);
  stage.setRightInset(right - left);
}
reader.onChange = refresh;
addEventListener('resize', refresh);

const send = connect((message: ServerMessage) => {
  switch (message.type) {
    case 'snapshot': {
      const alive = new Set(message.actors.map((a) => a.id));
      for (const id of [...actors.keys()]) if (!alive.has(id)) drop(id);
      message.actors.forEach((actor) => upsert(actor, true));
      const companion = village.figures.get(COMPANION);
      if (companion && companion.root.position.distanceTo(player.root.position) > 12) companion.root.position.copy(player.root.position).add(new THREE.Vector3(-2.3, 0, 0.4));
      hud.setRealm(message.realm);
      petitions.reset(message.petitions);
      reader.reset(message.entries);
      break;
    }
    case 'realm': return hud.setRealm(message.realm);
    case 'actor': upsert(message.actor); break;
    case 'gone': drop(message.id); break;
    case 'entry': return reader.upsert(message.entry);
    case 'delta': return reader.append(message.id, message.text);
    case 'petition': petitions.add(message.petition); break;
    case 'settled': petitions.remove(message.id); break;
  }
  refresh();
}, (link) => hud.setLink(link));

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    player.halt();
    if (composer.isOpen) composer.close();
    else if (reader.isOpen) reader.close();
    else (document.activeElement as HTMLElement | null)?.blur();
    return;
  }
  const at = e.target instanceof Element ? e.target : document.body;
  if (at.closest('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  // W panelu do czytania strzałki przewijają tekst, a Enter na przycisku go naciska.
  if (e.code.startsWith('Arrow') && at.closest('.reader')) return;
  if (e.key === 'Enter' && at.closest('button, a, summary')) return;
  if (player.press(e.code)) return e.preventDefault();
  if (e.repeat) return;

  if (petitions.press(e.code)) return e.preventDefault();
  const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
  const resident = digit && [...actors.values()].filter((a) => a.role === 'resident')[Number(digit) - 1];
  if (resident) approach(resident.id);
  else if (e.key === 'Enter') composer.open(null);
  else if (e.code === 'KeyE') approach(nearest ?? COMPANION);
  else if (e.code === 'KeyR' && reader.isOpen && !reader.unreadCount) reader.close();
  else if (e.code === 'KeyR') reader.openLatest();
  else if (e.code === 'KeyP') send({ type: 'interrupt' });
  else return;
  player.halt();
  e.preventDefault();
});

function findNearest(): string | null {
  let best: string | null = null;
  let reach = REACH;
  for (const [id, figure] of village.figures) {
    // Towarzysz jest zawsze obok, więc pierwszeństwo ma każdy inny.
    const distance = figure.root.position.distanceTo(player.root.position) + (id === COMPANION ? 1 : 0);
    if (distance < reach) [best, reach] = [id, distance];
  }
  return best;
}

const eye = new THREE.Vector3();
const timer = new THREE.Timer();
timer.connect(document);
stage.renderer.setAnimationLoop(() => {
  timer.update();
  const dt = THREE.MathUtils.clamp(timer.getDelta(), 0, 0.1);
  const t = timer.getElapsed();
  player.update(dt, t, stage.camera);
  village.update(dt, t, player.root.position);

  // Kamera idzie za bohaterem o tyle samo co cel, więc obrót i zbliżenie z myszy zostają.
  eye.copy(player.root.position).setY(2).sub(stage.controls.target).multiplyScalar(1 - Math.exp(-7 * dt));
  stage.controls.target.add(eye);
  stage.camera.position.add(eye);
  stage.render();

  nearest = findNearest();
  labels.update(village.figures, actors, reader.couriers(), nearest, stage.camera);
});
