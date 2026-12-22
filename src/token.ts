const KEY = 'agentholm-token';

/** Token przychodzi w adresie po „#”. Chowamy go w karcie, żeby nie został w historii ani na zrzucie ekranu. */
export function takeToken(): string {
  const fresh = location.hash.slice(1);
  if (fresh) {
    sessionStorage.setItem(KEY, fresh);
    history.replaceState(null, '', location.pathname);
  }
  return fresh || (sessionStorage.getItem(KEY) ?? '');
}
