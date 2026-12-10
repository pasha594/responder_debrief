/**
 * The whole move in memory: the move page's scan and send (sender.ts)
 * against the app's receiver (receiver.ts), each with its own fake
 * localStorage and file storage.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDir, MemoryStorage } from './fakeStorage.testutil';
import { MOVE_CHUNK_BYTES, MOVE_DONE_KEY, type ReceiverMsg, type SenderMsg } from './protocol';
import { MoveReceiver } from './receiver';
import { planMove, runMove, scanOldData, type Channel } from './sender';

const ALL = { drawings: true, settings: true, maps: true, packs: true };
const DOC = '0123456789abcdef';
const FIRE = '{8A1B2C3D-0000-4000-8000-000000000001}';

const feature = (fid: string) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [-120, 45] },
  properties: { fid, kind: 'point' },
});

function bytes(n: number, seed: number): Uint8Array {
  const out = new Uint8Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    out[i] = x >>> 24;
  }
  return out;
}

/** Byte equality without vitest's element-by-element diff (slow on 9 MB). */
const same = (a: Uint8Array | undefined, b: Uint8Array | undefined) =>
  !!a && !!b && Buffer.from(a).equals(Buffer.from(b));

const packMeta = (name: string) =>
  JSON.stringify({ version: 1, slug: 'x', corneaId: FIRE, name, state: 'OR', files: {}, prefixes: [] });

let oldFs: FakeDir;
let oldLs: MemoryStorage;
let newFs: FakeDir;
let newLs: MemoryStorage;
let pdf: Uint8Array;

beforeEach(() => {
  oldFs = new FakeDir();
  oldLs = new MemoryStorage();
  newFs = new FakeDir();
  newLs = new MemoryStorage();
  // A 9 MiB PDF crosses two chunk boundaries.
  pdf = bytes(MOVE_CHUNK_BYTES * 2 + 1234, 7);

  oldFs.put(`user-maps/${DOC}/source.pdf`, pdf);
  oldFs.put(`user-maps/${DOC}/p1.jpg`, bytes(5000, 1));
  oldFs.put(`user-maps/${DOC}/p1.thumb.jpg`, bytes(300, 2));
  oldFs.put(`user-maps/${DOC}/meta.json`, JSON.stringify([{ fileName: 'Hagen IAP.pdf' }]));
  oldFs.put('user-maps/fedcba9876543210/source.pdf', bytes(100, 3)); // unfinished import
  oldFs.put('packs/hagen-or/aaaaaaaaaaaaaaaa.png', bytes(2000, 4));
  oldFs.put('packs/hagen-or/bbbbbbbbbbbbbbbb.json', '{"a":1}');
  oldFs.put('packs/hagen-or/empty.json', '');
  oldFs.put('packs/hagen-or/pack.json', packMeta('Hagen'));
  oldFs.put('packs/half-done/cccccccccccccccc.png', bytes(10, 5)); // no pack.json

  oldLs.setItem(`rd-draw:${FIRE}`, JSON.stringify([feature('a'), feature('b')]));
  oldLs.setItem('rd-draw:emptyfire', '[]');
  oldLs.setItem('rd-theme', 'light');
  oldLs.setItem('rd-map-style-light', 'voyager');
  oldLs.setItem('rd-auth-email', 'someone@example.invalid');
  oldLs.setItem('ph_token_posthog', '{"distinct_id":"x"}');

  vi.stubGlobal('navigator', { storage: { getDirectory: async () => oldFs.asHandle() } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function receiver(fs: FakeDir | null = newFs) {
  return new MoveReceiver({
    storage: newLs,
    root: async () => fs?.asHandle() ?? null,
    freeBytes: async () => 10 ** 12,
  });
}

/** A channel straight into the receiver; `cut` breaks it after n requests. */
function direct(rx: MoveReceiver, cut = Infinity): Channel & { sent: SenderMsg[] } {
  const sent: SenderMsg[] = [];
  return {
    sent,
    async request(msg) {
      if (sent.length >= cut) throw new Error('connection lost');
      sent.push(msg);
      const reply = await rx.handle(msg);
      if (!reply) throw new Error('no reply');
      return reply;
    },
  };
}

async function hello(rx: MoveReceiver) {
  const w = (await rx.handle({ t: 'hello' })) as Extract<ReceiverMsg, { t: 'welcome' }>;
  expect(w.t).toBe('welcome');
  return w;
}

describe('scanOldData', () => {
  it('finds committed folders, drawings and settings only', async () => {
    const data = await scanOldData(oldLs);
    expect(data.maps.map((m) => [m.folder, m.label])).toEqual([[DOC, 'Hagen IAP.pdf']]);
    expect(data.packs.map((p) => [p.folder, p.label])).toEqual([['hagen-or', 'Hagen, OR']]);
    expect(data.maps[0].files.at(-1)?.name).toBe('meta.json');
    expect(data.packs[0].files.at(-1)?.name).toBe('pack.json');
    expect(data.drawings.map(([k]) => k)).toEqual([`rd-draw:${FIRE}`]);
    expect(data.settings.map(([k]) => k).sort()).toEqual(['rd-map-style-light', 'rd-theme']);
  });

  it('copes with no file storage', async () => {
    vi.stubGlobal('navigator', {});
    const data = await scanOldData(oldLs);
    expect(data.maps).toEqual([]);
    expect(data.packs).toEqual([]);
    expect(data.drawings).toHaveLength(1);
  });
});

describe('a full move', () => {
  it('copies every chosen item byte for byte', async () => {
    newLs.setItem(`rd-draw:${FIRE}`, JSON.stringify([feature('b'), feature('z')]));
    const rx = receiver();
    const welcome = await hello(rx);
    const plan = planMove(await scanOldData(oldLs), ALL, welcome);
    expect(plan.summary).toMatchObject({ drawings: 1, settings: 2, maps: 1, packs: 1 });

    const progress: number[] = [];
    await runMove(plan, direct(rx), (p) => progress.push(p.sent));
    expect(progress.at(-1)).toBe(plan.bytes);

    expect(same(newFs.get(`user-maps/${DOC}/source.pdf`)?.data, pdf)).toBe(true);
    expect(same(newFs.get(`user-maps/${DOC}/p1.jpg`)?.data, oldFs.get(`user-maps/${DOC}/p1.jpg`)?.data)).toBe(true);
    expect(newFs.text(`user-maps/${DOC}/meta.json`)).toBe(oldFs.text(`user-maps/${DOC}/meta.json`));
    expect(newFs.text('packs/hagen-or/pack.json')).toBe(packMeta('Hagen'));
    expect(newFs.get('packs/hagen-or/empty.json')?.data.length).toBe(0);
    expect(newFs.get('packs/half-done/cccccccccccccccc.png')).toBeUndefined();
    expect(newFs.get('user-maps/fedcba9876543210/source.pdf')).toBeUndefined();

    const fids = JSON.parse(newLs.getItem(`rd-draw:${FIRE}`)!).map(
      (f: { properties: { fid: string } }) => f.properties.fid,
    );
    expect(fids).toEqual(['b', 'z', 'a']);
    expect(newLs.getItem('rd-theme')).toBe('light');
    expect(newLs.getItem('rd-map-style-light')).toBe('voyager');
    expect(newLs.getItem('rd-auth-email')).toBeNull();
    expect(newLs.getItem('ph_token_posthog')).toBeNull();
    expect(newLs.getItem('rd-draw:emptyfire')).toBeNull();
    expect(newLs.getItem(MOVE_DONE_KEY)).not.toBeNull();
    expect(rx.counts).toEqual({ drawings: 1, settings: 2 });
  });

  it('changes nothing on the old origin', async () => {
    const before = JSON.stringify([...oldFs.children.keys()]) + oldLs.length;
    const rx = receiver();
    await runMove(planMove(await scanOldData(oldLs), ALL, await hello(rx)), direct(rx), () => {});
    expect(JSON.stringify([...oldFs.children.keys()]) + oldLs.length).toBe(before);
    expect(same(oldFs.get(`user-maps/${DOC}/source.pdf`)?.data, pdf)).toBe(true);
  });

  it('skips folders the new origin already has, and refuses writes into them', async () => {
    newFs.put('packs/hagen-or/pack.json', packMeta('Hagen (newer)'));
    newFs.put('packs/hagen-or/aaaaaaaaaaaaaaaa.png', bytes(10, 9));
    const rx = receiver();
    const welcome = await hello(rx);
    expect(welcome.have.packs).toEqual(['hagen-or']);
    const plan = planMove(await scanOldData(oldLs), ALL, welcome);
    expect(plan.folders.map((f) => f.folder)).toEqual([DOC]);
    await runMove(plan, direct(rx), () => {});
    expect(newFs.text('packs/hagen-or/pack.json')).toBe(packMeta('Hagen (newer)'));

    const reply = await rx.handle({
      t: 'chunk',
      path: 'packs/hagen-or/aaaaaaaaaaaaaaaa.png',
      size: 1,
      offset: 0,
      data: new ArrayBuffer(1),
      last: true,
    });
    expect(reply).toEqual({ t: 'error', message: 'Already saved here' });
    expect(newFs.get('packs/hagen-or/aaaaaaaaaaaaaaaa.png')?.data.length).toBe(10);
  });

  it('leaves an unfinished folder after a lost connection, and a retry completes it', async () => {
    const rx = receiver();
    const plan = planMove(await scanOldData(oldLs), ALL, await hello(rx));
    // begin, kv, p1.jpg, p1.thumb.jpg, then the first of the PDF's three chunks
    await expect(runMove(plan, direct(rx, 5), () => {})).rejects.toThrow('connection lost');
    await rx.abort(); // what the app does when the window closes
    expect(newFs.get(`user-maps/${DOC}/meta.json`)).toBeUndefined();
    // The half-written PDF was discarded: its handle exists but holds nothing.
    expect(newFs.get(`user-maps/${DOC}/source.pdf`)?.data.length ?? 0).toBe(0);

    const rx2 = receiver();
    const plan2 = planMove(await scanOldData(oldLs), ALL, await hello(rx2));
    expect(plan2.folders.map((f) => f.folder).sort()).toEqual([DOC, 'hagen-or'].sort());
    await runMove(plan2, direct(rx2), () => {});
    expect(same(newFs.get(`user-maps/${DOC}/source.pdf`)?.data, pdf)).toBe(true);
    // Drawings sent twice don't duplicate.
    expect(JSON.parse(newLs.getItem(`rd-draw:${FIRE}`)!)).toHaveLength(2);
  });

  it('moves only drawings and settings where files can’t be saved', async () => {
    const rx = receiver(null);
    const welcome = await hello(rx);
    expect(welcome.files).toBe(false);
    const plan = planMove(await scanOldData(oldLs), ALL, welcome);
    expect(plan.folders).toEqual([]);
    await runMove(plan, direct(rx), () => {});
    expect(newLs.getItem(`rd-draw:${FIRE}`)).not.toBeNull();
  });

  it('honours what the user unticked', async () => {
    const rx = receiver();
    const plan = planMove(
      await scanOldData(oldLs),
      { drawings: true, settings: false, maps: true, packs: false },
      await hello(rx),
    );
    await runMove(plan, direct(rx), () => {});
    expect(newFs.get('packs/hagen-or/pack.json')).toBeUndefined();
    expect(newLs.getItem('rd-theme')).toBeNull();
    expect(newFs.get(`user-maps/${DOC}/meta.json`)).toBeDefined();
  });
});

describe('the receiver refuses', () => {
  const chunk = (over: Partial<Extract<SenderMsg, { t: 'chunk' }>> = {}): SenderMsg => ({
    t: 'chunk',
    path: 'packs/a/b.png',
    size: 4,
    offset: 0,
    data: new ArrayBuffer(4),
    last: true,
    ...over,
  });

  it('paths outside the app’s folders', async () => {
    const rx = receiver();
    await hello(rx);
    expect(await rx.handle(chunk({ path: 'packs/../evil' }))).toMatchObject({ t: 'error' });
    expect(await rx.handle(chunk({ path: 'secrets/a/b' }))).toMatchObject({ t: 'error' });
    expect(newFs.children.size).toBe(0);
  });

  it('chunks out of order, or a file cut short', async () => {
    const rx = receiver();
    await hello(rx);
    expect(await rx.handle(chunk({ offset: 2, data: new ArrayBuffer(2) }))).toMatchObject({
      message: 'Data arrived out of order',
    });
    expect(await rx.handle(chunk({ size: 8, last: true }))).toMatchObject({
      message: 'A file arrived incomplete',
    });
    expect(newFs.get('packs/a/b.png')?.data.length ?? 0).toBe(0);
  });

  it('keys it doesn’t own, silently', async () => {
    const rx = receiver();
    await hello(rx);
    await rx.handle({
      t: 'kv',
      entries: [
        ['rd-auth-email', 'x@y.z'],
        ['firebase:authUser:k:[DEFAULT]', '{}'],
        ['rd-draw:abc', 'not json'],
        ['rd-theme', 'dark'],
      ],
    });
    expect(newLs.length).toBe(1);
    expect(newLs.getItem('rd-theme')).toBe('dark');
  });

  it('says so when storage is full', async () => {
    const rx = receiver();
    await hello(rx);
    // Every new file in this folder fails to write.
    const dir = await (await newFs.getDirectoryHandle('packs', { create: true })).getDirectoryHandle('a', {
      create: true,
    });
    const fh = await dir.getFileHandle('b.png', { create: true });
    fh.failWith = () => Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    expect(await rx.handle(chunk())).toEqual({ t: 'error', message: 'Not enough storage space on this device' });
  });
});
