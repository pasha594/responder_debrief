/**
 * The one-time data mover (docs/seo-plan.md 1.12). It carries what the app
 * saved on a device under the old domain (incibrief.com) to the new one
 * (responderbrief.com).
 *
 * A browser keeps each origin's storage apart, so only a page on the old
 * origin can read the old data. The new site opens {LEGACY_ORIGIN}/move in
 * a popup: it has to be a top-level window, because an embedded frame
 * would see partitioned, empty storage. The two windows talk with
 * postMessage, and each checks the other's exact origin.
 *
 * What moves:
 *  - localStorage: drawings (rd-draw:<fire id>) and a few settings;
 *  - OPFS (the browser's private file storage):
 *    - user-maps/: imported PDF maps, the user's own files;
 *    - packs/: offline fire downloads, which can be fetched again but
 *      slowly.
 * What doesn't: the sign-in session (sign in again), analytics ids, and
 * in-flight markers (rd-auth-email, rd-usermap-import).
 *
 * Nothing is deleted on the old origin, so a failed move can be retried.
 *
 * This module is shared by both sides (src/move/sender.ts runs on the old
 * origin, src/move/receiver.ts in the app on the new one). It has no
 * imports, so the small move page doesn't pull app code in.
 */

/** The page on the old origin that hands its data over. */
export const LEGACY_ORIGIN: string = import.meta.env.VITE_MOVE_FROM || 'https://incibrief.com';

/**
 * The only origins the move page will hand data to. Fixed at build time:
 * the popup trusts nothing a URL or a message says about where it should
 * send data.
 */
export const MOVE_RECEIVERS: readonly string[] = (
  import.meta.env.VITE_MOVE_TO || 'https://responderbrief.com'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export const MOVE_PATH = '/move';
export const MOVE_PROTOCOL = 'rd-move';
export const MOVE_VERSION = 1;
/** File bytes per message. The sender waits for an ack after each one,
 * so memory use stays at about one chunk per side. */
export const MOVE_CHUNK_BYTES = 4 * 1024 * 1024;

/** localStorage on the new origin: the move finished (ISO time), or the
 * user closed the banner. Either hides the banner. */
export const MOVE_DONE_KEY = 'rd-move-done';
export const MOVE_DISMISSED_KEY = 'rd-move-dismissed';

// ---------- what may move ----------

export type FileRoot = 'packs' | 'user-maps';
export const FILE_ROOTS: readonly FileRoot[] = ['packs', 'user-maps'];

/** Each root's commit marker. A folder counts as saved only once this
 * file exists (offline/packs.ts, userMaps/storage.ts), so the sender
 * sends it last: a move cut short leaves an unfinished folder, which the
 * app ignores (packs) or deletes (maps). */
export const COMMIT_FILE: Record<FileRoot, string> = {
  packs: 'pack.json',
  'user-maps': 'meta.json',
};

/** One fire's drawings, keyed by its id from the URL (map/layers/drawLayer.ts). */
export const DRAW_PREFIX = 'rd-draw:';

/** Settings worth keeping. The owners: state/store.ts (theme, map style
 * per theme), panels/LegendBar.tsx, fleet/fleetStore.ts. */
export const SETTING_KEYS: readonly string[] = [
  'rd-theme',
  'rd-map-style-dark',
  'rd-map-style-light',
  'rd-map-key-open',
  'rd-fleet-visible',
];

const FOLDER_RE = /^[0-9A-Za-z_-]{1,80}$/;
// No leading dot: rules out "." and "..".
const NAME_RE = /^[0-9A-Za-z_-][0-9A-Za-z._-]{0,99}$/;
const MAX_DRAWING_CHARS = 2_000_000;
const MAX_SETTING_CHARS = 100;

export interface FilePath {
  root: FileRoot;
  folder: string;
  name: string;
}

/** `root/folder/name`, or null for anything else. The receiver writes only
 * paths this accepts. */
export function parseFilePath(path: unknown): FilePath | null {
  if (typeof path !== 'string') return null;
  const parts = path.split('/');
  if (parts.length !== 3) return null;
  const [root, folder, name] = parts;
  if (!(FILE_ROOTS as readonly string[]).includes(root)) return null;
  if (!FOLDER_RE.test(folder) || !NAME_RE.test(name)) return null;
  return { root: root as FileRoot, folder, name };
}

export function filePath(root: FileRoot, folder: string, name: string): string {
  return `${root}/${folder}/${name}`;
}

export function isDrawingKey(key: string): boolean {
  return key.startsWith(DRAW_PREFIX) && FOLDER_RE.test(key.slice(DRAW_PREFIX.length).replace(/[{}]/g, ''));
}

export function isMovableKey(key: unknown): key is string {
  return typeof key === 'string' && (SETTING_KEYS.includes(key) || isDrawingKey(key));
}

/** A drawing is a GeoJSON Feature with a geometry and a properties.fid. */
function isDrawFeature(f: unknown): f is { properties: { fid: unknown } } {
  if (!f || typeof f !== 'object') return false;
  const o = f as { type?: unknown; geometry?: unknown; properties?: unknown };
  return (
    o.type === 'Feature' &&
    !!o.geometry &&
    typeof o.geometry === 'object' &&
    !!o.properties &&
    typeof o.properties === 'object'
  );
}

function parseDrawings(raw: string | null): unknown[] | null {
  if (raw === null || raw.length > MAX_DRAWING_CHARS) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(isDrawFeature) ? parsed : null;
  } catch {
    return null;
  }
}

/** The value is one this app could have written under that key. */
export function isValidValue(key: string, value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (isDrawingKey(key)) return parseDrawings(value) !== null;
  return SETTING_KEYS.includes(key) && value.length <= MAX_SETTING_CHARS;
}

const fidOf = (f: unknown) => (f as { properties: { fid?: unknown } }).properties.fid;

/**
 * One fire's drawings after a move: everything already saved on the new
 * origin, plus each incoming mark it doesn't have (same fid = same mark;
 * the new origin's copy wins). Null when the incoming value is unusable.
 */
export function mergeDrawings(existing: string | null, incoming: string): string | null {
  const add = parseDrawings(incoming);
  if (!add) return null;
  const have = parseDrawings(existing) ?? [];
  if (!have.length) return add.length ? JSON.stringify(add) : null;
  const fids = new Set<unknown>(have.map(fidOf).filter((x) => x !== undefined));
  const merged = [...have, ...add.filter((f) => fidOf(f) === undefined || !fids.has(fidOf(f)))];
  return JSON.stringify(merged);
}

// ---------- messages ----------

export interface MoveSummary {
  /** Fires with drawings. */
  drawings: number;
  settings: number;
  /** Imported PDFs (one may hold several maps). */
  maps: number;
  /** Offline fires. */
  packs: number;
  bytes: number;
}

export const EMPTY_SUMMARY: MoveSummary = { drawings: 0, settings: 0, maps: 0, packs: 0, bytes: 0 };

/** Sent by the move page (old origin) to the app (new origin). */
export type SenderMsg =
  | { t: 'hello' }
  | { t: 'begin'; files: number; bytes: number }
  | { t: 'kv'; entries: [string, string][] }
  | { t: 'chunk'; path: string; size: number; offset: number; data: ArrayBuffer; last: boolean }
  | { t: 'end'; summary: MoveSummary }
  | { t: 'cancel' };

/** Sent by the app (new origin) to the move page (old origin). */
export type ReceiverMsg =
  | {
      t: 'welcome';
      /** The new origin can save files (OPFS with createWritable). */
      files: boolean;
      /** Folders the new origin already holds, by root: the sender skips them. */
      have: Record<FileRoot, string[]>;
      /** Free storage on the new origin, when the browser says. */
      freeBytes: number | null;
    }
  | { t: 'ack' }
  | { t: 'error'; message: string }
  | { t: 'done' };

type Wire<M> = M & { p: typeof MOVE_PROTOCOL; v: typeof MOVE_VERSION };

export function wrap<M extends SenderMsg | ReceiverMsg>(msg: M): Wire<M> {
  return { p: MOVE_PROTOCOL, v: MOVE_VERSION, ...msg };
}

function isWire(data: unknown): data is { p: string; v: number; t: string } {
  if (!data || typeof data !== 'object') return false;
  const d = data as { p?: unknown; v?: unknown; t?: unknown };
  return d.p === MOVE_PROTOCOL && d.v === MOVE_VERSION && typeof d.t === 'string';
}

const isNat = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

/** A well-formed message from the move page, or null. Shapes are checked
 * here; paths, keys and values are checked again where they're used. */
export function readSenderMsg(data: unknown): SenderMsg | null {
  if (!isWire(data)) return null;
  const d = data as Record<string, unknown>;
  switch (d.t) {
    case 'hello':
    case 'cancel':
      return { t: d.t };
    case 'begin':
      return isNat(d.files) && isNat(d.bytes) ? { t: 'begin', files: d.files, bytes: d.bytes } : null;
    case 'kv':
      return Array.isArray(d.entries) &&
        d.entries.every(
          (e) => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && typeof e[1] === 'string',
        )
        ? { t: 'kv', entries: d.entries as [string, string][] }
        : null;
    case 'chunk':
      return typeof d.path === 'string' &&
        isNat(d.size) &&
        isNat(d.offset) &&
        d.data instanceof ArrayBuffer &&
        d.data.byteLength <= MOVE_CHUNK_BYTES &&
        d.offset + d.data.byteLength <= d.size &&
        typeof d.last === 'boolean'
        ? { t: 'chunk', path: d.path, size: d.size, offset: d.offset, data: d.data, last: d.last }
        : null;
    case 'end': {
      const s = d.summary as Record<string, unknown> | null;
      if (!s || typeof s !== 'object') return null;
      const keys = Object.keys(EMPTY_SUMMARY) as (keyof MoveSummary)[];
      if (!keys.every((k) => isNat(s[k]))) return null;
      return { t: 'end', summary: Object.fromEntries(keys.map((k) => [k, s[k]])) as unknown as MoveSummary };
    }
    default:
      return null;
  }
}

export function readReceiverMsg(data: unknown): ReceiverMsg | null {
  if (!isWire(data)) return null;
  const d = data as Record<string, unknown>;
  switch (d.t) {
    case 'ack':
    case 'done':
      return { t: d.t };
    case 'error':
      return typeof d.message === 'string' ? { t: 'error', message: d.message.slice(0, 300) } : null;
    case 'welcome': {
      const have = d.have as Record<string, unknown> | null;
      if (typeof d.files !== 'boolean' || !have || typeof have !== 'object') return null;
      const lists = FILE_ROOTS.map((r) => have[r]);
      if (!lists.every((l) => Array.isArray(l) && l.every((x) => typeof x === 'string'))) return null;
      const free = d.freeBytes === null || isNat(d.freeBytes) ? (d.freeBytes as number | null) : null;
      return {
        t: 'welcome',
        files: d.files,
        have: { packs: lists[0] as string[], 'user-maps': lists[1] as string[] },
        freeBytes: free,
      };
    }
    default:
      return null;
  }
}

// ---------- small shared helpers ----------

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/** The sender's half of the transfer, in send order: per folder, every
 * file and then its commit marker. Pure, so it is unit-tested. */
export function orderFiles<T extends { name: string }>(root: FileRoot, files: T[]): T[] {
  const commit = COMMIT_FILE[root];
  return [
    ...files.filter((f) => f.name !== commit).sort((a, b) => a.name.localeCompare(b.name)),
    ...files.filter((f) => f.name === commit),
  ];
}
