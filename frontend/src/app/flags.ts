/**
 * URL feature flags for prototypes. `?accounts=1` on any page turns the
 * flag on for this device (localStorage), `?accounts=0` turns it off. Read
 * once at startup, before the URL-state sync rewrites the query — so the
 * param can sit on any link (a fire, the directory) and need not survive.
 *
 *   accounts  the Account row in the settings gear (→ /account). The
 *             /account page itself always works, so a sign-in email link
 *             still completes on a device that never saw the flag.
 */
const ACCOUNTS_KEY = 'rd-flag-accounts';

export interface FlagStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function readFlag(search: string, storage: FlagStorage, param: string, key: string): boolean {
  const q = new URLSearchParams(search).get(param);
  if (q === '1') storage.setItem(key, '1');
  else if (q === '0') storage.removeItem(key);
  return storage.getItem(key) === '1';
}

function readAtStartup(): boolean {
  // Everything inside the try: even touching localStorage can throw when
  // storage is blocked (Safari lockdown, some embedded browsers).
  try {
    return readFlag(window.location.search, window.localStorage, 'accounts', ACCOUNTS_KEY);
  } catch {
    return false;
  }
}

export const ACCOUNTS_ENABLED: boolean = readAtStartup();
