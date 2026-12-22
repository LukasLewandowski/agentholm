import { randomBytes, timingSafeEqual } from 'node:crypto';
import { type IncomingMessage, type Server, createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { json, serveStatic } from '../../server/app.ts';
import type { ClientMessage, ServerMessage } from '../shared/protocol.ts';

const HELLO_TIMEOUT_MS = 5000;
const MAX_MESSAGE = 2 * 1024 * 1024;

export interface AppOptions {
  staticDir: string;
  snapshot: () => ServerMessage;
  onMessage: (message: Exclude<ClientMessage, { type: 'hello' }>) => void;
}

/**
 * Kto może tu pisać, ten uruchamia komendy na tym komputerze. Dlatego Agentholmowe „tylko localhost”
 * nie wystarcza: każde połączenie musi podać jednorazowy token z linku, który wypisał terminal.
 */
export function createApp({ staticDir, snapshot, onMessage }: AppOptions): {
  server: Server; token: string; broadcast: (message: ServerMessage) => void; close: () => Promise<void>;
} {
  const token = randomBytes(24).toString('base64url');
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
  const trusted = new Set<WebSocket>();

  const server = createServer((req, res) => {
    if (!ownHost(req)) return json(res, 403, { error: 'dozwolone tylko z localhost' });
    if (req.method !== 'GET') return json(res, 405, { error: 'tylko GET' });
    // Token jest w adresie po „#”, ale na wszelki wypadek nie wysyłamy go też w Referer.
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: blob:; frame-ancestors 'none'");
    serveStatic(staticDir, new URL(req.url ?? '/', 'http://localhost').pathname, res).catch((error: unknown) => {
      console.error('Błąd obsługi żądania:', error);
      res.destroy();
    });
  });

  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws' || !ownHost(req) || req.headers.origin !== `http://${req.headers.host}`) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(req, socket, head, (client) => {
      const timeout = setTimeout(() => client.terminate(), HELLO_TIMEOUT_MS);
      client.on('error', () => client.terminate());
      client.on('close', () => {
        clearTimeout(timeout);
        trusted.delete(client);
      });
      client.on('message', (data) => {
        const message = parse(String(data));
        if (!message) return;
        if (message.type !== 'hello') {
          if (trusted.has(client)) onMessage(message);
          return;
        }
        if (!same(message.token, token)) return client.close(4401, 'zły token');
        clearTimeout(timeout);
        trusted.add(client);
        client.send(JSON.stringify(snapshot()));
      });
    });
  });

  return {
    server,
    token,
    broadcast(message) {
      const data = JSON.stringify(message);
      for (const client of trusted) if (client.readyState === WebSocket.OPEN) client.send(data);
    },
    close: async () => {
      for (const client of sockets.clients) client.terminate();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    },
  };
}

/** Nagłówek Host musi wskazywać ten serwer, co odcina DNS rebinding. */
function ownHost(req: IncomingMessage): boolean {
  const port = req.socket.localPort;
  return req.headers.host === `localhost:${port}` || req.headers.host === `127.0.0.1:${port}`;
}

function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

function parse(data: string): ClientMessage | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(data) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  const text = (key: string) => typeof m[key] === 'string';
  switch (m.type) {
    case 'hello': return text('token') ? (m as ClientMessage) : null;
    case 'prompt': return text('text') && (m.text as string).trim() && (m.to === null || text('to')) ? (m as ClientMessage) : null;
    case 'verdict': return text('id') && isVerdict(m.verdict) ? (m as ClientMessage) : null;
    case 'dismiss': return text('actorId') ? (m as ClientMessage) : null;
    case 'interrupt': return { type: 'interrupt' };
    default: return null;
  }
}

function isVerdict(raw: unknown): boolean {
  if (typeof raw !== 'object' || raw === null) return false;
  const v = raw as Record<string, unknown>;
  switch (v.decision) {
    case 'allow': case 'always': return true;
    case 'deny': return typeof v.message === 'string';
    case 'answer': return typeof v.answers === 'object' && v.answers !== null;
    default: return false;
  }
}
