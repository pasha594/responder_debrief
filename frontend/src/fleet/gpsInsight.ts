/**
 * GPS Insight API v2, called straight from the browser (their API answers
 * every origin: `Access-Control-Allow-Origin: *`). No SDK, no Firebase here.
 *
 *   login:     GET /v2/userauth/login?username=…&app_token=…  → data.token
 *   positions: GET /v2/vehicle/location?session_token=…       → data[]
 *
 * Both are the documented query-string form (api.gpsinsight.com/v2/…/methods
 * and github.com/gpsidev/api_v2_documentation). A session lasts about a day
 * to a week; an expired one answers 403, and the caller logs in again.
 *
 * The location rows also carry the driver's name and phone number.
 * `toVehicle` keeps only what the map draws — those fields never leave this
 * function, are never stored, and are never logged.
 */
const API = 'https://api.gpsinsight.com/v2';

export type GpsiErrorKind = 'auth' | 'network' | 'api';

export class GpsiError extends Error {
  constructor(
    readonly kind: GpsiErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'GpsiError';
  }
}

export interface Vehicle {
  id: string;
  label: string;
  lon: number;
  lat: number;
  /** Degrees clockwise from north, or null when the unit reports none. */
  heading: number | null;
  speedMph: number;
  ignitionOn: boolean | null;
  /** Epoch ms of the last GPS fix, or null when unparseable. */
  fixTime: number | null;
  /** GPS Insight's own status line, e.g. "Stopped 8 hrs, 13 min". */
  status: string | null;
  address: string | null;
}

interface Envelope {
  head?: { status?: string };
  errors?: { code?: number; error?: string; message?: string }[];
  data?: unknown;
}

type Fetch = typeof fetch;

async function call(path: string, params: Record<string, string>, fetchFn: Fetch): Promise<unknown> {
  const url = `${API}/${path}?${new URLSearchParams(params)}`;
  let res: Response;
  try {
    res = await fetchFn(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    throw new GpsiError('network', 'Could not reach GPS Insight.');
  }
  let body: Envelope | null = null;
  try {
    body = (await res.json()) as Envelope;
  } catch {
    /* not JSON: handled below */
  }
  const apiMessage = body?.errors?.[0]?.error ?? body?.errors?.[0]?.message;
  if (res.status === 401 || res.status === 403) {
    throw new GpsiError('auth', apiMessage ?? 'GPS Insight refused the sign-in.');
  }
  if (!res.ok || !body || body.head?.status === 'ERROR') {
    throw new GpsiError('api', apiMessage ?? `GPS Insight answered ${res.status}.`);
  }
  return body.data;
}

/** Username + API app token → session token. */
export async function login(
  username: string,
  appToken: string,
  fetchFn: Fetch = fetch,
): Promise<string> {
  const data = await call('userauth/login', { username, app_token: appToken }, fetchFn);
  const token = (data as { token?: unknown } | null)?.token;
  if (typeof token !== 'string' || !token) {
    throw new GpsiError('auth', 'GPS Insight did not return a session.');
  }
  return token;
}

function num(x: unknown): number | null {
  if (x === null || x === undefined || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}

function str(x: unknown): string | null {
  return typeof x === 'string' && x.trim() ? x.trim() : typeof x === 'number' ? String(x) : null;
}

/** One location row → the fields the map uses. Rows without a position
 * (a unit that never reported) are dropped. */
export function toVehicle(row: unknown): Vehicle | null {
  if (typeof row !== 'object' || row === null) return null;
  const r = row as Record<string, unknown>;
  const lat = num(r.latitude);
  const lon = num(r.longitude);
  if (lat === null || lon === null || (lat === 0 && lon === 0)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const fix = str(r.fix_time_gmt);
  const fixMs = fix ? Date.parse(fix) : NaN;
  const ignition = str(r.ignition)?.toLowerCase() ?? null;
  const heading = num(r.heading);
  return {
    id: str(r.id) ?? str(r.serial_number) ?? `${lat},${lon}`,
    label: str(r.label) ?? str(r.vin) ?? 'Vehicle',
    lon,
    lat,
    heading: heading === null ? null : ((heading % 360) + 360) % 360,
    speedMph: Math.max(0, num(r.inst_speed) ?? 0),
    ignitionOn: ignition === 'on' ? true : ignition === 'off' ? false : null,
    fixTime: Number.isFinite(fixMs) ? fixMs : null,
    status: str(r.speed_label),
    address: str(r.address),
  };
}

/** Latest position of every vehicle the API user can see. */
export async function fetchVehicles(sessionToken: string, fetchFn: Fetch = fetch): Promise<Vehicle[]> {
  const data = await call('vehicle/location', { session_token: sessionToken }, fetchFn);
  const rows = Array.isArray(data) ? data : [];
  const out: Vehicle[] = [];
  for (const row of rows) {
    const v = toVehicle(row);
    if (v) out.push(v);
  }
  return out;
}

/** A fix older than this draws grey: the unit is parked, off, or out of cell range. */
export const STALE_AFTER_MS = 30 * 60_000;

export type VehicleState = 'moving' | 'stopped' | 'stale';

export function vehicleState(v: Vehicle, now: number): VehicleState {
  if (v.fixTime !== null && now - v.fixTime > STALE_AFTER_MS) return 'stale';
  return v.speedMph >= 1 ? 'moving' : 'stopped';
}

export interface FleetFeatureProps {
  id: string;
  label: string;
  state: VehicleState;
  heading: number;
  speedMph: number;
  fixTime: number | null;
  status: string | null;
  address: string | null;
}

export type FleetFC = GeoJSON.FeatureCollection<GeoJSON.Point, FleetFeatureProps>;

export function toFeatureCollection(vehicles: Vehicle[], now: number): FleetFC {
  return {
    type: 'FeatureCollection',
    features: vehicles.map((v) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
      properties: {
        id: v.id,
        label: v.label,
        state: vehicleState(v, now),
        heading: v.heading ?? 0,
        speedMph: Math.round(v.speedMph),
        fixTime: v.fixTime,
        status: v.status,
        address: v.address,
      },
    })),
  };
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function compass(heading: number): string {
  return COMPASS[Math.round((((heading % 360) + 360) % 360) / 45) % 8];
}

/** "just now", "4 min ago", "3 hr ago", "2 days ago". */
export function ago(fixTime: number | null, now: number): string {
  if (fixTime === null) return 'time unknown';
  const min = Math.max(0, Math.round((now - fixTime) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 48) return `${hr} hr ago`;
  return `${Math.round(hr / 24)} days ago`;
}
