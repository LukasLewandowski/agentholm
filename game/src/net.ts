import { tr } from '../../shared/lang.ts';
import { takeToken } from '../../src/token.ts';
import type { Ask } from '../server/acts.ts';
import type { Gives, ServerMessage } from '../shared/protocol.ts';

export type Link = 'online' | 'offline' | 'stranger';
type Answer<A extends Ask> = A['act'] extends keyof Gives ? Gives[A['act']] : void;

/** Połączenie z grą, które samo się podnosi. Po przywitaniu serwer przysyła pełny stan. */
export class Server {
  private token = takeToken();
  private socket!: WebSocket;
  private delay = 500;
  private nextId = 1;
  private waiting = new Map<number, { done: (data: never) => void; fail: (error: Error) => void }>();
  private onMessage: (message: ServerMessage) => void;
  private onLink: (link: Link) => void;

  constructor(onMessage: (message: ServerMessage) => void, onLink: (link: Link) => void) {
    this.onMessage = onMessage;
    this.onLink = onLink;
  }

  open(): void {
    const socket = new WebSocket(`ws://${location.host}/ws`);
    this.socket = socket;
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', token: this.token }));
    socket.onmessage = (event: MessageEvent<string>) => {
      const message = JSON.parse(event.data) as ServerMessage;
      if (message.type === 'reply') return this.settle(message.id, message.data, message.error);
      if (message.type === 'snapshot') {
        this.delay = 500;
        this.onLink('online');
      }
      this.onMessage(message);
    };
    socket.onclose = ({ code }) => {
      for (const id of [...this.waiting.keys()]) this.settle(id, undefined, tr('Połączenie z grą się urwało.', 'The connection to the game was lost.'));
      // Zły token nie naprawi się sam: gra ruszyła od nowa i ma nowy link.
      if (code === 4401) return this.onLink('stranger');
      this.onLink('offline');
      setTimeout(() => this.open(), this.delay);
      this.delay = Math.min(this.delay * 2, 5000);
    };
  }

  /** Wysyła polecenie i czeka na odpowiedź. Odmowa serwera to wyjątek z powodem dla człowieka. */
  ask<A extends Ask>(act: A): Promise<Answer<A>> {
    if (this.socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error(tr('Brak połączenia z grą.', 'No connection to the game.')));
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ type: 'ask', id, act }));
    return new Promise((done, fail) => this.waiting.set(id, { done, fail }));
  }

  private settle(id: number, data: unknown, error?: string): void {
    const asked = this.waiting.get(id);
    this.waiting.delete(id);
    if (error === undefined) asked?.done(data as never);
    else asked?.fail(new Error(error));
  }
}
