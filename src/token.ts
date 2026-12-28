const KEY = 'agentholm-token';
const START = 'agentholm-start';

/**
 * Adres niesie po „#” token, a po „/” ekran startowy, z którego ktoś przyszedł: `#token/localhost:4042`.
 * Chowamy je w karcie, żeby nie zostały w historii ani na zrzucie ekranu.
 */
function unpack(): void {
  const [token = '', start = ''] = location.hash.slice(1).split('/');
  if (!token && !start) return;
  sessionStorage.setItem(KEY, token);
  sessionStorage.setItem(START, start);
  history.replaceState(null, '', location.pathname);
}

export function takeToken(): string {
  unpack();
  return sessionStorage.getItem(KEY) ?? '';
}

/** Ekran startowy, do którego można wrócić; null, gdy ktoś otworzył tę stronę prosto z terminala. */
export function startScreen(): string | null {
  unpack();
  const host = sessionStorage.getItem(START) ?? '';
  // Adres może podsunąć obcy link, więc wracamy tylko na ten komputer.
  return /^(localhost|127\.0\.0\.1):\d+$/.test(host) ? `http://${host}/` : null;
}

/** Link do gry albo podglądu, który pamięta drogę powrotną. */
export const withReturn = (url: string): string => `${url}${url.includes('#') ? '' : '#'}/${location.host}`;
