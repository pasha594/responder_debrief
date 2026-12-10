/**
 * In-memory stand-ins for localStorage and OPFS (the browser's private file
 * storage), for the data mover's tests. They follow the browser behaviour
 * the mover relies on:
 *  - getFileHandle({ create: true }) creates an empty file at once;
 *  - a writable's data appears only on close(); abort() discards it.
 */

export class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  key(i: number): string | null {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, String(v));
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
  clear(): void {
    this.map.clear();
  }
  [name: string]: unknown;
}

const notFound = () => Object.assign(new Error('not found'), { name: 'NotFoundError' });

class FakeWritable {
  private parts: Uint8Array[] = [];
  private done = false;
  constructor(
    private readonly file: FakeFileHandle,
    private readonly failWith?: () => Error | null,
  ) {}
  async write(data: ArrayBuffer | Blob | string): Promise<void> {
    if (this.done) throw new Error('closed');
    const err = this.failWith?.();
    if (err) throw err;
    if (typeof data === 'string') this.parts.push(new TextEncoder().encode(data));
    else if (data instanceof Blob) this.parts.push(new Uint8Array(await data.arrayBuffer()));
    else this.parts.push(new Uint8Array(data.slice(0)));
  }
  async close(): Promise<void> {
    if (this.done) throw new Error('closed');
    this.done = true;
    const len = this.parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.length;
    }
    this.file.data = out;
  }
  async abort(): Promise<void> {
    this.done = true;
    this.parts = [];
  }
}

export class FakeFileHandle {
  readonly kind = 'file' as const;
  data = new Uint8Array(0);
  /** Makes the next writes throw (e.g. a QuotaExceededError). */
  failWith?: () => Error | null;
  constructor(readonly name: string) {}
  async createWritable(): Promise<FakeWritable> {
    return new FakeWritable(this, this.failWith);
  }
  async getFile(): Promise<File> {
    return new File([this.data.slice()], this.name);
  }
}

export class FakeDir {
  readonly kind = 'directory' as const;
  readonly children = new Map<string, FakeDir | FakeFileHandle>();
  constructor(readonly name = '') {}

  async getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<FakeDir> {
    let c = this.children.get(name);
    if (!c) {
      if (!opts?.create) throw notFound();
      c = new FakeDir(name);
      this.children.set(name, c);
    }
    if (c.kind !== 'directory') throw Object.assign(new Error('type'), { name: 'TypeMismatchError' });
    return c;
  }

  async getFileHandle(name: string, opts?: { create?: boolean }): Promise<FakeFileHandle> {
    let c = this.children.get(name);
    if (!c) {
      if (!opts?.create) throw notFound();
      c = new FakeFileHandle(name);
      this.children.set(name, c);
    }
    if (c.kind !== 'file') throw Object.assign(new Error('type'), { name: 'TypeMismatchError' });
    return c;
  }

  async *entries(): AsyncIterable<[string, FakeDir | FakeFileHandle]> {
    for (const e of [...this.children.entries()]) yield e;
  }

  // ---- test helpers ----

  /** Writes `root/folder/name` at once. */
  put(path: string, data: Uint8Array | string): void {
    const parts = path.split('/');
    let dir: FakeDir = this;
    for (const p of parts.slice(0, -1)) {
      let c = dir.children.get(p);
      if (!c) {
        c = new FakeDir(p);
        dir.children.set(p, c);
      }
      dir = c as FakeDir;
    }
    const f = new FakeFileHandle(parts[parts.length - 1]);
    f.data = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
    dir.children.set(f.name, f);
  }

  /** The file at `path`, or undefined. */
  get(path: string): FakeFileHandle | undefined {
    let node: FakeDir | FakeFileHandle | undefined = this;
    for (const p of path.split('/')) {
      if (!node || node.kind !== 'directory') return undefined;
      node = node.children.get(p);
    }
    return node?.kind === 'file' ? node : undefined;
  }

  text(path: string): string | undefined {
    const f = this.get(path);
    return f ? new TextDecoder().decode(f.data) : undefined;
  }

  asHandle(): FileSystemDirectoryHandle {
    return this as unknown as FileSystemDirectoryHandle;
  }
}
