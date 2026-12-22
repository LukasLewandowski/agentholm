import '@fontsource/grenze/400.css';
import '@fontsource/grenze/600.css';
import '@fontsource-variable/grenze-gotisch';
import './style.css';
import * as THREE from 'three';
import type { AgentState, ServerMessage } from '../shared/protocol.ts';
import { Hud } from './hud.ts';
import { Labels } from './labels.ts';
import { connect } from './net.ts';
import { ModelLibrary } from './world/models.ts';
import { portrait } from './world/portraits.ts';
import { Stage } from './world/stage.ts';
import { Village } from './world/village.ts';

const stage = new Stage(document.querySelector<HTMLCanvasElement>('#world')!);
const models = await ModelLibrary.load();
const village = new Village(stage, models);
const labels = new Labels();
const hud = new Hud((agent) => portrait(stage.renderer, models, stage.scene.environment, agent.species, agent.color));
document.body.append(labels.root, hud.root);

const upsert = (agent: AgentState, settled = false) => {
  village.upsert(agent, settled);
  hud.upsert(agent);
};
const remove = (id: string) => {
  village.remove(id);
  hud.remove(id);
};

connect((message: ServerMessage) => {
  switch (message.type) {
    case 'snapshot': {
      // Po ponownym połączeniu zostają tylko ci, których zna serwer.
      const alive = new Set(message.agents.map((a) => a.id));
      for (const id of [...village.figures.keys()]) if (!alive.has(id)) village.remove(id);
      hud.reset();
      message.agents.forEach((agent) => upsert(agent, true));
      message.log.forEach((entry) => hud.addLog(entry));
      break;
    }
    case 'agent': return upsert(message.agent);
    case 'remove': return remove(message.id);
    case 'log': return hud.addLog(message.entry);
  }
}, (online) => hud.setOnline(online));

const fitHud = () => stage.setRightInset(innerWidth > 760 ? hud.root.offsetWidth : 0);
addEventListener('resize', fitHud);
fitHud();

// Uchwyt do podglądania sceny z konsoli; znika z wersji produkcyjnej.
if (import.meta.env.DEV) Object.assign(window, { village, stage });

const timer = new THREE.Timer();
timer.connect(document);
stage.renderer.setAnimationLoop(() => {
  timer.update();
  const dt = THREE.MathUtils.clamp(timer.getDelta(), 0, 0.1);
  village.update(dt, timer.getElapsed());
  stage.render();
  labels.update(village.figures, stage.camera);
});
