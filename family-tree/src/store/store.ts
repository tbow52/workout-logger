import { produce, setAutoFreeze } from 'immer';
import { useSyncExternalStore } from 'react';
import { emptyTree, nowIso, TABLES, type ID, type Table, type Tree } from '../model/types';
import { StoreError, type Backend, type SaveError } from './backend';
import { applyChanges, diffTrees, invert, mergePatch, rebase, same, type Change } from './changes';

// Rows are never changed in place, and freezing a 20,000 person import costs more than it protects.
setAutoFreeze(false);

export type SaveState = 'saved' | 'saving' | 'waiting' | SaveError;

export interface State {
  tree: Tree;
  phase: 'loading' | 'ready' | 'failed';
  /** False while showing a copy from an earlier visit. */
  confirmed: boolean;
  save: SaveState;
  canUndo?: string;
  canRedo?: string;
  /** The step that undo would take back now. */
  step?: number;
}

interface Step {
  id: number;
  label: string;
  changes: Change[];
}

const keyOf = (c: Pick<Change, 'table' | 'id'>) => `${c.table}/${c.id}`;
const sansTime = (row: object | undefined) => {
  if (!row) return row;
  const { at: _, ...rest } = row as { at?: string };
  return rest;
};

export class Store {
  state: State = { tree: emptyTree(), phase: 'loading', confirmed: false, save: 'saved' };
  private listeners = new Set<() => void>();
  private undoStack: Step[] = [];
  private redoStack: Step[] = [];
  private steps = 0;
  /** Edits not stored yet, by row. */
  private pending = new Map<string, Change>();
  private sending = new Map<string, Change>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private flushing: Promise<void> | undefined;
  private stop: () => void;

  constructor(readonly backend: Backend) {
    this.stop = backend.listen({
      tree: (tree, { confirmed }) => {
        const stored = tree as unknown as Record<Table, Record<ID, object>>;
        const onTop = (c: Change) => rebase(c, stored[c.table][c.id]);
        const now = applyChanges(tree, [...this.sending.values()].map(onTop));
        if (!this.sending.size) for (const [k, c] of this.pending) this.pending.set(k, onTop(c));
        this.set({ tree: reuse(this.state.tree, applyChanges(now, [...this.pending.values()])), phase: 'ready', confirmed });
      },
      error: (kind) => {
        if (this.state.phase === 'loading') this.set({ phase: 'failed', save: kind });
        else this.set({ confirmed: false, save: kind });
      },
    });
  }

  dispose() {
    this.stop();
    clearTimeout(this.timer);
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = (): State => this.state;

  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  /** Draws again after something outside the tree changed, such as permission to add files. */
  refresh = (): void => this.set({});

  /** Changes the tree. `label` completes the sentence "Undo …". */
  edit(label: string, recipe: (draft: Tree) => void): void {
    this.commit(label, produce(this.state.tree, (d) => {
      recipe(d);
    }));
  }

  /** A change the app makes by itself, such as finding a place on the map. It isn't a step to undo. */
  tidy(recipe: (draft: Tree) => void): void {
    this.commit(undefined, produce(this.state.tree, (d) => {
      recipe(d);
    }));
  }

  commit(label: string | undefined, next: Tree): void {
    if (!this.backend.canEdit) return;
    const at = nowIso();
    const changes = diffTrees(this.state.tree, next)
      .filter((c) => !(c.before && c.after && same(sansTime(c.before), sansTime(c.after))))
      .map((c) => (c.after && c.table !== 'meta' ? { ...c, after: { ...c.after, at } } : c));
    if (!changes.length) return;
    if (label !== undefined) {
      this.undoStack.push({ id: ++this.steps, label, changes });
      if (this.undoStack.length > 100) this.undoStack.shift();
      this.redoStack = [];
    }
    this.put(changes);
  }

  private put(changes: Change[]) {
    for (const c of changes) {
      const old = this.pending.get(keyOf(c));
      this.pending.set(keyOf(c), old ? { ...c, ...(old.before ? { before: old.before } : {}) } : c);
    }
    this.set({
      tree: applyChanges(this.state.tree, changes), save: 'saving',
      canUndo: this.undoStack.at(-1)?.label, canRedo: this.redoStack.at(-1)?.label, step: this.undoStack.at(-1)?.id,
    });
    this.schedule(300);
  }

  /** Takes back the last step. Rows someone else changed in the meantime are left alone and counted. */
  undo(): { label: string; skipped: number } | undefined {
    return this.travel(this.undoStack, this.redoStack);
  }

  redo(): { label: string; skipped: number } | undefined {
    return this.travel(this.redoStack, this.undoStack);
  }

  private travel(from: Step[], to: Step[]) {
    const step = from.pop();
    if (!step) return undefined;
    const back = invert(step.changes);
    const tree = this.state.tree as unknown as Record<Table, Record<ID, object>>;
    const at = nowIso();
    const stamped: Change[] = [];
    for (const c of back) {
      const now = tree[c.table][c.id];
      if (c.before && c.after && now) {
        // Put back only the fields this step changed, if nobody has changed those same fields since.
        const touched = Object.keys(mergePatch(c.before, c.after as Record<string, unknown>)).filter((k) => k !== 'at');
        const field = (row: object, k: string) => (row as Record<string, unknown>)[k];
        if (!touched.every((k) => same(field(now, k), field(c.before!, k)))) continue;
        const after: Record<string, unknown> = { ...now, ...(c.table !== 'meta' && { at }) };
        for (const k of touched) {
          if (field(c.after, k) === undefined) delete after[k];
          else after[k] = field(c.after, k);
        }
        stamped.push({ ...c, before: now, after });
      } else if (same(sansTime(now), sansTime(c.before))) {
        stamped.push({ ...c, ...(now && { before: now }), ...(c.after && c.table !== 'meta' && { after: { ...c.after, at } }) });
      }
    }
    if (stamped.length) to.push({ id: ++this.steps, label: step.label, changes: stamped });
    this.put(stamped);
    return { label: step.label, skipped: back.length - stamped.length };
  }

  private schedule(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  /** Stores what's pending now. Resolves when it is stored or has failed. */
  flush = (): Promise<void> => {
    clearTimeout(this.timer);
    this.flushing ??= this.send().finally(() => {
      this.flushing = undefined;
      if (this.pending.size && this.state.save === 'saving') this.schedule(50);
    });
    return this.flushing;
  };

  private async send() {
    if (!this.pending.size) {
      if (this.state.save === 'saving') this.set({ save: 'saved' });
      return;
    }
    this.sending = this.pending;
    this.pending = new Map();
    try {
      await this.backend.save([...this.sending.values()]);
      this.sending = new Map();
      this.failures = 0;
      this.set({ save: this.pending.size ? 'saving' : 'saved' });
    } catch (e) {
      // Nothing is lost: the edits go back in line, under any newer edit of the same row.
      for (const [k, c] of this.sending) {
        const newer = this.pending.get(k);
        this.pending.set(k, newer ? { ...newer, ...(c.before && { before: c.before }) } : c);
      }
      this.sending = new Map();
      const kind = e instanceof StoreError ? e.kind : 'offline';
      this.set({ save: kind === 'offline' ? 'waiting' : kind });
      if (kind === 'offline') this.schedule(Math.min(60_000, 4000 * 2 ** this.failures++));
    }
  }

  get unsaved(): number {
    return this.pending.size + this.sending.size;
  }
}

/** Keeps every row and table that didn't really change, so only what changed is drawn again. */
function reuse(old: Tree, next: Tree): Tree {
  const out = {} as Record<Table, object>;
  for (const table of TABLES) {
    const a = old[table] as unknown as Record<ID, object>, b = next[table] as unknown as Record<ID, object>;
    const rows: Record<ID, object> = {};
    let changed = Object.keys(a).length !== Object.keys(b).length;
    for (const id in b) {
      rows[id] = a[id] && same(a[id], b[id]) ? a[id] : b[id];
      if (rows[id] !== a[id]) changed = true;
    }
    out[table] = changed ? rows : a;
  }
  return TABLES.every((t) => out[t] === old[t]) ? old : (out as unknown as Tree);
}

let current: Store | undefined;
const swaps = new Set<() => void>();

/** Makes a store the one on screen. The sample family is shown by swapping stores, never by mixing data. */
export function useStoreInstance(): Store {
  return useSyncExternalStore((fn) => {
    swaps.add(fn);
    return () => swaps.delete(fn);
  }, () => current!);
}
export function showStore(s: Store) {
  current = s;
  swaps.forEach((fn) => fn());
}
export const store = (): Store => current!;

export function useStore(): State {
  const s = useStoreInstance();
  return useSyncExternalStore(s.subscribe, s.getState);
}
export const useTree = (): Tree => useStore().tree;
