/**
 * Who is signed in on this device — WITHOUT loading the Firebase SDK, so the
 * settings gear (main bundle) can say so on any page.
 *
 * Firebase Auth keeps the signed-in user in IndexedDB: database
 * `firebaseLocalStorageDb`, store `firebaseLocalStorage` (keyPath
 * `fbase_key`), record `firebase:authUser:<apiKey>:[DEFAULT]` → { value: the
 * user's JSON, with `email` }. Where IndexedDB is unavailable it uses the same
 * key in localStorage. Checked against firebase 13.4 (@firebase/auth
 * DB_NAME / DB_OBJECTSTORE_NAME / _persistenceKeyName).
 *
 * This reads the SDK's own storage, so it is exactly as current as the
 * session itself. It is also an SDK internal: if a future Firebase changes
 * the layout, every guard here answers "nobody" and the gear falls back to
 * its signed-out label. The Account page (the real SDK) stays the authority.
 */
import { FIREBASE_CONFIG } from '../app/config';

const DB = 'firebaseLocalStorageDb';
const STORE = 'firebaseLocalStorage';
export const SESSION_KEY = `firebase:authUser:${FIREBASE_CONFIG.apiKey}:[DEFAULT]`;

export type AuthProvider = 'google' | 'email';

export interface SignedIn {
  /** The Firebase user ID. */
  uid: string;
  /** Null for the rare account with no address on file. */
  email: string | null;
  /** How the account signs in: Google, or a link sent by email. */
  provider: AuthProvider;
}

/** Firebase providerData → our two sign-in methods. */
export function providerOf(providerData: unknown): AuthProvider {
  const list = Array.isArray(providerData) ? providerData : [];
  return list.some((p) => (p as { providerId?: unknown } | null)?.providerId === 'google.com')
    ? 'google'
    : 'email';
}

/** A stored session record (IndexedDB row, or `{ value }` around the
 * localStorage JSON) → who it is, or null when it isn't a signed-in user. */
export function signedInFromRecord(rec: unknown): SignedIn | null {
  const value = (rec as { value?: unknown } | null | undefined)?.value;
  if (typeof value !== 'object' || value === null) return null;
  const u = value as { uid?: unknown; email?: unknown; providerData?: unknown };
  if (typeof u.uid !== 'string' || !u.uid) return null;
  return {
    uid: u.uid,
    email: typeof u.email === 'string' && u.email ? u.email : null,
    provider: providerOf(u.providerData),
  };
}

function fromLocalStorage(): SignedIn | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? signedInFromRecord({ value: JSON.parse(raw) }) : null;
  } catch {
    return null;
  }
}

export function peekSignedIn(): Promise<SignedIn | null> {
  const local = fromLocalStorage();
  if (local) return Promise.resolve(local);
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB);
    } catch {
      resolve(null);
      return;
    }
    // No such database yet (never signed in here): abort rather than create
    // an empty one under Firebase's name.
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      const done = (v: SignedIn | null) => {
        db.close();
        resolve(v);
      };
      try {
        if (!db.objectStoreNames.contains(STORE)) {
          done(null);
          return;
        }
        const get = db.transaction(STORE, 'readonly').objectStore(STORE).get(SESSION_KEY);
        get.onsuccess = () => done(signedInFromRecord(get.result));
        get.onerror = () => done(null);
      } catch {
        done(null);
      }
    };
  });
}
