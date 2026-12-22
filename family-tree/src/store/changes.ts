import { TABLES, type ID, type Table, type Tree } from '../model/types';

/** One row before and after an edit. A missing side means the row was added or removed. */
export interface Change {
  table: Table;
  id: ID;
  before?: object;
  after?: object;
}

type Rows = Record<ID, object>;
const rows = (tree: Tree, table: Table) => tree[table] as unknown as Rows;

/** Rows that differ between two versions. Unchanged rows are shared, so this is a pointer comparison. */
export function diffTrees(a: Tree, b: Tree): Change[] {
  const out: Change[] = [];
  for (const table of TABLES) {
    if (a[table] === b[table]) continue;
    const x = rows(a, table), y = rows(b, table);
    for (const id in y) if (x[id] !== y[id]) out.push({ table, id, ...(x[id] && { before: x[id] }), after: y[id] });
    for (const id in x) if (!(id in y)) out.push({ table, id, before: x[id] });
  }
  return out;
}

/** Returns a tree with the changes put in place, sharing every table that isn't touched. */
export function applyChanges(tree: Tree, changes: Change[]): Tree {
  if (!changes.length) return tree;
  const next = { ...tree } as Record<Table, Rows>;
  const copied = new Set<Table>();
  for (const { table, id, after } of changes) {
    if (!copied.has(table)) {
      next[table] = { ...next[table] };
      copied.add(table);
    }
    if (after) next[table][id] = after;
    else delete next[table][id];
  }
  return next as unknown as Tree;
}

export const invert = (changes: Change[]): Change[] =>
  changes.map(({ table, id, before, after }) => ({ table, id, ...(after && { before: after }), ...(before && { after: before }) }));

export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => k in b && same((a as Rows)[k], (b as Rows)[k]));
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * The smallest merge that turns `before` into `after`. Fields that went away become null, because
 * the page database merges nested objects and would otherwise keep their old value.
 */
export function mergePatch(before: unknown, after: Record<string, unknown>): Record<string, unknown> {
  if (!isObject(before)) return after;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(after)) {
    if (same(before[k], after[k])) continue;
    out[k] = isObject(after[k]) && isObject(before[k]) ? mergePatch(before[k], after[k]) : after[k];
  }
  for (const k of Object.keys(before)) if (!(k in after)) out[k] = null;
  return out;
}

/** What the database does with a merge: nested objects are joined, anything else is replaced. */
export function applyPatch(old: unknown, patch: Record<string, unknown>): Record<string, unknown> {
  if (!isObject(old)) return patch;
  const out: Record<string, unknown> = { ...old };
  for (const k of Object.keys(patch)) out[k] = isObject(patch[k]) && isObject(old[k]) ? applyPatch(old[k], patch[k]) : patch[k];
  return out;
}

/** The same edit, made on top of a row that has changed elsewhere in the meantime. */
export function rebase(c: Change, stored: object | undefined): Change {
  if (!c.before || !c.after || !stored || same(c.before, stored)) return c;
  const after = withoutNulls(applyPatch(stored, mergePatch(c.before, c.after as Record<string, unknown>)));
  return { ...c, before: stored, after };
}

/** Removes the nulls that stand for "no longer there". Shares nothing with frozen input. */
export function withoutNulls<T>(x: T): T {
  if (Array.isArray(x)) return x.map(withoutNulls) as T;
  if (!isObject(x)) return x;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(x)) if (x[k] !== null && x[k] !== undefined) out[k] = withoutNulls(x[k]);
  return out as T;
}
