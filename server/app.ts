import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { followBrowser, tr } from '../shared/lang.ts';
import type { ServerMessage } from '../shared/protocol.ts';
import { Demo } from './demo.ts';
import { refuseUpgrade } from './guard.ts';
import { AgentRegistry, type RegistryOptions } from './registry.ts';

/** PostToolUse niesie cały wynik narzędzia (np. obraz w base64), stąd hojny limit. */
const MAX_BODY = 32 * 1024 * 1024;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

export interface AppOptions extends Omit<RegistryOptions, 'emit'> {
  /** Katalog ze zbudowanym frontendem (`npm run build`). */
  staticDir?: string;
}

export function createApp(options: AppOptions = {}): { server: Server; close: () => Promise<void> } {
  const sockets = new WebSocketServer({ noServer: true });
  const broadcast = (message: ServerMessage) => {
    const data = JSON.stringify(message);
    for (const client of sockets.clients) if (client.readyState === WebSocket.OPEN) client.send(data);
  };
  const registry = new AgentRegistry({ ...options, emit: broadcast });
  const demo = new Demo((event) => registry.handle(event));
  const ticker = setInterval(() => registry.tick(), 1000);

  const server = createServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      console.error(tr('Błąd obsługi żądania:', 'Request failed:'), error);
      if (!res.headersSent) json(res, 500, { error: tr('błąd serwera', 'server error') });
      else res.destroy();
    });
  });

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isLocal(req)) return json(res, 403, { error: tr('dozwolone tylko z localhost', 'allowed only from localhost') });
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;

    if (path === '/event' && req.method === 'POST') {
      const body = await readBody(req);
      if (body === null) return json(res, 413, { error: tr('za duże żądanie', 'request too large') });
      let payload: unknown;
      try {
        payload = JSON.parse(body);
      } catch {
        return json(res, 400, { error: tr('niepoprawny JSON', 'invalid JSON') });
      }
      const result = registry.handle(payload);
      return json(res, result.ok ? 202 : 400, result);
    }
    if (path === '/demo' && req.method === 'POST') {
      demo.start();
      return json(res, 202, { ok: true });
    }
    if (path === '/state' && req.method === 'GET') return json(res, 200, registry.snapshot());
    if (req.method === 'GET' && options.staticDir) return serveStatic(options.staticDir, path, res);
    return json(res, 404, { error: tr('nie znaleziono', 'not found') });
  }

  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws' || !isLocal(req)) return refuseUpgrade(socket);
    sockets.handleUpgrade(req, socket, head, (client) => {
      client.on('error', () => client.terminate());
      followBrowser(req.headers);
      client.send(JSON.stringify(registry.snapshot()));
    });
  });

  return {
    server,
    close: async () => {
      clearInterval(ticker);
      demo.stop();
      for (const client of sockets.clients) client.terminate();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    },
  };
}

/**
 * Serwer słucha tylko na 127.0.0.1, ale otwarta w przeglądarce obca strona też tam sięga.
 * Host broni przed DNS rebinding, Origin przed podsłuchem WebSocketa i fałszywymi zdarzeniami.
 */
function isLocal(req: IncomingMessage): boolean {
  const local = (url: string) => URL.canParse(url) && LOCAL_HOSTS.has(new URL(url).hostname);
  const { host, origin } = req.headers;
  return host !== undefined && local(`http://${host}`) && (origin === undefined || local(origin));
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  return size > MAX_BODY ? null : Buffer.concat(chunks).toString('utf8');
}

export async function serveStatic(root: string, path: string, res: ServerResponse): Promise<void> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return json(res, 400, { error: tr('niepoprawna ścieżka', 'invalid path') });
  }
  const file = normalize(join(root, decoded === '/' ? 'index.html' : decoded));
  const info = file.startsWith(root + sep) ? await stat(file).catch(() => null) : null;
  if (!info?.isFile()) return json(res, 404, { error: tr('nie znaleziono', 'not found') });
  res.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    'content-length': info.size,
  });
  // pipeline zamyka oba strumienie także po błędzie odczytu, np. gdy build podmienia pliki.
  pipeline(createReadStream(file), res, (error) => {
    if (error && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(tr('Błąd wysyłania pliku:', 'Sending the file failed:'), error);
  });
}

export function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
