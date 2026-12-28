import { randomBytes } from 'node:crypto';
import { type Server, createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { followBrowser, tr } from '../../shared/lang.ts';
import { json, serveStatic } from '../../server/app.ts';
import { hardenHeaders, ownHost, refuseUpgrade, sameToken } from '../../server/guard.ts';
import { MAX_IMAGES, MAX_IMAGE_BYTES, type ServerMessage } from '../shared/protocol.ts';
import { ACT, type Act } from './acts.ts';

const HELLO_TIMEOUT_MS = 5000;
/** Komplet najcięższych obrazków w base64 i najdłuższy tekst. */
const MAX_MESSAGE = Math.ceil(MAX_IMAGES * MAX_IMAGE_BYTES * 4 / 3) + 4_000_000;

export interface AppOptions {
  staticDir: string;
  snapshot: () => ServerMessage;
  /** To, co odda, wraca do przeglądarki jako odpowiedź, a wyjątek jako komunikat błędu. */
  onAct: (act: Act) => Promise<unknown>;
}

/**
 * Kto może tu pisać, ten uruchamia komendy na tym komputerze. Dlatego Agentholmowe „tylko localhost”
 * nie wystarcza: każde połączenie musi podać jednorazowy token z linku, który wypisał terminal.
 */
export function createApp({ staticDir, snapshot, onAct }: AppOptions): {
  server: Server; token: string; broadcast: (message: ServerMessage) => void; close: () => Promise<void>;
} {
  const token = randomBytes(24).toString('base64url');
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
  const trusted = new Set<WebSocket>();

  const server = createServer((req, res) => {
    if (!ownHost(req)) return json(res, 403, { error: tr('dozwolone tylko z localhost', 'allowed only from localhost') });
    if (req.method !== 'GET') return json(res, 405, { error: tr('tylko GET', 'GET only') });
    hardenHeaders(res);
    serveStatic(staticDir, new URL(req.url ?? '/', 'http://localhost').pathname, res).catch((error: unknown) => {
      console.error(tr('Błąd obsługi żądania:', 'Request failed:'), error);
      res.destroy();
    });
  });

  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws' || !ownHost(req) || req.headers.origin !== `http://${req.headers.host}`) return refuseUpgrade(socket);
    sockets.handleUpgrade(req, socket, head, (client) => {
      const timeout = setTimeout(() => client.terminate(), HELLO_TIMEOUT_MS);
      client.on('error', () => client.terminate());
      client.on('close', () => {
        clearTimeout(timeout);
        trusted.delete(client);
      });
      client.on('message', (data) => {
        const message = parse(String(data));
        if (!trusted.has(client)) {
          if (message?.type !== 'hello') return;
          if (!sameToken(String(message.token), token)) return client.close(4401, tr('zły token', 'wrong token'));
          clearTimeout(timeout);
          trusted.add(client);
          followBrowser(req.headers);
          client.send(JSON.stringify(snapshot()));
          return;
        }
        if (message?.type !== 'ask' || typeof message.id !== 'number') return;
        const { id } = message;
        const reply = (outcome: { data?: unknown; error?: string }) => {
          if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: 'reply', id, ...outcome } satisfies ServerMessage));
        };
        const act = ACT.safeParse(message.act);
        if (!act.success) return reply({ error: tr(`Gra nie zna takiego polecenia: ${act.error.issues[0]?.message ?? ''}`, `The game does not know this command: ${act.error.issues[0]?.message ?? ''}`) });
        // Funkcja async zamienia też zwykły wyjątek w odrzuconą obietnicę.
        (async () => onAct(act.data))().then((result) => reply({ data: result }), (error: unknown) => reply({ error: error instanceof Error ? error.message : String(error) }));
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

function parse(data: string): Record<string, unknown> | null {
  try {
    const message = JSON.parse(data) as unknown;
    return typeof message === 'object' && message !== null ? (message as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
