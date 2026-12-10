import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  COMMIT_FILE,
  DRAW_PREFIX,
  LEGACY_ORIGIN,
  MOVE_CHUNK_BYTES,
  MOVE_RECEIVERS,
  SETTING_KEYS,
  isMovableKey,
  isValidValue,
  mergeDrawings,
  orderFiles,
  parseFilePath,
  readReceiverMsg,
  readSenderMsg,
  wrap,
} from './protocol';

const feature = (fid: string, x = 0) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [x, 0] },
  properties: { fid, kind: 'point' },
});

describe('origins', () => {
  it('moves from incibrief.com to responderbrief.com only', () => {
    expect(LEGACY_ORIGIN).toBe('https://incibrief.com');
    expect(MOVE_RECEIVERS).toEqual(['https://responderbrief.com']);
  });
});

describe('parseFilePath', () => {
  it('accepts the layouts the app writes', () => {
    expect(parseFilePath('packs/hagen-or-2026/0123456789abcdef.png')).toEqual({
      root: 'packs',
      folder: 'hagen-or-2026',
      name: '0123456789abcdef.png',
    });
    expect(parseFilePath('packs/chipmunk/pack.json')?.name).toBe('pack.json');
    expect(parseFilePath('user-maps/0123456789abcdef/p2.thumb.jpg')?.root).toBe('user-maps');
    expect(parseFilePath('user-maps/0123456789abcdef/source.pdf')).not.toBeNull();
  });

  it.each([
    'packs/../pack.json',
    'packs/a/..',
    'packs/a/.',
    'packs/a/.hidden',
    'packs/./a',
    'other/a/b',
    'packs/a',
    'packs/a/b/c',
    '/packs/a/b',
    'packs/a\\b/c',
    'packs/a b/c',
    'packs/ä/c',
    `packs/${'a'.repeat(81)}/c`,
    `packs/a/${'b'.repeat(101)}`,
    '',
  ])('refuses %j', (p) => {
    expect(parseFilePath(p)).toBeNull();
  });

  it('refuses non-strings', () => {
    expect(parseFilePath(undefined)).toBeNull();
    expect(parseFilePath(['packs', 'a', 'b'])).toBeNull();
  });
});

describe('keys and values', () => {
  it('moves drawings and the listed settings only', () => {
    expect(isMovableKey('rd-draw:{8A1B2C3D-0000-4000-8000-000000000001}')).toBe(true);
    expect(isMovableKey('rd-draw:8a1b2c3d-0000-4000-8000-000000000001')).toBe(true);
    for (const k of SETTING_KEYS) expect(isMovableKey(k)).toBe(true);
    for (const k of [
      'rd-auth-email',
      'rd-usermap-import',
      'rd-fleet-connected',
      'rd-move-done',
      'ph_abc_posthog',
      'firebase:authUser:key:[DEFAULT]',
      'rd-draw:',
      'rd-draw:../x',
      'rd-draw:a b',
    ]) {
      expect(isMovableKey(k), k).toBe(false);
    }
  });

  it('checks drawing values are features', () => {
    const k = `${DRAW_PREFIX}abc`;
    expect(isValidValue(k, JSON.stringify([feature('d1')]))).toBe(true);
    expect(isValidValue(k, '[]')).toBe(true);
    expect(isValidValue(k, '{}')).toBe(false);
    expect(isValidValue(k, '[1]')).toBe(false);
    expect(isValidValue(k, JSON.stringify([{ type: 'Feature', properties: {} }]))).toBe(false);
    expect(isValidValue(k, 'not json')).toBe(false);
    expect(isValidValue(k, null)).toBe(false);
  });

  it('caps setting values', () => {
    expect(isValidValue('rd-theme', 'light')).toBe(true);
    expect(isValidValue('rd-theme', 'x'.repeat(101))).toBe(false);
    expect(isValidValue('rd-auth-email', 'a@b.c')).toBe(false);
  });

  // The keys are copied here so the move page needn't load app code. This
  // fails if an owner renames one.
  it('matches the keys the app writes', () => {
    const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
    expect(src('map/layers/drawLayer.ts')).toContain('`rd-draw:${corneaId}`');
    expect(src('state/store.ts')).toContain("'rd-theme'");
    expect(src('state/store.ts')).toContain('`rd-map-style-${');
    expect(src('panels/LegendBar.tsx')).toContain("'rd-map-key-open'");
    expect(src('fleet/fleetStore.ts')).toContain("'rd-fleet-visible'");
    expect(src('offline/packs.ts')).toContain("'pack.json'");
    expect(src('userMaps/storage.ts')).toContain("const META = 'meta.json'");
    expect(src('userMaps/storage.ts')).toContain("const ROOT = 'user-maps'");
    expect(src('offline/opfs.ts')).toContain("getDirectoryHandle('packs'");
  });
});

describe('mergeDrawings', () => {
  it('keeps the new origin’s marks and adds the missing ones', () => {
    const have = JSON.stringify([feature('a', 1), feature('b', 1)]);
    const incoming = JSON.stringify([feature('b', 2), feature('c', 2)]);
    const merged = JSON.parse(mergeDrawings(have, incoming)!);
    expect(merged.map((f: { properties: { fid: string } }) => f.properties.fid)).toEqual(['a', 'b', 'c']);
    expect(merged[1].geometry.coordinates[0]).toBe(1);
  });

  it('takes the incoming marks when there are none here', () => {
    const incoming = JSON.stringify([feature('a')]);
    expect(mergeDrawings(null, incoming)).toBe(incoming);
    expect(mergeDrawings('garbage', incoming)).toBe(incoming);
  });

  it('writes nothing for empty or broken input', () => {
    expect(mergeDrawings(null, '[]')).toBeNull();
    expect(mergeDrawings(null, '{"x":1}')).toBeNull();
  });
});

describe('orderFiles', () => {
  it('sends the commit marker last', () => {
    const files = [{ name: 'pack.json' }, { name: 'b.png' }, { name: 'a.png' }];
    expect(orderFiles('packs', files).map((f) => f.name)).toEqual(['a.png', 'b.png', COMMIT_FILE.packs]);
    const maps = [{ name: 'meta.json' }, { name: 'source.pdf' }, { name: 'p1.jpg' }];
    expect(orderFiles('user-maps', maps).at(-1)?.name).toBe('meta.json');
  });
});

describe('messages', () => {
  const chunk = (over: Record<string, unknown> = {}) =>
    wrap({ t: 'chunk', path: 'packs/a/b.png', size: 10, offset: 0, data: new ArrayBuffer(10), last: true, ...over } as never);

  it('reads well-formed sender messages', () => {
    expect(readSenderMsg(wrap({ t: 'hello' }))).toEqual({ t: 'hello' });
    expect(readSenderMsg(chunk())?.t).toBe('chunk');
    expect(readSenderMsg(wrap({ t: 'kv', entries: [['rd-theme', 'light']] }))?.t).toBe('kv');
    expect(
      readSenderMsg(wrap({ t: 'end', summary: { drawings: 1, settings: 0, maps: 0, packs: 2, bytes: 5 } })),
    ).toEqual({ t: 'end', summary: { drawings: 1, settings: 0, maps: 0, packs: 2, bytes: 5 } });
  });

  it('drops anything else', () => {
    expect(readSenderMsg({ t: 'hello' })).toBeNull(); // no protocol tag
    expect(readSenderMsg({ ...wrap({ t: 'hello' }), v: 2 })).toBeNull();
    expect(readSenderMsg(wrap({ t: 'nope' } as never))).toBeNull();
    expect(readSenderMsg(chunk({ offset: 5 }))).toBeNull(); // runs past size
    expect(readSenderMsg(chunk({ offset: -1 }))).toBeNull();
    expect(readSenderMsg(chunk({ data: 'xx' }))).toBeNull();
    expect(
      readSenderMsg(chunk({ size: MOVE_CHUNK_BYTES * 2, data: new ArrayBuffer(MOVE_CHUNK_BYTES + 1), last: false })),
    ).toBeNull();
    expect(readSenderMsg(wrap({ t: 'kv', entries: [['k', 1]] } as never))).toBeNull();
    expect(readSenderMsg(wrap({ t: 'end', summary: { drawings: -1 } } as never))).toBeNull();
    expect(readSenderMsg(null)).toBeNull();
    expect(readSenderMsg('rd-move')).toBeNull();
  });

  it('reads the receiver’s welcome', () => {
    const w = wrap({ t: 'welcome', files: true, have: { packs: ['a'], 'user-maps': [] }, freeBytes: 100 });
    expect(readReceiverMsg(w)).toEqual({ t: 'welcome', files: true, have: { packs: ['a'], 'user-maps': [] }, freeBytes: 100 });
    expect(readReceiverMsg({ ...w, have: { packs: 'a' } })).toBeNull();
    expect(readReceiverMsg({ ...w, freeBytes: -5 })).toMatchObject({ freeBytes: null });
    expect(readReceiverMsg(wrap({ t: 'error', message: 'x'.repeat(500) }))).toMatchObject({ t: 'error' });
  });
});
