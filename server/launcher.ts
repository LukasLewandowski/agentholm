import { randomBytes } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { followBrowser, tr } from '../shared/lang.ts';
import type { Missing, PlayRequest, StartInfo } from '../shared/start.ts';
import { json, serveStatic } from './app.ts';
import { hardenHeaders, ownHost, sameToken } from './guard.ts';

const MAX_BODY = 10_000;
const MAX_FOLDERS = 30;

export interface LauncherOptions {
  staticDir: string;
  /** Adres podglądu albo null, gdy nie ruszył. */
  viewer: () => string | null;
  missing: () => Missing;
  /** Folder, z którego ktoś wywołał Agentholm. */
  folder: string | null;
  /** Uruchamia grę i oddaje jej link. */
  play: (request: PlayRequest) => Promise<string>;
}

/** Ekran startowy. Może uruchomić grę, a gra agentów, więc każde polecenie wymaga tokenu z linku. */
export function createLauncher({ staticDir, viewer, missing, folder, play }: LauncherOptions): { server: Server; token: string; close: () => Promise<void> } {
  const token = randomBytes(24).toString('base64url');

  const server = createServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      console.error(tr('Błąd ekranu startowego:', 'Start screen error:'), error);
      if (res.headersSent) res.destroy();
      else json(res, 500, { error: tr('błąd serwera', 'server error') });
    });
  });

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!ownHost(req)) return json(res, 403, { error: tr('dozwolone tylko z localhost', 'allowed only from localhost') });
    hardenHeaders(res);
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET') return json(res, 405, { error: tr('tylko GET', 'GET only') });
      return serveStatic(staticDir, url.pathname === '/' ? '/start.html' : url.pathname, res);
    }

    const { origin, host } = req.headers;
    if (origin !== undefined && origin !== `http://${host}`) return json(res, 403, { error: tr('obca strona', 'foreign page') });
    if (!sameToken(String(req.headers['x-agentholm-token'] ?? ''), token)) return json(res, 401, { error: tr('zły token', 'wrong token') });

    followBrowser(req.headers);
    switch (`${req.method} ${url.pathname}`) {
      case 'GET /api/start': return json(res, 200, { viewer: viewer(), missing: missing(), folder: folder && shorten(folder) } satisfies StartInfo);
      case 'GET /api/folders': return json(res, 200, await suggest(url.searchParams.get('path') ?? ''));
      case 'POST /api/play': return start(await readRequest(req), res);
      default: return json(res, 404, { error: tr('nie znaleziono', 'not found') });
    }
  }

  async function start(request: PlayRequest | null, res: ServerResponse): Promise<void> {
    if (!request) return json(res, 400, { error: tr('Nie rozumiem tego polecenia.', 'This request makes no sense to me.') });
    const path = request.folder === null ? null : expand(request.folder);
    if (path !== null && !isAbsolute(path)) return json(res, 400, { error: tr('Podaj pełną ścieżkę, na przykład ~/moj-projekt.', 'Give the full path, for example ~/my-project.') });
    if (path !== null && !(await stat(path).catch(() => null))?.isDirectory()) return json(res, 400, { error: tr(`Nie ma takiego folderu: ${path}`, `No such folder: ${path}`) });
    try {
      json(res, 200, { url: await play({ folder: path, demo: request.demo }) });
    } catch (error) {
      json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
  }

  return {
    server,
    token,
    close: async () => {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    },
  };
}

const expand = (path: string) => (/^~(?=\/|$)/.test(path.trim()) ? join(homedir(), path.trim().slice(1)) : path.trim());
const shorten = (path: string) => (path === homedir() || path.startsWith(`${homedir()}/`) ? `~${path.slice(homedir().length)}` : path);

/** Podpowiedzi podczas pisania ścieżki: podfoldery, których nazwa pasuje do początku. */
export async function suggest(typed: string): Promise<string[]> {
  const path = expand(typed);
  if (!isAbsolute(path)) return [];
  const [parent, start] = typed.endsWith('/') ? [path, ''] : [dirname(path), basename(path).toLowerCase()];
  const entries = await readdir(parent, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isDirectory() && e.name.toLowerCase().startsWith(start) && (start.startsWith('.') || !e.name.startsWith('.')))
    .map((e) => shorten(join(parent, e.name)))
    .toSorted()
    .slice(0, MAX_FOLDERS);
}

async function readRequest(req: IncomingMessage): Promise<PlayRequest | null> {
  let body = '';
  for await (const chunk of req) {
    body += String(chunk);
    if (body.length > MAX_BODY) return null;
  }
  try {
    const { folder, demo } = JSON.parse(body) as Partial<PlayRequest>;
    if (folder !== null && typeof folder !== 'string') return null;
    return { folder: folder?.trim() || null, demo: demo === true };
  } catch {
    return null;
  }
}
