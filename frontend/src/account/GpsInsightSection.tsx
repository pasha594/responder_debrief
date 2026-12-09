/**
 * Account page → Fleet tracking: connect or disconnect GPS Insight.
 *
 * Connecting takes the portal username and an API app token, proves them by
 * logging in to GPS Insight and counting the vehicles that answer, and only
 * then saves them to the user's own Firestore document (fleet/credentials.ts).
 * A wrong token is never stored. The token field is a password input and the
 * whole account page is ph-no-capture.
 */
import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  deleteCredentials,
  loadCredentials,
  saveCredentials,
  type GpsiCredentials,
} from '../fleet/credentials';
import { useFleet } from '../fleet/fleetStore';
import { GpsiError, fetchVehicles, login } from '../fleet/gpsInsight';
import { setUserProperties, track } from '../app/analytics';

function describe(e: unknown): string {
  if (e instanceof GpsiError) {
    if (e.kind === 'auth') {
      return "GPS Insight didn't accept that username and app token. Check both and try again.";
    }
    if (e.kind === 'network') return "Couldn't reach GPS Insight. Check your connection and try again.";
    return `GPS Insight returned an error: ${e.message}`;
  }
  return "Couldn't save the connection. Check your connection and try again.";
}

export function GpsInsightSection({ user }: { user: User }) {
  // undefined = still loading the saved connection
  const [saved, setSaved] = useState<GpsiCredentials | null | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [username, setUsername] = useState('');
  const [appToken, setAppToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    setSaved(undefined);
    setLoadFailed(false);
    loadCredentials(user.uid)
      .then((c) => {
        if (!live) return;
        setSaved(c);
        // Tell the map layer what this account has (it is on by default
        // wherever GPS Insight is connected).
        useFleet.getState().setConnected(!!c);
        setUserProperties({ gps_insight_connected: !!c });
      })
      .catch(() => {
        if (!live) return;
        setLoadFailed(true);
        setSaved(null);
      });
    return () => {
      live = false;
    };
  }, [user.uid]);

  async function onConnect(ev: FormEvent) {
    ev.preventDefault();
    const u = username.trim();
    const t = appToken.trim();
    if (!u || !t) return;
    setBusy(true);
    setError(null);
    try {
      const session = await login(u, t);
      const vehicles = await fetchVehicles(session);
      await saveCredentials(user.uid, u, t);
      setSaved({ username: u, appToken: t, connectedAt: Date.now() });
      setCount(vehicles.length);
      setAppToken('');
      // On by default from here on, on this and every signed-in device.
      useFleet.getState().setConnected(true, { resetPref: true });
      setUserProperties({ gps_insight_connected: true });
      track('gps_insight_connected', { vehicles: vehicles.length });
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }

  async function onDisconnect() {
    setBusy(true);
    setError(null);
    try {
      await deleteCredentials(user.uid);
      setSaved(null);
      setCount(null);
      useFleet.getState().setConnected(false, { resetPref: true });
      setUserProperties({ gps_insight_connected: false });
      track('gps_insight_disconnected');
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (saved === undefined) {
    body = <div className="rd-account-meta">Checking your connection…</div>;
  } else if (saved) {
    body = (
      <div className="rd-account-row">
        <div>
          <div className="rd-account-who">GPS Insight connected</div>
          <div className="rd-account-meta">
            Signed in to GPS Insight as {saved.username}.
            {count !== null &&
              ` ${count === 1 ? '1 vehicle is' : `${count} vehicles are`} reporting a position.`}{' '}
            Your vehicles now show on every fire map, on any device you sign in on. To hide them
            on a device, turn off Fleet vehicles in the Layers tab.
          </div>
        </div>
        <button type="button" className="rd-account-btn" disabled={busy} onClick={onDisconnect}>
          Disconnect
        </button>
      </div>
    );
  } else {
    body = (
      <form className="rd-account-form" onSubmit={onConnect}>
        <p className="rd-account-meta">
          Show your GPS Insight vehicles on the map. In the GPS Insight portal, open{' '}
          <strong>
            Account → Manage Users → Manage access to API v2 functions → API Apps → Create New
          </strong>{' '}
          to get an app token. Use a dedicated view-only user: the token can do anything that
          user can.
        </p>
        {loadFailed && (
          <p className="rd-account-meta">Couldn't check for a saved connection. You can still connect.</p>
        )}
        <input
          className="rd-search"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="GPS Insight username"
          aria-label="GPS Insight username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <input
          className="rd-search"
          type="password"
          autoComplete="off"
          placeholder="API app token"
          aria-label="GPS Insight API app token"
          value={appToken}
          onChange={(e) => setAppToken(e.target.value)}
        />
        <button
          type="submit"
          className="rd-offline-btn"
          disabled={busy || !username.trim() || !appToken.trim()}
        >
          {busy ? 'Checking…' : 'Connect GPS Insight'}
        </button>
      </form>
    );
  }

  return (
    <section className="rd-account-section">
      <h2 className="rd-account-h2">Fleet tracking</h2>
      {body}
      {error && (
        <p className="rd-account-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
