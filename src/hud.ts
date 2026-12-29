import { LANGS, locale, switchLang, tr } from '../shared/lang.ts';
import {
  type AgentState, BANNERS, type LogEntry, placeName, speciesName,
} from '../shared/protocol.ts';
import { supportLink } from '../shared/support.ts';
import { startScreen } from './token.ts';

const LOG_ROWS = 7;

const STATUS: Record<AgentState['status'], (a: AgentState) => string> = {
  working: (a) => tr(`pracuje, ${placeName(a.location)}`, `working, ${placeName(a.location)}`),
  thinking: () => tr('rozmyśla', 'thinking'),
  waiting: () => tr('czeka na Ciebie', 'waiting for you'),
  idle: () => tr('odpoczywa przy ognisku', 'resting by the campfire'),
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Panel w rogu. Wszystkie teksty z hooków idą przez textContent, nigdy przez innerHTML. */
export class Hud {
  readonly root = el('aside', 'hud');
  private rows = new Map<string, HTMLLIElement>();
  private list = el('ul', 'roster');
  private empty = el('p', 'empty', tr('Agentholm jest pusty. Kliknij „Symuluj ruch” albo podłącz hooki Claude Code według README.', 'Agentholm is empty. Click “Simulate activity” or connect the Claude Code hooks as the README describes.'));
  private log = el('ol', 'log');
  private offline = el('p', 'offline', tr('Brak połączenia z serwerem. Uruchom „npm run dev”, a obóz połączy się sam.', 'No connection to the server. Run “npm run dev” and the encampment will reconnect by itself.'));
  private button = el('button', 'demo', tr('Symuluj ruch', 'Simulate activity'));
  private portrait: (agent: AgentState) => string;

  constructor(portrait: (agent: AgentState) => string) {
    this.portrait = portrait;
    this.root.setAttribute('aria-label', tr('Agenci w obozie', 'Agents in the encampment'));
    this.offline.hidden = true;
    this.offline.setAttribute('role', 'status');
    const chronicle = el('section', 'chronicle');
    chronicle.append(el('h2', '', tr('Kronika', 'Chronicle')), this.log);
    const header = el('header');
    const other = tr('en', 'pl');
    const language = el('button', 'language', LANGS[other]);
    language.type = 'button';
    language.lang = other;
    language.onclick = () => switchLang(other);
    header.append(el('h1', '', 'Agentholm'), language);
    const start = startScreen();
    if (start) {
      const leave = el('a', 'leave', tr('Menu startowe', 'Start menu'));
      leave.href = start;
      header.append(leave);
    }
    this.root.append(header, this.offline, this.empty, this.list, this.button, chronicle, supportLink());
    this.button.type = 'button';
    this.button.onclick = () => void this.startDemo();
  }

  upsert(agent: AgentState): void {
    let row = this.rows.get(agent.id);
    if (!row) {
      row = el('li');
      this.rows.set(agent.id, row);
      // Stwory stoją w szyku zaraz za swoim bohaterem.
      const siblings = [...this.list.children] as HTMLLIElement[];
      const last = siblings.filter((r) => r.dataset.session === agent.sessionId).pop();
      if (last && agent.kind === 'unit') last.after(row);
      else this.list.append(row);
    }
    row.dataset.session = agent.sessionId;
    row.className = [agent.kind, agent.status, agent.attention ? 'attention' : ''].join(' ');
    row.style.setProperty('--banner', BANNERS[agent.color % BANNERS.length]!);

    const image = el('img');
    image.src = this.portrait(agent);
    const kind = speciesName(agent.species);
    image.alt = kind;
    const text = el('div', 'text');
    const title = el('div', 'title');
    title.append(el('strong', '', agent.name));
    if (kind !== agent.name) title.append(el('span', 'species', kind));
    text.append(title, el('div', 'status', agent.attention ? tr('czeka na Ciebie', 'waiting for you') : STATUS[agent.status](agent)));
    const tool = agent.attention && agent.message ? agent.message : agent.tool && [agent.tool, agent.detail].filter(Boolean).join(': ');
    text.append(el('div', 'tool', tool || tr('jeszcze bez narzędzia', 'no tool yet')));
    row.title = tool || '';
    row.replaceChildren(image, text);
    this.refresh();
  }

  remove(id: string): void {
    this.rows.get(id)?.remove();
    this.rows.delete(id);
    this.refresh();
  }

  addLog(entry: LogEntry): void {
    const item = el('li', entry.urgent ? 'urgent' : '');
    item.style.setProperty('--banner', BANNERS[entry.color % BANNERS.length]!);
    const time = el('time', '', new Date(entry.at).toLocaleTimeString(locale()));
    item.append(time, el('b', '', entry.name), ` ${entry.text}`);
    this.log.prepend(item);
    while (this.log.children.length > LOG_ROWS) this.log.lastElementChild!.remove();
  }

  reset(): void {
    this.rows.clear();
    this.list.replaceChildren();
    this.log.replaceChildren();
    this.refresh();
  }

  setOnline(online: boolean): void {
    this.offline.hidden = online;
    this.button.disabled = !online;
  }

  private refresh(): void {
    this.empty.hidden = this.rows.size > 0;
    const calls = this.list.querySelectorAll('.attention').length;
    document.title = calls ? `(${calls}!) Agentholm` : 'Agentholm';
  }

  private async startDemo(): Promise<void> {
    this.button.disabled = true;
    try {
      await fetch('/demo', { method: 'POST' });
    } finally {
      setTimeout(() => { this.button.disabled = !this.offline.hidden; }, 800);
    }
  }
}
