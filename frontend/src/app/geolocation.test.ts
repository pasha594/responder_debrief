/**
 * geolocation.ts against a fake navigator.geolocation: fixes come out as
 * [lon, lat] with accuracy, denial / timeout / no-geolocation reject or
 * report, the watch uses high accuracy, and stopping clears the watch.
 * A release gate for "GPS location keeps working" (SEO plan, 0.6).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { geolocationAvailable, locateOnce, watchLocation } from './geolocation';

type Success = (pos: { coords: { latitude: number; longitude: number; accuracy: number } }) => void;
type Failure = (err: { code: number; message: string }) => void;

const pos = (lat: number, lon: number, accuracy = 8) => ({ coords: { latitude: lat, longitude: lon, accuracy } });

function fakeGeolocation() {
  const watches = new Map<number, { ok: Success; fail: Failure }>();
  let next = 1;
  const geo = {
    getCurrentPosition: vi.fn<(ok: Success, fail: Failure, opts?: PositionOptions) => void>(),
    watchPosition: vi.fn((ok: Success, fail: Failure, _opts?: PositionOptions) => {
      const id = next++;
      watches.set(id, { ok, fail });
      return id;
    }),
    clearWatch: vi.fn((id: number) => void watches.delete(id)),
  };
  vi.stubGlobal('navigator', { geolocation: geo });
  return { geo, watches };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('geolocationAvailable', () => {
  it('is false without navigator.geolocation', () => {
    vi.stubGlobal('navigator', {});
    expect(geolocationAvailable()).toBe(false);
  });

  it('is true with it', () => {
    fakeGeolocation();
    expect(geolocationAvailable()).toBe(true);
  });
});

describe('locateOnce', () => {
  it('resolves [lon, lat] and accuracy, asking for a high-accuracy fix', async () => {
    const { geo } = fakeGeolocation();
    geo.getCurrentPosition.mockImplementation((ok) => ok(pos(44.05, -121.31, 12)));
    await expect(locateOnce()).resolves.toEqual({ coords: [-121.31, 44.05], accuracy: 12 });
    expect(geo.getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true });
  });

  it('rejects with the browser message when permission is denied', async () => {
    const { geo } = fakeGeolocation();
    geo.getCurrentPosition.mockImplementation((_ok, fail) => fail({ code: 1, message: 'User denied Geolocation' }));
    await expect(locateOnce()).rejects.toThrow('User denied Geolocation');
  });

  it('rejects on timeout', async () => {
    const { geo } = fakeGeolocation();
    geo.getCurrentPosition.mockImplementation((_ok, fail) => fail({ code: 3, message: 'Timeout expired' }));
    await expect(locateOnce()).rejects.toThrow('Timeout expired');
  });

  it('rejects when the browser has no geolocation', async () => {
    vi.stubGlobal('navigator', {});
    await expect(locateOnce()).rejects.toThrow('geolocation unavailable');
  });
});

describe('watchLocation', () => {
  it('reports every fix until stopped, then clears the watch', () => {
    const { geo, watches } = fakeGeolocation();
    const fixes: unknown[] = [];
    const stop = watchLocation((f) => fixes.push(f), () => undefined);
    expect(geo.watchPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true });

    const [id, watch] = [...watches.entries()][0];
    watch.ok(pos(44.0, -121.0, 5));
    watch.ok(pos(44.1, -121.1, 7));
    expect(fixes).toEqual([
      { coords: [-121.0, 44.0], accuracy: 5 },
      { coords: [-121.1, 44.1], accuracy: 7 },
    ]);

    stop();
    expect(geo.clearWatch).toHaveBeenCalledWith(id);
    expect(watches.size).toBe(0);
  });

  it('passes errors to onError and keeps the watch', () => {
    const { watches } = fakeGeolocation();
    const errors: string[] = [];
    watchLocation(() => undefined, (m) => errors.push(m));
    [...watches.values()][0].fail({ code: 2, message: 'Position unavailable' });
    expect(errors).toEqual(['Position unavailable']);
    expect(watches.size).toBe(1);
  });

  it('reports unavailability at once and returns a harmless stop', () => {
    vi.stubGlobal('navigator', {});
    const errors: string[] = [];
    const stop = watchLocation(() => undefined, (m) => errors.push(m));
    expect(errors).toEqual(['geolocation unavailable']);
    expect(() => stop()).not.toThrow();
  });
});
