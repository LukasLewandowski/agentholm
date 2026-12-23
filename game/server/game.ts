import { createApp } from './app.ts';
import { Guild, type GuildOptions } from './guild.ts';

export interface GameOptions extends Omit<GuildOptions, 'emit'> {
  staticDir: string;
}

/** Składa wyprawy i serwer w jedną grę. */
export function createGame({ staticDir, ...options }: GameOptions) {
  const guild: Guild = new Guild({ ...options, emit: (message) => app.broadcast(message) });
  const app = createApp({ staticDir, snapshot: () => guild.snapshot(), onAct: (act) => guild.act(act) });
  return { app, guild };
}
