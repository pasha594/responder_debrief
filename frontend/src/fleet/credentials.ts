/**
 * The signed-in user's GPS Insight connection, in Firestore at
 * users/{uid}/integrations/gpsinsight (rules: firebase/firestore.rules —
 * readable and writable by that user only, shape pinned).
 *
 * Owner's call (2026-12-06): the project stays on Firebase's free plan, so
 * there is no server function holding the token. The user's own signed-in
 * browser reads it back and calls GPS Insight directly. That means the token
 * is on the user's devices while in use; moving it behind a function later
 * changes only this file and fleetSync.ts.
 *
 * Firestore's "lite" build: plain REST reads/writes, no realtime listener or
 * offline cache to carry. Lazy chunk only (account page, fleet layer on).
 */
import { deleteDoc, doc, getDoc, getFirestore, setDoc } from 'firebase/firestore/lite';
import { getFirebaseApp } from '../account/auth';

export interface GpsiCredentials {
  username: string;
  appToken: string;
  /** Epoch ms. */
  connectedAt: number;
}

function ref(uid: string) {
  return doc(getFirestore(getFirebaseApp()), 'users', uid, 'integrations', 'gpsinsight');
}

export async function loadCredentials(uid: string): Promise<GpsiCredentials | null> {
  const snap = await getDoc(ref(uid));
  if (!snap.exists()) return null;
  const d = snap.data() as Partial<GpsiCredentials>;
  if (typeof d.username !== 'string' || typeof d.appToken !== 'string') return null;
  return {
    username: d.username,
    appToken: d.appToken,
    connectedAt: typeof d.connectedAt === 'number' ? d.connectedAt : 0,
  };
}

export async function saveCredentials(uid: string, username: string, appToken: string): Promise<void> {
  await setDoc(ref(uid), { username, appToken, connectedAt: Date.now() });
}

export async function deleteCredentials(uid: string): Promise<void> {
  await deleteDoc(ref(uid));
}
