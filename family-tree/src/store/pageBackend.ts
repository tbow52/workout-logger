import { emptyTree, newId, TABLES, type ID, type Table, type Tree } from '../model/types';
import { StoreError, type Backend, type Listener, type SaveError } from './backend';
import { applyPatch, mergePatch, same, withoutNulls, type Change } from './changes';

/**
 * Keeps the tree in the private page's database.
 *
 * The database takes at most 25,000 documents of 256 KiB each, and a large GEDCOM has more people,
 * places and sources than that. So each document holds many rows: `people/<bucket>` is
 * `{ items: { <person id>: {...} } }`. Edits are merged into a document field by field, which means
 * two people editing different relatives at the same time don't undo each other's work.
 */

interface Snap {
  id: string;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}
interface QuerySnap {
  docs: Snap[];
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}
interface DocRef {
  set(data: object): Promise<void>;
  update(data: object): Promise<void>;
}
export interface PageDb {
  doc(path: string): DocRef;
  collection(path: string): { onSnapshot(next: (s: QuerySnap) => void, error?: (e: { code: string }) => void): () => void };
}
export interface PageAssets {
  upload(blob: Blob, options?: { type?: string }): Promise<{ id: string; url: string }>;
  delete(id: string): Promise<unknown>;
  list(): Promise<{ usage: { bytes: number; maxBytes: number } }>;
}

/** New rows go to a bucket until it reaches this size, well under the 256 KiB limit. */
const ROOMY = 90_000;
/** A row that grows its bucket past this moves to another one. */
const FULL = 220_000;
/** Largest single row. A person with a book-length note could reach this. */
const ROW_LIMIT = 200_000;

type Row = Record<string, unknown> & { at?: string };
interface Bucket {
  /** Rows as stored, nulls removed. Rows deleted earlier are absent. */
  rows: Map<ID, Row>;
  size: number;
  /** The document as last delivered, to skip ones that didn't change. */
  snap?: Snap;
  exists: boolean;
}

const REQUIRED: Record<Table, string[]> = {
  meta: ['title'], people: ['id', 'names', 'events'], families: ['id', 'partners', 'children', 'events'], places: ['id', 'name'],
  docs: ['id', 'title', 'files', 'people'], texts: ['id', 'docId', 'original'], stories: ['id', 'text', 'people'],
  questions: ['id', 'text', 'people'], narratives: ['id', 'text'], sagas: ['id', 'title', 'parts'],
};

const encoder = new TextEncoder();
const sizeOf = (x: unknown): number => encoder.encode(JSON.stringify(x)).length;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class PageBackend implements Backend {
  readonly kind = 'page' as const;
  private buckets = new Map<Table, Map<string, Bucket>>(TABLES.map((t) => [t, new Map()]));
  /** Which bucket holds each row. */
  private home = new Map<Table, Map<ID, string>>(TABLES.map((t) => [t, new Map()]));
  private ready = new Set<Table>();
  private confirmed = new Set<Table>();
  asking = false;

  /** File storage and edit rights arrive after the tree does, so both can change once. */
  constructor(private db: PageDb, public assets: PageAssets | null, public owner: boolean) {}

  private locked = false;
  get canEdit(): boolean {
    return this.owner && !this.locked;
  }

  get canUpload(): boolean {
    return this.canEdit && !!this.assets;
  }

  listen(listener: Listener): () => void {
    const stops = TABLES.map((table) => this.db.collection(table).onSnapshot(
      (snap) => {
        this.absorb(table, snap.docs);
        this.ready.add(table);
        if (snap.metadata.fromCache) this.confirmed.delete(table);
        else this.confirmed.add(table);
        if (this.ready.size === TABLES.length) listener.tree(this.assemble(), { confirmed: this.confirmed.size === TABLES.length });
      },
      (e) => listener.error(kindOf(e.code)),
    ));
    return () => stops.forEach((stop) => stop());
  }

  private absorb(table: Table, docs: Snap[]) {
    const buckets = this.buckets.get(table)!;
    const present = new Set(docs.map((d) => d.id));
    for (const id of buckets.keys()) if (!present.has(id) && buckets.get(id)!.snap) buckets.delete(id);
    for (const snap of docs) {
      const old = buckets.get(snap.id);
      if (old?.snap === snap) continue;
      const items = (snap.data()?.items ?? {}) as Record<ID, Row | null>;
      const rows = new Map<ID, Row>();
      for (const id in items) {
        if (!items[id]) continue;
        const row = withoutNulls(items[id]);
        // An edit that crossed with a delete leaves a fragment behind. The delete wins.
        if (!REQUIRED[table].every((k) => k in row)) continue;
        // Keep the object we already have when nothing changed, so the screen doesn't redraw for it.
        const before = old?.rows.get(id);
        rows.set(id, before && same(before, row) ? before : row);
      }
      buckets.set(snap.id, { rows, size: sizeOf(items), snap, exists: true });
    }
  }

  private assemble(): Tree {
    const tree = emptyTree() as unknown as Record<Table, Record<ID, Row>>;
    for (const table of TABLES) {
      const home = new Map<ID, string>();
      const out = tree[table];
      for (const [bucket, { rows }] of this.buckets.get(table)!) {
        for (const [id, row] of rows) {
          // A row caught mid-move can sit in two buckets. The newer copy wins, on every device alike.
          const rival = out[id];
          const other = home.get(id);
          if (other !== undefined && rival && ((rival.at ?? '') > (row.at ?? '') || ((rival.at ?? '') === (row.at ?? '') && other > bucket))) continue;
          out[id] = row;
          home.set(id, bucket);
        }
      }
      this.home.set(table, home);
    }
    this.locked = !!(tree as unknown as Tree).meta.tree.locked;
    return tree as unknown as Tree;
  }

  async save(changes: Change[]): Promise<void> {
    const plans = new Map<string, { table: Table; bucket: string; items: Record<ID, unknown> }>();
    const plan = (table: Table, bucket: string) => {
      const key = `${table}/${bucket}`;
      return (plans.get(key) ?? plans.set(key, { table, bucket, items: {} }).get(key)!).items;
    };
    const leaving: { table: Table; bucket: string; id: ID }[] = [];

    for (const { table, id, before, after } of changes) {
      const buckets = this.buckets.get(table)!;
      const home = this.home.get(table)!;
      const at = home.get(id);
      const stored = at !== undefined ? buckets.get(at)?.rows.get(id) : undefined;
      if (!after) {
        if (at !== undefined) plan(table, at)[id] = null;
        continue;
      }
      const row = after as Row;
      const size = sizeOf(row);
      if (size > ROW_LIMIT) throw new StoreError('too-big', 'This entry is too long to save. Split it into two.');
      const bucket = at !== undefined ? buckets.get(at) : undefined;
      if (at !== undefined && bucket && stored) {
        const growth = size - sizeOf(stored);
        if (bucket.size + growth <= FULL) {
          // Only the fields this edit touched, so a change made elsewhere to another field survives.
          plan(table, at)[id] = mergePatch(before ?? stored, row);
          bucket.size += growth;
          continue;
        }
        leaving.push({ table, bucket: at, id });
      }
      const target = this.roomFor(table, size);
      plan(table, target)[id] = row;
      buckets.get(target)!.size += size;
      home.set(id, target);
    }

    // Rows are written to their new bucket before they leave the old one, so none can be lost between.
    await this.write([...plans.values()]);
    if (leaving.length) {
      const removals = new Map<string, { table: Table; bucket: string; items: Record<ID, unknown> }>();
      for (const { table, bucket, id } of leaving) {
        const key = `${table}/${bucket}`;
        (removals.get(key) ?? removals.set(key, { table, bucket, items: {} }).get(key)!).items[id] = null;
      }
      await this.write([...removals.values()]);
    }
  }

  private roomFor(table: Table, size: number): string {
    const buckets = this.buckets.get(table)!;
    // The tree's own settings live at a fixed address.
    const fixed = table === 'meta' ? 'tree' : undefined;
    if (!fixed) for (const [id, b] of buckets) if (b.size + size < ROOMY) return id;
    const id = fixed ?? newId('b');
    if (!buckets.has(id)) buckets.set(id, { rows: new Map(), size: 20, exists: false });
    return id;
  }

  private async write(plans: { table: Table; bucket: string; items: Record<ID, unknown> }[]) {
    // A few at a time: quick for a large import, gentle on the rate limit.
    const queue = [...plans];
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) await this.writeBucket(job);
    };
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  }

  private async writeBucket({ table, bucket, items }: { table: Table; bucket: string; items: Record<ID, unknown> }) {
    const ref = this.db.doc(`${table}/${bucket}`);
    const known = this.buckets.get(table)!.get(bucket)!;
    for (let attempt = 0; ; attempt++) {
      try {
        if (known.exists) await ref.update({ items });
        else await ref.set({ items });
        break;
      } catch (e) {
        const code = (e as { code?: string }).code ?? 'unavailable';
        const again = code === 'resource_exhausted' || code === 'unavailable';
        if (!again || attempt >= 4) throw new StoreError(kindOf(code), code);
        await pause((code === 'resource_exhausted' ? 1500 : 500) * 2 ** attempt * (0.7 + Math.random() * 0.6));
      }
    }
    // Remember what is stored now, so the next edit is compared with it even before the echo arrives.
    // The echo may already have replaced this bucket with a fresh one, so update whichever is current.
    for (const b of new Set([known, this.buckets.get(table)!.get(bucket) ?? known])) {
      b.exists = true;
      for (const [id, value] of Object.entries(items)) {
        if (value === null) b.rows.delete(id);
        else b.rows.set(id, withoutNulls(applyPatch(b.rows.get(id), value as Row)) as Row);
      }
    }
  }

  async putFile(blob: Blob): Promise<string> {
    if (!this.assets) throw new StoreError('readonly', "You can't add files to this tree.");
    try {
      return (await this.assets.upload(blob, { type: blob.type })).id;
    } catch (e) {
      const { code, message } = e as { code: string; message: string };
      if (code === 'store_unavailable') {
        await pause(1200);
        return (await this.assets.upload(blob, { type: blob.type })).id;
      }
      if (code === 'too_large') throw new StoreError('too-big', 'This file is over 32 MB. Save a smaller copy and add that.');
      if (code === 'quota_or_state') throw new StoreError('full', 'There is no room left for more files.');
      throw new StoreError('offline', message || 'The file could not be saved.');
    }
  }

  fileUrl = async (key: string): Promise<string> => `/_blob/${key}`;

  async readFile(key: string): Promise<Blob> {
    const res = await fetch(`/_blob/${key}`);
    if (!res.ok) throw new StoreError('lost', 'This file is no longer stored.');
    return res.blob();
  }

  async deleteFile(key: string): Promise<void> {
    await this.assets?.delete(key).catch(() => undefined);
  }

  async usage() {
    const u = await this.assets?.list().then((r) => r.usage).catch(() => undefined);
    return u && { bytes: u.bytes, max: u.maxBytes };
  }
}

function kindOf(code: string): SaveError {
  if (code === 'quota_exceeded') return 'full';
  if (code === 'invalid_argument') return 'readonly';
  if (code === 'unavailable' || code === 'resource_exhausted') return 'offline';
  return 'lost';
}
