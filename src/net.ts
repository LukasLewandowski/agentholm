import type { ServerMessage } from '../shared/protocol.ts';

/** WebSocket, który sam się podnosi. Po każdym połączeniu serwer przysyła pełny stan. */
export function connect(onMessage: (message: ServerMessage) => void, onStatus: (online: boolean) => void): void {
  let delay = 500;
  const open = () => {
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    socket.onopen = () => {
      delay = 500;
      onStatus(true);
    };
    socket.onmessage = (event: MessageEvent<string>) => onMessage(JSON.parse(event.data) as ServerMessage);
    socket.onclose = () => {
      onStatus(false);
      setTimeout(open, delay);
      delay = Math.min(delay * 2, 5000);
    };
  };
  open();
}
