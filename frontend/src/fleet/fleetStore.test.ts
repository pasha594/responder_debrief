import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveVisible } from './fleetStore';

/** A fresh copy of the store, started against the given saved values. */
async function freshStore(saved: Record<string, string> = {}) {
  const data: Record<string, string> = { ...saved };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: (k: string) => {
      delete data[k];
    },
  });
  vi.resetModules();
  const { useFleet } = await import('./fleetStore');
  return { useFleet, data };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolveVisible', () => {
  it('automatic follows the connection; on and off do not', () => {
    expect(resolveVisible('auto', false)).toBe(false);
    expect(resolveVisible('auto', true)).toBe(true);
    expect(resolveVisible('on', false)).toBe(true);
    expect(resolveVisible('on', true)).toBe(true);
    expect(resolveVisible('off', false)).toBe(false);
    expect(resolveVisible('off', true)).toBe(false);
  });
});

describe('fleet layer default', () => {
  it('a new device starts on automatic and hidden', async () => {
    const { useFleet } = await freshStore();
    expect(useFleet.getState()).toMatchObject({ pref: 'auto', connected: false, visible: false });
  });

  it('turns on by itself once the account is found connected, and remembers it', async () => {
    const { useFleet, data } = await freshStore();
    useFleet.getState().setConnected(true);
    expect(useFleet.getState()).toMatchObject({ pref: 'auto', connected: true, visible: true });
    expect(data).toEqual({ 'rd-fleet-connected': '1' });

    // next page load on this device: showing at once, before any check
    const next = await freshStore(data);
    expect(next.useFleet.getState()).toMatchObject({ pref: 'auto', visible: true });
  });

  it('hides again, and clears what it drew, when the account turns out not connected', async () => {
    const { useFleet, data } = await freshStore({ 'rd-fleet-connected': '1' });
    useFleet.getState().set({ status: 'ok', updatedAt: 5 });
    useFleet.getState().setConnected(false);
    expect(useFleet.getState()).toMatchObject({
      visible: false,
      connected: false,
      status: 'idle',
      vehicles: null,
      updatedAt: null,
    });
    expect(data).toEqual({});
  });

  it('a device where it was switched off stays off, however connected the account is', async () => {
    const { useFleet, data } = await freshStore({ 'rd-fleet-connected': '1' });
    useFleet.getState().setVisible(false);
    expect(data['rd-fleet-visible']).toBe('0');
    useFleet.getState().setConnected(true);
    expect(useFleet.getState()).toMatchObject({ pref: 'off', visible: false });

    const next = await freshStore(data);
    expect(next.useFleet.getState()).toMatchObject({ pref: 'off', visible: false });
  });

  it('switched on by hand, it shows even with nothing connected (the row says why)', async () => {
    const { useFleet, data } = await freshStore();
    useFleet.getState().setVisible(true);
    expect(data['rd-fleet-visible']).toBe('1');
    useFleet.getState().setConnected(false);
    expect(useFleet.getState()).toMatchObject({ pref: 'on', visible: true });
  });

  it('connecting on the Account page puts an off device back on automatic, and on', async () => {
    const { useFleet, data } = await freshStore({ 'rd-fleet-visible': '0' });
    useFleet.getState().setConnected(true, { resetPref: true });
    expect(useFleet.getState()).toMatchObject({ pref: 'auto', visible: true });
    expect(data).toEqual({ 'rd-fleet-connected': '1' });
  });

  it('disconnecting on the Account page hides it and returns to automatic', async () => {
    const { useFleet, data } = await freshStore({ 'rd-fleet-visible': '1', 'rd-fleet-connected': '1' });
    useFleet.getState().setConnected(false, { resetPref: true });
    expect(useFleet.getState()).toMatchObject({ pref: 'auto', connected: false, visible: false });
    expect(data).toEqual({});
  });

  it('works without storage (blocked): automatic, in memory only', async () => {
    vi.stubGlobal('localStorage', undefined);
    vi.resetModules();
    const { useFleet } = await import('./fleetStore');
    expect(useFleet.getState()).toMatchObject({ pref: 'auto', visible: false });
    useFleet.getState().setConnected(true);
    expect(useFleet.getState().visible).toBe(true);
  });
});
