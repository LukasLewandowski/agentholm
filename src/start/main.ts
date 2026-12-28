import '@fontsource/grenze/400.css';
import '@fontsource/grenze/600.css';
import '@fontsource-variable/grenze-gotisch';
import './start.css';
import type { PlayRequest, StartInfo } from '../../shared/start.ts';
import { takeToken, withReturn } from '../token.ts';
import { type View, createBackdrop } from './backdrop.ts';

const RECENT = 'agentholm-recent';
const MODE = 'agentholm-mode';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [gates, journey, supplies, trouble] = [$('gates'), $<HTMLFormElement>('journey'), $('supplies'), $('trouble')];
const [watch, play, folder] = [$<HTMLButtonElement>('watch'), $<HTMLButtonElement>('play'), $<HTMLInputElement>('folder')];
const [go, demo] = [journey.querySelector<HTMLButtonElement>('.go')!, $<HTMLButtonElement>('demo')];
const token = takeToken();
let look: (view: View) => void = () => {};

async function api<T>(path: string, body?: PlayRequest): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { 'x-agentholm-token': token },
  }).catch(() => { throw new Error('Brak połączenia. Uruchom „npm start” ponownie w terminalu.'); });
  if (response.status === 401) throw new Error('Ta karta ma stary klucz. Otwórz link, który „npm start” wypisał w terminalu.');
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? 'Coś poszło nie tak.');
  return data;
}

function complain(error: unknown): void {
  trouble.textContent = error instanceof Error ? error.message : String(error);
  trouble.hidden = false;
}

function show(panel: HTMLElement): void {
  for (const other of [gates, journey, supplies]) other.hidden = other !== panel;
  trouble.hidden = true;
}

function back(): void {
  show(gates);
  play.focus();
}

const recent = (): string[] => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
    return Array.isArray(saved) ? saved.filter((f) => typeof f === 'string') : [];
  } catch {
    return [];
  }
};

watch.addEventListener('click', async () => {
  try {
    const { viewer } = await api<StartInfo>('start');
    if (!viewer) throw new Error('Podgląd nie ruszył, bo jego port zajmuje inny program. Powód jest w terminalu.');
    localStorage.setItem(MODE, 'watch');
    location.href = withReturn(viewer);
  } catch (error) {
    complain(error);
  }
});

async function prepare(): Promise<void> {
  try {
    const info = await api<StartInfo>('start');
    if (info.missing) {
      $('why').textContent = info.missing === 'install'
        ? 'Tryb gry ma osobne zależności (ok. 400 MB), żeby samo oglądanie zostało lekkie. Masz już Claude Code? Dopisz do instalacji --omit=optional, wtedy wystarczy ok. 80 MB. Uruchom to raz w folderze Agentholm:'
        : 'Zależności już są. Została jeszcze budowa, uruchom ją w folderze Agentholm:';
      $('command').textContent = `${info.missing === 'install' ? 'npm install --prefix game\n' : ''}npm run build --prefix game`;
      show(supplies);
      $('again').focus();
      return;
    }
    const known = recent();
    folder.value ||= known[0] ?? info.folder ?? '';
    $('recent').replaceChildren(...known.map((path) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.textContent = path;
      chip.addEventListener('click', () => {
        folder.value = path;
        go.focus();
      });
      return chip;
    }));
    show(journey);
    folder.focus();
    folder.select();
  } catch (error) {
    complain(error);
  }
}
play.addEventListener('click', prepare);
$('again').addEventListener('click', prepare);

async function enter(path: string, button: HTMLButtonElement): Promise<void> {
  const label = button.textContent;
  trouble.hidden = true;
  go.disabled = demo.disabled = true;
  button.textContent = 'Otwieram bramę…';
  try {
    const { url } = await api<{ url: string }>('play', { folder: path || null, demo: button === demo });
    localStorage.setItem(MODE, 'play');
    if (path) localStorage.setItem(RECENT, JSON.stringify([path, ...recent().filter((f) => f !== path)].slice(0, 5)));
    location.href = withReturn(url);
  } catch (error) {
    complain(error);
    go.disabled = demo.disabled = false;
    button.textContent = label;
  }
}
journey.addEventListener('submit', (e) => {
  e.preventDefault();
  void enter(folder.value.trim().replace(/(.)\/+$/, '$1'), go);
});
demo.addEventListener('click', () => void enter('', demo));

let asked = 0;
folder.addEventListener('input', async () => {
  const mine = ++asked;
  const found = await api<string[]>(`folders?path=${encodeURIComponent(folder.value)}`).catch(() => []);
  if (mine !== asked) return; // W międzyczasie wpisano więcej.
  $('folders').replaceChildren(...found.map((path) => new Option(path, path)));
});

for (const button of document.querySelectorAll('.back')) button.addEventListener('click', back);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && gates.hidden) back();
});
// Powrót przyciskiem „wstecz” przywraca zamrożoną stronę z wyłączonymi przyciskami.
addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});

// Wskazana brama przesuwa kamerę na pierwszy kadr swojego trybu.
for (const [gate, view] of [[watch, 'watch'], [play, 'play']] as const) {
  for (const event of ['pointerenter', 'focus']) gate.addEventListener(event, () => look(view));
}

(localStorage.getItem(MODE) === 'play' ? play : watch).focus();
api<StartInfo>('start').catch(complain);

// Scena jest ozdobą: bez WebGL wybór trybu nadal działa.
createBackdrop($<HTMLCanvasElement>('world')).then((backdrop) => {
  look = backdrop;
  look(document.activeElement === play || gates.hidden ? 'play' : 'watch');
}, (error: unknown) => console.warn('Ekran startowy bez sceny 3D:', error));
