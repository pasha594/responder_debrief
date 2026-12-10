/**
 * The app's half of the data mover (see protocol.ts), on the new origin:
 * it opens the move page on the old origin, then checks and saves what
 * that page sends. Only messages from that popup window, at the old
 * origin, are read; only known keys and file paths are written.
 */
import { opfsSupported } from '../offline/opfs';
import {
  COMMIT_FILE,
  DRAW_PREFIX,
  FILE_ROOTS,
  LEGACY_ORIGIN,
  MOVE_DISMISSED_KEY,
  MOVE_DONE_KEY,
  MOVE_PATH,
  MOVE_RECEIVERS,
  isMovableKey,
  isValidValue,
  mergeDrawings,
  parseFilePath,
  readSenderMsg,
  wrap,
  type FileRoot,
  type MoveSummary,
  type ReceiverMsg,
  type SenderMsg,
} from './protocol';

/** This page is one the move page will hand data to. */
export function isMoveReceiver(origin: string = location.origin): boolean {
  return origin !== LEGACY_ORIGIN && MOVE_RECEIVERS.includes(origin);
}

function getItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The banner was answered: a move finished here, or the user closed it. */
export function moveSettled(): boolean {
  return getItem(MOVE_DONE_KEY) !== null || getItem(MOVE_DISMISSED_KEY) !== null;
}

export function dismissMove(): void {
  try {
    localStorage.setItem(MOVE_DISMISSED_KEY, new Date().toISOString());
  } catch {
    /* blocked storage: the banner comes back next visit */
  }
}

type DirEntries = AsyncIterable<[string, FileSystemHandle]>;
const entriesOf = (dir: FileSystemDirectoryHandle) =>
  (dir as unknown as { entries(): DirEntries }).entries();

/** Anything saved on this origin already: drawings, offline fires or maps. */
export async function hasLocalData(): Promise<boolean> {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith(DRAW_PREFIX)) return true;
    }
  } catch {
    /* blocked */
  }
  try {
    const top = await navigator.storage.getDirectory();
    for (const root of FILE_ROOTS) {
      try {
        const dir = await top.getDirectoryHandle(root);
        for await (const _ of entriesOf(dir)) return true;
      } catch {
        /* no such folder */
      }
    }
  } catch {
    /* no OPFS */
  }
  return false;
}

// ---------- saving what arrives ----------

export interface ReceiverIO {
  storage: Storage;
  /** OPFS root, or null when files can't be saved here. */
  root(): Promise<FileSystemDirectoryHandle | null>;
  freeBytes(): Promise<number | null>;
}

function isQuotaError(err: unknown): boolean {
  const name = (err as { name?: unknown } | null)?.name;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

export class MoveRefused extends Error {}

/**
 * Turns the move page's messages into saved data. One file is open at a
 * time; each closes (and so appears) only when its last chunk is written,
 * and a cut-short file is discarded (createWritable keeps a swap file until
 * close).
 */
export class MoveReceiver {
  private have: Record<FileRoot, Set<string>> = { packs: new Set(), 'user-maps': new Set() };
  private open: { path: string; size: number; next: number; w: FileSystemWritableFileStream } | null =
    null;
  private applied = { drawings: 0, settings: 0 };

  constructor(private readonly io: ReceiverIO) {}

  /** The reply to send back, or null for none. */
  async handle(msg: SenderMsg): Promise<ReceiverMsg | null> {
    try {
      switch (msg.t) {
        case 'hello':
          return await this.welcome();
        case 'begin':
          return { t: 'ack' };
        case 'kv':
          this.saveEntries(msg.entries);
          return { t: 'ack' };
        case 'chunk':
          await this.saveChunk(msg);
          return { t: 'ack' };
        case 'end':
          await this.abort(); // a well-behaved sender left nothing open
          this.io.storage.setItem(MOVE_DONE_KEY, new Date().toISOString());
          return { t: 'done' };
        case 'cancel':
          await this.abort();
          return null;
      }
    } catch (err) {
      await this.abort();
      const message =
        err instanceof MoveRefused
          ? err.message
          : isQuotaError(err)
            ? 'Not enough storage space on this device'
            : `Couldn't save the data (${(err as Error)?.name || 'error'})`;
      return { t: 'error', message };
    }
  }

  /** Drawings and settings applied so far. */
  get counts(): { drawings: number; settings: number } {
    return { ...this.applied };
  }

  async abort(): Promise<void> {
    const open = this.open;
    this.open = null;
    await open?.w.abort().catch(() => undefined);
  }

  private async welcome(): Promise<ReceiverMsg> {
    const root = await this.io.root();
    for (const r of FILE_ROOTS) {
      this.have[r] = new Set(root ? await committedFolders(root, r) : []);
    }
    return {
      t: 'welcome',
      files: !!root,
      have: { packs: [...this.have.packs], 'user-maps': [...this.have['user-maps']] },
      freeBytes: await this.io.freeBytes().catch(() => null),
    };
  }

  private saveEntries(entries: [string, string][]): void {
    const { storage } = this.io;
    for (const [key, value] of entries) {
      if (!isMovableKey(key) || !isValidValue(key, value)) continue; // not ours to write
      if (key.startsWith(DRAW_PREFIX)) {
        const merged = mergeDrawings(storage.getItem(key), value);
        if (merged === null) continue;
        storage.setItem(key, merged);
        this.applied.drawings += 1;
      } else {
        storage.setItem(key, value);
        this.applied.settings += 1;
      }
    }
  }

  private async saveChunk(msg: Extract<SenderMsg, { t: 'chunk' }>): Promise<void> {
    const p = parseFilePath(msg.path);
    if (!p) throw new MoveRefused('Unexpected file name');
    if (this.have[p.root].has(p.folder)) throw new MoveRefused('Already saved here');
    if (msg.offset === 0) {
      await this.abort();
      const root = await this.io.root();
      if (!root) throw new MoveRefused("This browser can't save files here");
      const top = await root.getDirectoryHandle(p.root, { create: true });
      const dir = await top.getDirectoryHandle(p.folder, { create: true });
      const handle = await dir.getFileHandle(p.name, { create: true });
      const w = await handle.createWritable({ keepExistingData: false });
      this.open = { path: msg.path, size: msg.size, next: 0, w };
    }
    const open = this.open;
    if (!open || open.path !== msg.path || open.next !== msg.offset || open.size !== msg.size) {
      throw new MoveRefused('Data arrived out of order');
    }
    await open.w.write(msg.data);
    open.next += msg.data.byteLength;
    if (msg.last) {
      if (open.next !== open.size) throw new MoveRefused('A file arrived incomplete');
      this.open = null;
      await open.w.close();
      // A folder whose commit marker landed is complete: never rewrite it.
      if (p.name === COMMIT_FILE[p.root]) this.have[p.root].add(p.folder);
    }
  }
}

async function committedFolders(top: FileSystemDirectoryHandle, root: FileRoot): Promise<string[]> {
  let dir: FileSystemDirectoryHandle;
  try {
    dir = await top.getDirectoryHandle(root);
  } catch {
    return [];
  }
  const out: string[] = [];
  for await (const [name, handle] of entriesOf(dir)) {
    if (handle.kind !== 'directory') continue;
    try {
      const fh = await (handle as FileSystemDirectoryHandle).getFileHandle(COMMIT_FILE[root]);
      if ((await fh.getFile()).size > 0) out.push(name);
    } catch {
      /* unfinished: may be written over */
    }
  }
  return out;
}

function browserIO(): ReceiverIO {
  return {
    storage: localStorage,
    root: async () => {
      if (!opfsSupported()) return null;
      try {
        return await navigator.storage.getDirectory();
      } catch {
        return null;
      }
    },
    freeBytes: async () => {
      const est = await navigator.storage?.estimate?.();
      return est?.quota != null && est.usage != null ? Math.max(0, est.quota - est.usage) : null;
    },
  };
}

// ---------- the popup ----------

export type MovePhase = 'idle' | 'waiting' | 'copying' | 'done' | 'error';

export interface MoveState {
  phase: MovePhase;
  sent: number;
  total: number;
  /** For people, when phase is 'error'. */
  error?: string;
  /** What arrived, when phase is 'done'. */
  summary?: MoveSummary;
}

export function moveUrl(to: string = location.origin): string {
  const url = new URL(MOVE_PATH, LEGACY_ORIGIN);
  url.searchParams.set('to', to);
  return url.href;
}

/**
 * Opens the move page and saves what it sends. Call from a click, or the
 * browser blocks the window. Returns a function that stops the move.
 */
export function startMove(onState: (s: MoveState) => void): () => void {
  let state: MoveState = { phase: 'waiting', sent: 0, total: 0 };
  const set = (patch: Partial<MoveState>) => {
    state = { ...state, ...patch };
    onState(state);
  };

  const win = window.open(moveUrl(), 'rd-move', 'popup,width=520,height=720');
  if (!win) {
    set({ phase: 'error', error: 'Your browser blocked the window. Allow pop-ups for this site and try again.' });
    return () => undefined;
  }
  set({});

  const rx = new MoveReceiver(browserIO());
  let queue: Promise<void> = Promise.resolve();
  let finished = false;

  const finish = () => {
    finished = true;
    clearInterval(poll);
    window.removeEventListener('message', onMessage);
  };

  const step = async (msg: SenderMsg) => {
    if (finished) return;
    const reply = await rx.handle(msg);
    if (reply && !win.closed) win.postMessage(wrap(reply), LEGACY_ORIGIN);
    if (reply?.t === 'error') {
      set({ phase: 'error', error: reply.message });
      return;
    }
    switch (msg.t) {
      case 'begin':
        set({ phase: 'copying', sent: 0, total: msg.bytes, error: undefined });
        break;
      case 'chunk':
        set({ sent: state.sent + msg.data.byteLength });
        break;
      case 'end':
        finish();
        set({ phase: 'done', summary: msg.summary });
        void navigator.storage?.persist?.().catch(() => false);
        break;
      case 'cancel':
        finish();
        set({ phase: 'idle' });
        break;
    }
  };

  // Messages are handled strictly in order: a chunk is written only after
  // the one before it.
  const onMessage = (e: MessageEvent) => {
    if (e.source !== win || e.origin !== LEGACY_ORIGIN) return;
    const msg = readSenderMsg(e.data);
    if (msg) queue = queue.then(() => step(msg));
  };
  window.addEventListener('message', onMessage);

  const poll = setInterval(() => {
    if (!win.closed || finished) return;
    finish();
    void rx.abort();
    // Closed before Copy: nothing happened. Closed mid-copy: say so.
    if (state.phase === 'copying') {
      set({ phase: 'error', error: 'The move window closed before it finished.' });
    } else if (state.phase !== 'error') {
      set({ phase: 'idle' });
    }
  }, 500);

  return () => {
    finish();
    void rx.abort();
    try {
      win.close();
    } catch {
      /* already gone */
    }
  };
}
