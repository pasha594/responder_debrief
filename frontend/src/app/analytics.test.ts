import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _pageLoadCountForTest,
  _resetForTest,
  identifyUser,
  resetScope,
  resetUser,
  setUserProperties,
  track,
  trackOncePer,
} from './analytics';

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  identify: vi.fn(),
  setPersonProperties: vi.fn(),
  reset: vi.fn(),
  register: vi.fn(),
}));
vi.mock('posthog-js', () => ({ default: sdk }));

// No VITE_POSTHOG_KEY in tests by default → track() short-circuits, so the
// keyless tests exercise the guards' bookkeeping directly.
describe('analytics without a key', () => {
  beforeEach(() => _resetForTest());

  it('trackOncePer dedupes within a scope and resets with it', () => {
    trackOncePer('fire-view', 'draw_used', { tool: 'marker' });
    trackOncePer('fire-view', 'draw_used', { tool: 'marker' });
    trackOncePer('fire-view', 'draw_used', { tool: 'line' });
    resetScope('fire-view');
    trackOncePer('fire-view', 'draw_used', { tool: 'marker' });
    expect(_pageLoadCountForTest()).toBe(0); // keyless: nothing counted
  });

  it('identify, person properties and reset are no-ops without a key', () => {
    for (const fn of Object.values(sdk)) fn.mockReset();
    identifyUser('uid-1', { email: 'crew@example.gov' });
    setUserProperties({ gps_insight_connected: true });
    resetUser();
    expect(sdk.identify).not.toHaveBeenCalled();
    expect(sdk.setPersonProperties).not.toHaveBeenCalled();
    expect(sdk.reset).not.toHaveBeenCalled();
  });

  it('track is safe without a key (no queue growth, no network)', () => {
    for (let i = 0; i < 500; i++) track('layer_toggled', { i });
    expect(_pageLoadCountForTest()).toBe(0);
    expect(sdk.init).not.toHaveBeenCalled();
  });
});

describe('analytics with a key', () => {
  async function freshModule() {
    vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test');
    vi.resetModules();
    return import('./analytics');
  }

  beforeEach(() => {
    for (const fn of Object.values(sdk)) fn.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('queues events until the SDK loads, then replays them in order', async () => {
    const a = await freshModule();
    a.track('layer_toggled', { layer: 'hotspots', on: false });
    a.track('basemap_changed', { basemap: 'topo' });
    expect(sdk.capture).not.toHaveBeenCalled();
    expect(a._pendingCountForTest()).toBe(2);

    await a._loadForTest();

    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(sdk.init).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({ persistence: 'localStorage', defaults: a.POSTHOG_DEFAULTS }),
    );
    expect(sdk.capture.mock.calls).toEqual([
      ['layer_toggled', { layer: 'hotspots', on: false }],
      ['basemap_changed', { basemap: 'topo' }],
    ]);
    expect(a._pendingCountForTest()).toBe(0);

    // After load, events go straight to the SDK.
    a.track('theme_changed', { theme: 'light' });
    expect(sdk.capture).toHaveBeenLastCalledWith('theme_changed', { theme: 'light' });
  });

  it('tags every event with how the app is open', async () => {
    const a = await freshModule();
    await a._loadForTest();
    expect(sdk.register).toHaveBeenCalledWith({ display_mode: 'browser' });
  });

  it('initializes once however often load is requested', async () => {
    const a = await freshModule();
    await Promise.all([a._loadForTest(), a._loadForTest(), a._loadForTest()]);
    expect(sdk.init).toHaveBeenCalledTimes(1);
  });

  it('still rate-limits explicit events', async () => {
    const a = await freshModule();
    await a._loadForTest();
    for (let i = 0; i < 100; i++) a.track('layer_toggled', { i });
    expect(sdk.capture).toHaveBeenCalledTimes(30); // MAX_PER_MINUTE
  });

  it('bounds the pre-load queue', async () => {
    const a = await freshModule();
    vi.useFakeTimers({ toFake: ['Date'] });
    for (let m = 0; m < 5; m++) {
      // spread across simulated minutes so the rate limiter isn't what caps it
      vi.setSystemTime(new Date(Date.UTC(2026, 8, 24, 12, m * 2)));
      for (let i = 0; i < 30; i++) a.track('layer_toggled', { m, i });
    }
    vi.useRealTimers();
    expect(a._pendingCountForTest()).toBe(100); // MAX_PENDING
  });
  it('identifies a signed-in visitor before the queued events replay', async () => {
    const a = await freshModule();
    a.track('fire_opened', { fire: 'x' });
    a.identifyUser('uid-1', { email: 'crew@example.gov', auth_provider: 'google', has_account: true });
    a.setUserProperties({ gps_insight_connected: true });
    expect(sdk.identify).not.toHaveBeenCalled();

    await a._loadForTest();

    expect(sdk.identify).toHaveBeenCalledWith('uid-1', {
      email: 'crew@example.gov',
      auth_provider: 'google',
      has_account: true,
    });
    expect(sdk.setPersonProperties).toHaveBeenCalledWith({ gps_insight_connected: true });
    const order = (fn: { mock: { invocationCallOrder: number[] } }) => fn.mock.invocationCallOrder[0];
    expect(order(sdk.identify)).toBeLessThan(order(sdk.capture));
    expect(sdk.reset).not.toHaveBeenCalled();
  });

  it('a sign-out before load drops the pending identity and resets', async () => {
    const a = await freshModule();
    a.identifyUser('uid-1', { email: 'crew@example.gov' });
    a.setUserProperties({ gps_insight_connected: true });
    a.resetUser();
    await a._loadForTest();
    expect(sdk.reset).toHaveBeenCalledTimes(1);
    expect(sdk.identify).not.toHaveBeenCalled();
    expect(sdk.setPersonProperties).not.toHaveBeenCalled();
  });

  it('after load, identity calls go straight to the SDK', async () => {
    const a = await freshModule();
    await a._loadForTest();
    a.identifyUser('uid-2', { email: 'b@example.gov' });
    a.setUserProperties({ gps_insight_connected: false });
    a.resetUser();
    expect(sdk.identify).toHaveBeenCalledWith('uid-2', { email: 'b@example.gov' });
    expect(sdk.setPersonProperties).toHaveBeenCalledWith({ gps_insight_connected: false });
    expect(sdk.reset).toHaveBeenCalledTimes(1);
  });
});


describe('displayMode', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is standalone in an iOS Home Screen app', async () => {
    vi.stubGlobal('navigator', { standalone: true });
    expect((await import('./analytics')).displayMode()).toBe('standalone');
  });

  it('is standalone in an installed app elsewhere', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(display-mode: standalone)' }));
    expect((await import('./analytics')).displayMode()).toBe('standalone');
  });

  it('is browser otherwise', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect((await import('./analytics')).displayMode()).toBe('browser');
  });
});
