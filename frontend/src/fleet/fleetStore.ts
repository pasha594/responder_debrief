/**
 * Fleet tracking (GPS Insight) state shared by the Layers-tab toggle, the map
 * layer and the key. Deliberately tiny and free of Firebase: it ships in the
 * main bundle, while the code that signs in, reads the saved token and polls
 * GPS Insight (fleetSync.ts) loads lazily.
 *
 * Whether the layer shows (owner's rule, 2026-12-07): ON BY DEFAULT ON EVERY
 * DEVICE once GPS Insight is connected on the account — nobody should have to
 * find the toggle. So the per-device setting has three values:
 *
 *   auto  (nothing chosen here)  show exactly when the account is connected
 *   on    (toggled on here)      show; if signed out / not connected, say why
 *   off   (toggled off here)     never show on this device
 *
 * "Connected" is learned by fleetSync (it reads the account's saved
 * connection) and by the Account page. It is remembered on the device as a
 * hint so the next map shows the vehicles at once instead of waiting for
 * Firebase to load; fleetSync re-checks it every time and corrects it.
 */
import { create } from 'zustand';
import type { FleetFC } from './gpsInsight';

export type FleetStatus =
  /** Layer off, or nothing has happened yet. */
  | 'idle'
  | 'loading'
  | 'ok'
  /** Not signed in on this device. */
  | 'signed-out'
  /** Signed in, but GPS Insight isn't connected on the account. */
  | 'not-connected'
  /** GPS Insight refused the saved username / token. */
  | 'auth-error'
  /** Network or API trouble; the last positions (if any) stay on the map. */
  | 'error';

export type FleetPref = 'auto' | 'on' | 'off';

export function resolveVisible(pref: FleetPref, connected: boolean): boolean {
  return pref === 'on' || (pref === 'auto' && connected);
}

interface FleetState {
  /** This device's choice in the Layers tab. */
  pref: FleetPref;
  /** Best knowledge of whether the signed-in account has GPS Insight connected. */
  connected: boolean;
  /** resolveVisible(pref, connected): what the map actually does. */
  visible: boolean;
  status: FleetStatus;
  vehicles: FleetFC | null;
  /** Epoch ms of the last successful fetch. */
  updatedAt: number | null;
  /** The Layers-tab toggle: an explicit on/off for this device. */
  setVisible: (v: boolean) => void;
  /**
   * What we just learned about the account's connection. `resetPref` is for
   * the Account page's own connect / disconnect / delete: an explicit act
   * there puts this device back on automatic.
   */
  setConnected: (connected: boolean, opts?: { resetPref?: boolean }) => void;
  set: (patch: Partial<Pick<FleetState, 'status' | 'vehicles' | 'updatedAt'>>) => void;
}

/** Fleet blue: not a fire color (red/orange), not the app accent (amber). */
export const FLEET_COLOR = '#2f7df6';
/** A vehicle whose last report is over 30 minutes old. */
export const FLEET_STALE_COLOR = '#8a8f98';

/** '1' on, '0' off, absent auto. */
const PREF_KEY = 'rd-fleet-visible';
/** '1' while the account is believed connected. */
const CONNECTED_KEY = 'rd-fleet-connected';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked, or no storage (tests)
  }
}
function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage blocked: the choice lasts for this page */
  }
}

function loadPref(): FleetPref {
  const v = read(PREF_KEY);
  return v === '1' ? 'on' : v === '0' ? 'off' : 'auto';
}

const CLEARED = { status: 'idle', vehicles: null, updatedAt: null } as const;

const initialPref = loadPref();
const initialConnected = read(CONNECTED_KEY) === '1';

export const useFleet = create<FleetState>((set, get) => ({
  pref: initialPref,
  connected: initialConnected,
  visible: resolveVisible(initialPref, initialConnected),
  status: 'idle',
  vehicles: null,
  updatedAt: null,
  setVisible: (v) => {
    const pref: FleetPref = v ? 'on' : 'off';
    write(PREF_KEY, v ? '1' : '0');
    set(v ? { pref, visible: true } : { pref, visible: false, ...CLEARED });
  },
  setConnected: (connected, opts) => {
    const pref = opts?.resetPref ? 'auto' : get().pref;
    if (opts?.resetPref) write(PREF_KEY, null);
    write(CONNECTED_KEY, connected ? '1' : null);
    const visible = resolveVisible(pref, connected);
    set(visible ? { pref, connected, visible } : { pref, connected, visible, ...CLEARED });
  },
  set: (patch) => set(patch),
}));

/** The Layers-tab note under the Fleet row. */
export function fleetStatusNote(status: FleetStatus, count: number): string | null {
  switch (status) {
    case 'loading':
      return 'Loading vehicles…';
    case 'ok':
      return count === 1 ? '1 vehicle reporting' : `${count} vehicles reporting`;
    case 'signed-out':
      return 'Sign in on the Account page to see your fleet.';
    case 'not-connected':
      return 'Connect GPS Insight on the Account page.';
    case 'auth-error':
      return 'GPS Insight refused the saved sign-in. Reconnect on the Account page.';
    case 'error':
      return count > 0
        ? "Can't reach GPS Insight. Showing the last positions."
        : "Can't reach GPS Insight. Trying again.";
    default:
      return null;
  }
}
