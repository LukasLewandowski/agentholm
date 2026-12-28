import {
  type AgentState, BANNERS, LOCATION_LABEL, type LogEntry, SPECIES_LABEL,
} from '../shared/protocol.ts';
import { startScreen } from './token.ts';

const LOG_ROWS = 7;

const STATUS: Record<AgentState['status'], (a: AgentState) => string> = {
  working: (a) => `pracuje, ${LOCATION_LABEL[a.location]}`,
  thinking: () => 'rozmyśla',
  waiting: () => 'czeka na Ciebie',
  idle: () => 'odpoczywa przy ognisku',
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
  private empty = el('p', 'empty', 'Agentholm jest pusty. Kliknij „Symuluj ruch” albo podłącz hooki Claude Code według README.');
  private log = el('ol', 'log');
  private offline = el('p', 'offline', 'Brak połączenia z serwerem. Uruchom „npm run dev”, a obóz połączy się sam.');
  private button = el('button', 'demo', 'Symuluj ruch');
  private portrait: (agent: AgentState) => string;

  constructor(portrait: (agent: AgentState) => string) {
    this.portrait = portrait;
    this.root.setAttribute('aria-label', 'Agenci w wiosce');
    this.offline.hidden = true;
    this.offline.setAttribute('role', 'status');
    const chronicle = el('section', 'chronicle');
    chronicle.append(el('h2', '', 'Kronika'), this.log);
    const header = el('header');
    header.append(el('h1', '', 'Agentholm'));
    const start = startScreen();
    if (start) {
      const leave = el('a', 'leave', 'Menu startowe');
      leave.href = start;
      header.append(leave);
    }
    this.root.append(header, this.offline, this.empty, this.list, this.button, chronicle);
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
    image.alt = SPECIES_LABEL[agent.species];
    const text = el('div', 'text');
    const title = el('div', 'title');
    title.append(el('strong', '', agent.name));
    if (SPECIES_LABEL[agent.species] !== agent.name) title.append(el('span', 'species', SPECIES_LABEL[agent.species]));
    text.append(title, el('div', 'status', agent.attention ? 'czeka na Ciebie' : STATUS[agent.status](agent)));
    const tool = agent.attention && agent.message ? agent.message : agent.tool && [agent.tool, agent.detail].filter(Boolean).join(': ');
    text.append(el('div', 'tool', tool || 'jeszcze bez narzędzia'));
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
    const time = el('time', '', new Date(entry.at).toLocaleTimeString('pl-PL'));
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
