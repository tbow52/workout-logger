import { emptyTree, newId, TABLES, type Tree } from '../model/types';
import { StoreError, type Backend, type Listener } from './backend';
import type { Change } from './changes';

/** Keeps everything in this browser, for running the app on your own computer or server. */
export class BrowserBackend implements Backend {
  readonly kind = 'browser' as const;
  readonly canEdit = true;
  readonly canUpload = true;
  private urls = new Map<string, Promise<string>>();
  private channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('family-tree');

  private constructor(private db: IDBDatabase) {}

  static open(name = 'family-tree'): Promise<BrowserBackend> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('rows');
        req.result.createObjectStore('files');
      };
      req.onsuccess = () => resolve(new BrowserBackend(req.result));
      req.onerror = () => reject(new StoreError('lost', 'This browser blocks storage for this page.'));
    });
  }

  private async load(): Promise<Tree> {
    const store = this.db.transaction('rows').objectStore('rows');
    const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
    const tree = emptyTree() as unknown as Record<string, Record<string, unknown>>;
    keys.forEach((k, i) => {
      const [table, id] = String(k).split('/');
      if ((TABLES as string[]).includes(table)) tree[table][id] = values[i];
    });
    return tree as unknown as Tree;
  }

  listen(listener: Listener): () => void {
    const send = () => this.load().then((t) => listener.tree(t, { confirmed: true }), () => listener.error('lost'));
    void send();
    // Another tab saved something.
    const hear = () => void send();
    this.channel?.addEventListener('message', hear);
    return () => this.channel?.removeEventListener('message', hear);
  }

  async save(changes: Change[]): Promise<void> {
    const tx = this.db.transaction('rows', 'readwrite');
    const store = tx.objectStore('rows');
    for (const { table, id, after } of changes) {
      if (after) store.put(after, `${table}/${id}`);
      else store.delete(`${table}/${id}`);
    }
    await finished(tx);
    this.channel?.postMessage('saved');
  }

  async putFile(blob: Blob): Promise<string> {
    const key = newId('b');
    // Stored as bytes, because Safari has lost Blobs kept in IndexedDB. They're read before the
    // transaction opens, since browsers close one that has to wait for anything else.
    const bytes = await blob.arrayBuffer();
    const tx = this.db.transaction('files', 'readwrite');
    tx.objectStore('files').put({ type: blob.type, bytes }, key);
    await finished(tx);
    return key;
  }

  async readFile(key: string): Promise<Blob> {
    const f = await done(this.db.transaction('files').objectStore('files').get(key)) as { type: string; bytes: ArrayBuffer } | undefined;
    if (!f) throw new StoreError('lost', 'This file is no longer stored.');
    return new Blob([f.bytes], { type: f.type });
  }

  fileUrl(key: string): Promise<string> {
    let url = this.urls.get(key);
    if (!url) {
      url = this.readFile(key).then((b) => URL.createObjectURL(b));
      url.catch(() => this.urls.delete(key));
      this.urls.set(key, url);
    }
    return url;
  }

  async deleteFile(key: string): Promise<void> {
    const tx = this.db.transaction('files', 'readwrite');
    tx.objectStore('files').delete(key);
    await finished(tx);
    void this.urls.get(key)?.then((u) => URL.revokeObjectURL(u));
    this.urls.delete(key);
  }

  async usage() {
    const e = await navigator.storage?.estimate?.();
    return e?.usage === undefined ? undefined : { bytes: e.usage, ...(e.quota && { max: e.quota }) };
  }
}

const done = <T>(req: IDBRequest<T>): Promise<T> => new Promise((ok, bad) => {
  req.onsuccess = () => ok(req.result);
  req.onerror = () => bad(req.error);
});

const finished = (tx: IDBTransaction): Promise<void> => new Promise((ok, bad) => {
  tx.oncomplete = () => ok();
  tx.onabort = tx.onerror = () => bad(tx.error?.name === 'QuotaExceededError'
    ? new StoreError('full', 'This browser has no room left for more.')
    : new StoreError('offline', 'Your browser could not save that.'));
});

/** Holds the sample family. Nothing in it is saved anywhere. */
export class MemoryBackend implements Backend {
  readonly kind = 'memory' as const;
  readonly canEdit = true;
  readonly canUpload = true;
  private files = new Map<string, Blob>();
  private urls = new Map<string, string>();

  constructor(private tree: Tree, files: Record<string, Blob> = {}) {
    for (const [k, b] of Object.entries(files)) this.files.set(k, b);
  }

  listen(listener: Listener): () => void {
    listener.tree(this.tree, { confirmed: true });
    return () => undefined;
  }

  save = async (): Promise<void> => undefined;

  async putFile(blob: Blob): Promise<string> {
    const key = newId('b');
    this.files.set(key, blob);
    return key;
  }

  async readFile(key: string): Promise<Blob> {
    const b = this.files.get(key);
    if (!b) throw new StoreError('lost', 'This file is no longer stored.');
    return b;
  }

  async fileUrl(key: string): Promise<string> {
    let u = this.urls.get(key);
    if (!u) this.urls.set(key, (u = URL.createObjectURL(await this.readFile(key))));
    return u;
  }

  async deleteFile(key: string): Promise<void> {
    this.files.delete(key);
  }

  usage = async () => undefined;
}
