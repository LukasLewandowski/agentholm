import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from './server/app.ts';

const port = Number(process.env.AGENTHOLM_PORT ?? 4040);
const staticDir = join(import.meta.dirname, 'dist');
const built = existsSync(join(staticDir, 'index.html'));

const { server, close } = createApp({ staticDir: built ? staticDir : undefined });

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} jest zajęty (często przez ngrok). Zwolnij go albo ustaw AGENTHOLM_PORT.`);
  } else {
    console.error(error);
  }
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Agentholm nasłuchuje na http://localhost:${port} (POST /event, POST /demo, GET /state)`);
  if (built) console.log(`Zbudowany frontend: http://localhost:${port}`);
});

// 'disconnect': zniknął ekran startowy, który uruchomił ten serwer.
for (const signal of ['SIGINT', 'SIGTERM', 'disconnect'] as const) {
  process.once(signal, () => void close().then(() => process.exit(0)));
}
