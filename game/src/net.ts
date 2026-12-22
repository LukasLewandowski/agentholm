import type { ClientMessage, ServerMessage } from '../shared/protocol.ts';

export type Link = 'online' | 'offline' | 'stranger';

const KEY = 'agentholm-token';

/** Token przychodzi w adresie po „#”. Chowamy go w karcie, żeby nie został w historii ani na zrzucie ekranu. */
function takeToken(): string {
  const fresh = location.hash.slice(1);
  if (fresh) {
    sessionStorage.setItem(KEY, fresh);
    history.replaceState(null, '', location.pathname);
  }
  return fresh || (sessionStorage.getItem(KEY) ?? '');
}

/** WebSocket, który sam się podnosi. Po przywitaniu serwer przysyła pełny stan. */
export function connect(onMessage: (message: ServerMessage) => void, onLink: (link: Link) => void): (message: ClientMessage) => boolean {
  const token = takeToken();
  let socket: WebSocket;
  let delay = 500;
  const open = () => {
    socket = new WebSocket(`ws://${location.host}/ws`);
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', token } satisfies ClientMessage));
    socket.onmessage = (event: MessageEvent<string>) => {
      delay = 500;
      onLink('online');
      onMessage(JSON.parse(event.data) as ServerMessage);
    };
    socket.onclose = ({ code }) => {
      // Zły token nie naprawi się sam: gra ruszyła od nowa i ma nowy link.
      if (code === 4401) return onLink('stranger');
      onLink('offline');
      setTimeout(open, delay);
      delay = Math.min(delay * 2, 5000);
    };
  };
  open();
  return (message) => {
    if (socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  };
}
