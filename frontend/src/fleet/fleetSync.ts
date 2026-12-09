/**
 * Keeps the fleet layer's vehicles fresh: waits for the signed-in user, reads
 * their saved GPS Insight connection, logs in to GPS Insight and polls
 * positions once a minute. Results land in fleetStore; the map layer just
 * draws them.
 *
 * It also answers the "is this account connected?" question that makes the
 * layer on by default (fleetStore): on a device left on automatic, the first
 * tick for a signed-in user reads the connection and reports it. Found → the
 * layer turns itself on and polling starts. Not found, or nobody signed in →
 * it stays off, silently, and is not asked again for that user this page.
 *
 * Lazy chunk (Firebase Auth + Firestore lite): map/layers/fleetLayer.ts
 * imports it when the layer is on, or when the device is on automatic AND
 * someone is signed in (account/sessionPeek, no SDK needed to know that). A
 * signed-out visitor who never touched the toggle never loads it.
 *
 * Quiet by design: nothing is fetched while the layer is off or the tab is
 * hidden; a hidden tab catches up when it is shown again. GPS Insight
 * documents no rate limit; one request a minute per open map is the choice.
 */
import { watchUser } from '../account/auth';
import { loadCredentials, type GpsiCredentials } from './credentials';
import { useFleet } from './fleetStore';
import { GpsiError, fetchVehicles, login, toFeatureCollection } from './gpsInsight';
import { setUserProperties } from '../app/analytics';

export const POLL_MS = 60_000;

let started = false;
/** undefined = the saved session is still being restored. */
let uid: string | null | undefined;
/** undefined = not read yet for this user. */
let creds: GpsiCredentials | null | undefined;
let session: string | null = null;
let inFlight = false;
/** The user (or null = nobody) whose connection an automatic device already
 * asked about and found nothing for. `undefined` = not asked yet. */
let nothingFor: string | null | undefined;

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
  if (document.hidden || inFlight || uid === undefined) return;
  // Off on this device: nothing to do. On automatic and not showing: only
  // the one-time "is this account connected?" question remains.
  if (!fleet.visible && (fleet.pref !== 'auto' || nothingFor === uid)) return;

  if (uid === null) {
    if (fleet.pref === 'auto') {
      nothingFor = null;
      fleet.setConnected(false); // hides quietly (a stale "connected" hint)
    } else {
      fleet.set({ status: 'signed-out', vehicles: null, updatedAt: null });
    }
    return;
  }

  inFlight = true;
  const forUid = uid;
  if (fleet.visible && !fleet.vehicles) fleet.set({ status: 'loading' });
  try {
    if (creds === undefined) {
      creds = await loadCredentials(forUid);
      setUserProperties({ gps_insight_connected: !!creds }); // PostHog person property
    }
    if (uid !== forUid) return; // signed out or switched user while we waited

    if (!creds) {
      nothingFor = forUid;
      const now = useFleet.getState();
      now.setConnected(false); // automatic: hides quietly
      if (now.pref === 'on') now.set({ status: 'not-connected', vehicles: null, updatedAt: null });
      return;
    }

    // Connected: an automatic device turns the layer on here.
    useFleet.getState().setConnected(true);
    if (!useFleet.getState().visible) return; // switched off on this device

    if (!useFleet.getState().vehicles) useFleet.getState().set({ status: 'loading' });
    const vehicles = await positions(creds);
    if (uid !== forUid || !useFleet.getState().visible) return;
    const at = Date.now();
    useFleet.getState().set({ status: 'ok', vehicles: toFeatureCollection(vehicles, at), updatedAt: at });
  } catch (e) {
    const now = useFleet.getState();
    if (uid !== forUid || !now.visible) return; // a failed quiet check just retries next tick
    if (e instanceof GpsiError && e.kind === 'auth') {
      session = null;
      now.set({ status: 'auth-error', vehicles: null, updatedAt: null });
    } else {
      now.set({ status: 'error' }); // keep the last positions on the map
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
    nothingFor = undefined;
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
