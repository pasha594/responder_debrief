/**
 * The move page's half of the data mover (see protocol.ts): it runs on the
 * old origin, reads what the app saved there, and sends it to the app on
 * the new origin, one acknowledged message at a time. It only reads: nothing
 * on the old origin is changed or deleted.
 */
import {
  COMMIT_FILE,
  DRAW_PREFIX,
  EMPTY_SUMMARY,
  FILE_ROOTS,
  MOVE_CHUNK_BYTES,
  SETTING_KEYS,
  filePath,
  isMovableKey,
  isValidValue,
  orderFiles,
  readReceiverMsg,
  wrap,
  type FileRoot,
  type MoveSummary,
  type ReceiverMsg,
  type SenderMsg,
} from './protocol';

export interface OldFile {
  name: string;
  size: number;
  file: File;
}

export interface OldFolder {
  root: FileRoot;
  folder: string;
  /** For people: the fire's name, or the PDF's file name. */
  label: string;
  bytes: number;
  files: OldFile[];
}

export interface OldData {
  /** [key, value] per fire with drawings. */
  drawings: [string, string][];
  settings: [string, string][];
  maps: OldFolder[];
  packs: OldFolder[];
}

type DirEntries = AsyncIterable<[string, FileSystemHandle]>;
const entriesOf = (dir: FileSystemDirectoryHandle) =>
  (dir as unknown as { entries(): DirEntries }).entries();

async function childDir(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await dir.getDirectoryHandle(name);
  } catch {
    return null;
  }
}

function labelFor(root: FileRoot, folder: string, commit: string): string {
  try {
    const meta: unknown = JSON.parse(commit);
    if (root === 'packs') {
      const p = meta as { name?: unknown; state?: unknown };
      if (typeof p.name === 'string' && p.name) {
        return typeof p.state === 'string' && p.state ? `${p.name}, ${p.state}` : p.name;
      }
    } else if (Array.isArray(meta) && meta.length) {
      const m = meta[0] as { fileName?: unknown };
      if (typeof m.fileName === 'string' && m.fileName) {
        return meta.length > 1 ? `${m.fileName} (${meta.length} maps)` : m.fileName;
      }
    }
  } catch {
    /* fall through */
  }
  return folder;
}

/** One root's committed folders. A folder without its commit marker is an
 * unfinished download or import: the app on the old origin ignores it too. */
async function scanRoot(top: FileSystemDirectoryHandle, root: FileRoot): Promise<OldFolder[]> {
  const dir = await childDir(top, root);
  if (!dir) return [];
  const out: OldFolder[] = [];
  for await (const [folder, handle] of entriesOf(dir)) {
    if (handle.kind !== 'directory') continue;
    const files: OldFile[] = [];
    let commit: File | null = null;
    for await (const [name, fh] of entriesOf(handle as FileSystemDirectoryHandle)) {
      if (fh.kind !== 'file') continue;
      const file = await (fh as FileSystemFileHandle).getFile();
      files.push({ name, size: file.size, file });
      if (name === COMMIT_FILE[root]) commit = file;
    }
    if (!commit || commit.size === 0) continue;
    out.push({
      root,
      folder,
      label: labelFor(root, folder, await commit.text()),
      bytes: files.reduce((n, f) => n + f.size, 0),
      files: orderFiles(root, files),
    });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

/** Everything on this origin that can move. */
export async function scanOldData(storage: Storage = localStorage): Promise<OldData> {
  const drawings: [string, string][] = [];
  const settings: [string, string][] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !isMovableKey(key)) continue;
      const value = storage.getItem(key);
      if (!isValidValue(key, value)) continue;
      if (key.startsWith(DRAW_PREFIX)) {
        if (JSON.parse(value).length) drawings.push([key, value]);
      } else if (SETTING_KEYS.includes(key)) {
        settings.push([key, value]);
      }
    }
  } catch {
    /* storage blocked: nothing to read */
  }

  let maps: OldFolder[] = [];
  let packs: OldFolder[] = [];
  try {
    const top = await navigator.storage.getDirectory();
    [packs, maps] = await Promise.all(FILE_ROOTS.map((r) => scanRoot(top, r)));
  } catch {
    /* no OPFS here (or it's blocked): nothing saved in it either */
  }
  return { drawings, settings, maps, packs };
}

export interface Selection {
  drawings: boolean;
  settings: boolean;
  maps: boolean;
  packs: boolean;
}

export interface Plan {
  kv: [string, string][];
  folders: OldFolder[];
  files: number;
  bytes: number;
  summary: MoveSummary;
}

/** What to send, given what the user picked and what the new origin
 * already has (or can't store). */
export function planMove(
  data: OldData,
  sel: Selection,
  welcome: { files: boolean; have: Record<FileRoot, string[]> },
): Plan {
  const kv = [...(sel.drawings ? data.drawings : []), ...(sel.settings ? data.settings : [])];
  const fresh = (list: OldFolder[]) =>
    welcome.files ? list.filter((f) => !welcome.have[f.root].includes(f.folder)) : [];
  const maps = sel.maps ? fresh(data.maps) : [];
  const packs = sel.packs ? fresh(data.packs) : [];
  const folders = [...maps, ...packs];
  const bytes = folders.reduce((n, f) => n + f.bytes, 0);
  return {
    kv,
    folders,
    files: folders.reduce((n, f) => n + f.files.length, 0),
    bytes,
    summary: {
      ...EMPTY_SUMMARY,
      drawings: sel.drawings ? data.drawings.length : 0,
      settings: sel.settings ? data.settings.length : 0,
      maps: maps.length,
      packs: packs.length,
      bytes,
    },
  };
}

// ---------- transfer ----------

export interface Channel {
  request(msg: SenderMsg, transfer?: Transferable[]): Promise<ReceiverMsg>;
}

function expect(reply: ReceiverMsg, t: ReceiverMsg['t']): void {
  if (reply.t === 'error') throw new Error(reply.message);
  if (reply.t !== t) throw new Error(`Unexpected reply: ${reply.t}`);
}

export interface Progress {
  sent: number;
  total: number;
  label: string;
}

/** Sends the plan. Throws on the first refusal or lost connection: the
 * caller offers a retry (the new origin skips folders it finished). */
export async function runMove(
  plan: Plan,
  ch: Channel,
  onProgress: (p: Progress) => void,
  cancelled: () => boolean = () => false,
): Promise<void> {
  const total = plan.bytes;
  let sent = 0;
  expect(await ch.request({ t: 'begin', files: plan.files, bytes: total }), 'ack');
  if (plan.kv.length) expect(await ch.request({ t: 'kv', entries: plan.kv }), 'ack');
  for (const folder of plan.folders) {
    for (const f of folder.files) {
      const path = filePath(folder.root, folder.folder, f.name);
      let offset = 0;
      do {
        if (cancelled()) throw new Error('Cancelled');
        const end = Math.min(f.size, offset + MOVE_CHUNK_BYTES);
        const data = await f.file.slice(offset, end).arrayBuffer();
        const last = end >= f.size;
        expect(
          await ch.request({ t: 'chunk', path, size: f.size, offset, data, last }, [data]),
          'ack',
        );
        sent += end - offset;
        offset = end;
        onProgress({ sent, total, label: folder.label });
      } while (offset < f.size);
    }
  }
  expect(await ch.request({ t: 'end', summary: plan.summary }), 'done');
}

/**
 * postMessage to the window that opened this page, which must be at
 * `origin`: the browser drops a message whose target origin doesn't match,
 * and replies count only from that window at that origin. One request at
 * a time.
 */
export class OpenerChannel implements Channel {
  private waiter: ((m: ReceiverMsg) => void) | null = null;

  constructor(
    private readonly target: Window,
    private readonly origin: string,
  ) {
    window.addEventListener('message', this.onMessage);
  }

  private readonly onMessage = (e: MessageEvent) => {
    if (e.source !== this.target || e.origin !== this.origin) return;
    const msg = readReceiverMsg(e.data);
    if (!msg || !this.waiter) return;
    const w = this.waiter;
    this.waiter = null;
    w(msg);
  };

  send(msg: SenderMsg, transfer: Transferable[] = []): void {
    this.target.postMessage(wrap(msg), this.origin, transfer);
  }

  request(msg: SenderMsg, transfer: Transferable[] = [], timeoutMs = 120_000): Promise<ReceiverMsg> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiter = null;
        reject(new Error('Responder Brief stopped answering'));
      }, timeoutMs);
      this.waiter = (m) => {
        clearTimeout(timer);
        resolve(m);
      };
      try {
        this.send(msg, transfer);
      } catch (err) {
        clearTimeout(timer);
        this.waiter = null;
        reject(err);
      }
    });
  }

  close(): void {
    window.removeEventListener('message', this.onMessage);
  }
}
