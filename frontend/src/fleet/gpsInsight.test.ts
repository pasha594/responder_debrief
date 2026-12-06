import { describe, expect, it } from 'vitest';
import {
  GpsiError,
  STALE_AFTER_MS,
  ago,
  compass,
  fetchVehicles,
  login,
  toFeatureCollection,
  toVehicle,
  vehicleState,
} from './gpsInsight';

/** GPS Insight's documented vehicle/location example row (placeholders as published). */
const SAMPLE = {
  id: 'VVYYYYYYYYYY',
  vin: 'XXXXXXXXXXXXXXXXX',
  label: '060199',
  serial_number: 1234567890,
  age_minutes: 493,
  timezone: 'MST',
  fix_time: '8/14/15 7:27:10 AM',
  fix_time_gmt: '2015-08-14T14:27:10+00:00',
  latitude: 33.6604276,
  longitude: -111.924858,
  landmark: 'GPS Insight Headquarters',
  address: '19179 N Scottsdale Rd, Scottsdale, AZ 85255',
  heading: 16,
  ignition: 'off',
  inst_speed: 0,
  speed_label: 'Stopped 8 hrs, 13 min',
  odometer: '38616.3',
  driver_id: '1',
  first_name: 'Dwight',
  last_name: 'Eisenhower',
  phone_number: '4806639454',
  inputs: { Seatbelt: 'Buckled' },
};

function respond(status: number, body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;
}

describe('toVehicle', () => {
  it('keeps the map fields and nothing about the driver', () => {
    const v = toVehicle(SAMPLE)!;
    expect(v).toEqual({
      id: 'VVYYYYYYYYYY',
      label: '060199',
      lon: -111.924858,
      lat: 33.6604276,
      heading: 16,
      speedMph: 0,
      ignitionOn: false,
      fixTime: Date.parse('2015-08-14T14:27:10+00:00'),
      status: 'Stopped 8 hrs, 13 min',
      address: '19179 N Scottsdale Rd, Scottsdale, AZ 85255',
    });
    const text = JSON.stringify(v);
    for (const secret of ['Dwight', 'Eisenhower', '4806639454', 'XXXXXXXXXXXXXXXXX']) {
      expect(text).not.toContain(secret);
    }
  });

  it('accepts numbers sent as strings', () => {
    const v = toVehicle({ ...SAMPLE, latitude: '47.5', longitude: '-120.25', heading: '370', inst_speed: '42.6' })!;
    expect([v.lon, v.lat]).toEqual([-120.25, 47.5]);
    expect(v.heading).toBe(10);
    expect(v.speedMph).toBe(42.6);
  });

  it('drops rows with no usable position', () => {
    expect(toVehicle({ ...SAMPLE, latitude: null })).toBeNull();
    expect(toVehicle({ ...SAMPLE, latitude: 0, longitude: 0 })).toBeNull();
    expect(toVehicle({ ...SAMPLE, latitude: 133 })).toBeNull();
    expect(toVehicle('nope')).toBeNull();
  });

  it('falls back when label or fix time is missing', () => {
    const v = toVehicle({ latitude: 40, longitude: -110, vin: 'VIN1' })!;
    expect(v.label).toBe('VIN1');
    expect(v.fixTime).toBeNull();
    expect(v.heading).toBeNull();
    expect(v.ignitionOn).toBeNull();
  });
});

describe('login / fetchVehicles', () => {
  it('returns the session token', async () => {
    let seen = '';
    const f = (async (url: RequestInfo | URL) => {
      seen = String(url);
      return new Response(JSON.stringify({ head: { status: 'OK' }, data: { token: 'sess-1' } }));
    }) as typeof fetch;
    await expect(login('api user', 'tok/1', f)).resolves.toBe('sess-1');
    expect(seen).toBe('https://api.gpsinsight.com/v2/userauth/login?username=api+user&app_token=tok%2F1');
  });

  it('maps a refused sign-in to an auth error', async () => {
    const f = respond(403, {
      head: { status: 'ERROR' },
      errors: [{ code: 403, error: 'Forbidden (no valid authorization found)' }],
      data: [],
    });
    await expect(login('u', 'bad', f)).rejects.toMatchObject({ kind: 'auth' });
    await expect(fetchVehicles('expired', f)).rejects.toBeInstanceOf(GpsiError);
  });

  it('maps a dropped connection to a network error', async () => {
    const f = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(fetchVehicles('s', f)).rejects.toMatchObject({ kind: 'network' });
  });

  it('maps an ERROR envelope on HTTP 200 to an api error', async () => {
    const f = respond(200, { head: { status: 'ERROR' }, errors: [{ code: 500, error: 'Boom' }] });
    await expect(fetchVehicles('s', f)).rejects.toMatchObject({ kind: 'api', message: 'Boom' });
  });

  it('parses the location list and skips unusable rows', async () => {
    const f = respond(200, {
      head: { status: 'OK' },
      data: [SAMPLE, { ...SAMPLE, id: 'B', latitude: null }, { ...SAMPLE, id: 'C', label: 'Engine 7' }],
    });
    const vs = await fetchVehicles('s', f);
    expect(vs.map((v) => v.id)).toEqual(['VVYYYYYYYYYY', 'C']);
  });
});

describe('vehicle state and feature collection', () => {
  const now = Date.parse('2026-12-06T18:00:00Z');
  const base = toVehicle({ ...SAMPLE, fix_time_gmt: '2026-12-06T17:58:00+00:00' })!;

  it('classifies moving, stopped and stale', () => {
    expect(vehicleState({ ...base, speedMph: 34 }, now)).toBe('moving');
    expect(vehicleState({ ...base, speedMph: 0 }, now)).toBe('stopped');
    expect(vehicleState({ ...base, speedMph: 34, fixTime: now - STALE_AFTER_MS - 1 }, now)).toBe('stale');
    expect(vehicleState({ ...base, fixTime: null, speedMph: 0 }, now)).toBe('stopped');
  });

  it('builds point features', () => {
    const fc = toFeatureCollection([{ ...base, speedMph: 33.6, heading: null }], now);
    expect(fc.features).toHaveLength(1);
    expect(fc.features[0].geometry.coordinates).toEqual([base.lon, base.lat]);
    expect(fc.features[0].properties).toMatchObject({ state: 'moving', heading: 0, speedMph: 34, label: '060199' });
  });

  it('formats age and compass', () => {
    expect(ago(now - 20_000, now)).toBe('just now');
    expect(ago(now - 4 * 60_000, now)).toBe('4 min ago');
    expect(ago(now - 3 * 3_600_000, now)).toBe('3 hr ago');
    expect(ago(now - 72 * 3_600_000, now)).toBe('3 days ago');
    expect(ago(null, now)).toBe('time unknown');
    expect(compass(0)).toBe('N');
    expect(compass(44)).toBe('NE');
    expect(compass(200)).toBe('S');
    expect(compass(359)).toBe('N');
  });
});
