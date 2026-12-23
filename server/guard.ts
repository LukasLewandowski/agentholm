import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';

// Wspólna ochrona serwerów, które mogą coś uruchomić: ekranu startowego i gry. Podgląd niczego nie uruchamia.

/** Nagłówek Host musi wskazywać ten serwer, co odcina DNS rebinding. */
export function ownHost(req: IncomingMessage): boolean {
  const port = req.socket.localPort;
  return req.headers.host === `localhost:${port}` || req.headers.host === `127.0.0.1:${port}`;
}

export function sameToken(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Odmawia WebSocketa. Po 'upgrade' Node nie pilnuje już błędów gniazda, a nieobsłużony wywraca proces. */
export function refuseUpgrade(socket: Duplex): void {
  socket.on('error', () => socket.destroy());
  socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
}

export function hardenHeaders(res: ServerResponse): void {
  // Token jest w adresie po „#”, ale na wszelki wypadek nie wysyłamy go też w Referer.
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: blob:; frame-ancestors 'none'");
}

/** Na macOS otwiera przeglądarkę. Gdzie indziej zostaje link w terminalu. */
export function openBrowser(url: string): void {
  if (process.platform === 'darwin') spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
}
