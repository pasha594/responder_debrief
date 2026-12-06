/**
 * Fleet tracking (GPS Insight) state shared by the Layers-tab toggle, the map
 * layer and the key. Deliberately tiny and free of Firebase: it ships in the
 * main bundle, while the code that signs in, reads the saved token and polls
 * GPS Insight (fleetSync.ts) loads only once the layer is switched on.
 *
 * `visible` is a viewing preference remembered on this device, like traffic.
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

interface FleetState {
  visible: boolean;
  status: FleetStatus;
  vehicles: FleetFC | null;
  /** Epoch ms of the last successful fetch. */
  updatedAt: number | null;
  setVisible: (v: boolean) => void;
  set: (patch: Partial<Pick<FleetState, 'status' | 'vehicles' | 'updatedAt'>>) => void;
}

/** Fleet blue: not a fire color (red/orange), not the app accent (amber). */
export const FLEET_COLOR = '#2f7df6';
/** A vehicle whose last report is over 30 minutes old. */
export const FLEET_STALE_COLOR = '#8a8f98';

const VISIBLE_KEY = 'rd-fleet-visible';

function loadVisible(): boolean {
  try {
    return localStorage.getItem(VISIBLE_KEY) === '1';
  } catch {
    return false;
  }
}

export const useFleet = create<FleetState>((set) => ({
  visible: loadVisible(),
  status: 'idle',
  vehicles: null,
  updatedAt: null,
  setVisible: (visible) => {
    try {
      if (visible) localStorage.setItem(VISIBLE_KEY, '1');
      else localStorage.removeItem(VISIBLE_KEY);
    } catch {
      /* storage blocked: the choice lasts for this page */
    }
    set(visible ? { visible } : { visible, status: 'idle', vehicles: null, updatedAt: null });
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
