import { basename } from 'node:path';
import { createApp } from './app.ts';
import { Session, type SessionOptions } from './session.ts';
import { World } from './world.ts';

export interface GameOptions extends Omit<SessionOptions, 'world'> {
  staticDir: string;
}

/** Składa świat, sesję Claude Code i serwer w jedną grę. */
export function createGame({ staticDir, ...options }: GameOptions) {
  const world: World = new World({ project: basename(options.cwd), path: options.cwd }, (message) => app.broadcast(message));
  const session = new Session({ ...options, world });
  const app = createApp({
    staticDir,
    snapshot: () => world.snapshot(),
    onMessage: (message) => {
      const work = async () => {
        switch (message.type) {
          case 'prompt': return session.prompt(message.text, message.to);
          case 'verdict': return session.answer(message.id, message.verdict);
          case 'interrupt': return session.interrupt();
          case 'dismiss': return session.dismiss(message.actorId);
        }
      };
      work().catch((error: unknown) => world.notice(`Nie udało się: ${error instanceof Error ? error.message : String(error)}`, true));
    },
  });
  return { app, world, session };
}
