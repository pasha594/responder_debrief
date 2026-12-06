/**
 * Keeps the fleet layer's vehicles fresh while it is switched on: waits for
 * the signed-in user, reads their saved GPS Insight connection, logs in to
 * GPS Insight and polls positions once a minute. Results land in fleetStore;
 * the map layer just draws them.
 *
 * Lazy chunk (Firebase Auth + Firestore lite): map/layers/fleetLayer.ts
 * imports it the first time the layer is on. It never runs for a visitor who
 * has not turned Fleet on.
 *
 * Quiet by design: nothing is fetched while the layer is off or the tab is
 * hidden; a hidden tab catches up when it is shown again. GPS Insight
 * documents no rate limit; one request a minute per open map is the choice.
 */
import { watchUser } from '../account/auth';
import { loadCredentials, type GpsiCredentials } from './credentials';
import { useFleet } from './fleetStore';
import { GpsiError, fetchVehicles, login, toFeatureCollection } from './gpsInsight';

export const POLL_MS = 60_000;

let started = false;
/** undefined = the saved session is still being restored. */
let uid: string | null | undefined;
/** undefined = not read yet for this user. */
let creds: GpsiCredentials | null | undefined;
let session: string | null = null;
let inFlight = false;

async function positions(c: GpsiCredentials) {
  if (session) {
    try {
      return await fetchVehicles(session);
    } catch (e) {
      // An expired session answers 403: log in again, once.
      if (!(e instanceof GpsiError) || e.kind !== 'auth') throw e;
      session = null;
    }
  }
  session = await login(c.username, c.appToken);
  return fetchVehicles(session);
}

async function tick(): Promise<void> {
  const fleet = useFleet.getState();
  if (!fleet.visible || document.hidden || inFlight || uid === undefined) return;
  if (uid === null) {
    fleet.set({ status: 'signed-out', vehicles: null, updatedAt: null });
    return;
  }
  inFlight = true;
  const forUid = uid;
  if (!fleet.vehicles) fleet.set({ status: 'loading' });
  try {
    if (creds === undefined) creds = await loadCredentials(forUid);
    // Switched off or signed out while we waited: drop the result.
    const stillWanted = () => useFleet.getState().visible && uid === forUid;
    if (!creds) {
      if (stillWanted()) fleet.set({ status: 'not-connected', vehicles: null, updatedAt: null });
      return;
    }
    const vehicles = await positions(creds);
    if (!stillWanted()) return;
    const now = Date.now();
    fleet.set({ status: 'ok', vehicles: toFeatureCollection(vehicles, now), updatedAt: now });
  } catch (e) {
    if (!useFleet.getState().visible || uid !== forUid) return;
    if (e instanceof GpsiError && e.kind === 'auth') {
      session = null;
      fleet.set({ status: 'auth-error', vehicles: null, updatedAt: null });
    } else {
      fleet.set({ status: 'error' }); // keep the last positions on the map
    }
  } finally {
    inFlight = false;
  }
}

export function startFleetSync(): void {
  if (started) return;
  started = true;
  watchUser((u) => {
    uid = u ? u.uid : null;
    creds = undefined;
    session = null;
    void tick();
  });
  useFleet.subscribe((s, prev) => {
    if (s.visible && !prev.visible) void tick();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void tick();
  });
  window.addEventListener('online', () => void tick());
  setInterval(() => void tick(), POLL_MS);
}
