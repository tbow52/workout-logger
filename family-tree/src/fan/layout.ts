import { indexOf, parentsOf, type Line } from '../model/kinship';
import type { ID, Tree } from '../model/types';

export const MAX_GENERATIONS = 12;

/** One place in the chart. Without an `id` it's a parent nobody has filled in yet. */
export interface Slot {
  g: number;
  i: number;
  id?: ID;
  /** Whose parent sits here. */
  child?: ID;
  as?: 'father' | 'mother';
  /** Nobody has confirmed that they're the child's parent. */
  unsure?: boolean;
  /** That link, or one between here and the middle, isn't confirmed. */
  doubt?: boolean;
  /** Missing for ancestors outside the tree's four grandparent lines. */
  line?: Line;
}

export interface Fan {
  center: ID;
  /** The parents of `center` share the middle, and `center` isn't drawn. */
  pair: boolean;
  gens: number;
  /** Generation 1's own lines start at full strength when the chart is centred on a parent. */
  firstTint: number;
  rows: Map<number, Slot>[];
}

/**
 * Lays ancestors out by position: in generation g, slot i's father is slot 2i of the next
 * generation and the mother is slot 2i + 1. Each known person also gets a slot for a missing parent.
 */
export function buildFan(tree: Tree, center: ID, gens: number, pair = false): Fan {
  const lineOf = indexOf(tree).lineOf;
  const rows: Map<number, Slot>[] = [new Map([[0, { g: 0, i: 0, id: center, line: lineOf.get(center) }]])];
  for (let g = 1; g <= gens; g++) {
    const row = new Map<number, Slot>();
    for (const s of rows[g - 1].values()) {
      if (!s.id) continue;
      const p = parentsOf(tree, s.id);
      for (const as of ['father', 'mother'] as const) {
        const ref = p[as];
        const i = s.i * 2 + (as === 'mother' ? 1 : 0);
        // An empty place takes the colour it would have once filled.
        const line = ref ? lineOf.get(ref.id) : childLine(s.line, as);
        row.set(i, {
          g, i, child: s.id, as, line, ...(ref && { id: ref.id }), ...(ref?.unsure && { unsure: true }),
          ...(ref && (ref.unsure || s.doubt) && { doubt: true }),
        });
      }
    }
    rows.push(row);
  }
  if (pair) rows[0].clear();
  return { center, pair, gens, rows, firstTint: center === tree.meta.tree.rootId ? 2 : 1 };
}

function childLine(line: Line | undefined, as: 'father' | 'mother'): Line | undefined {
  if (line === 'self') return as === 'father' ? 'f' : 'm';
  if (line === 'f') return as === 'father' ? 0 : 1;
  if (line === 'm') return as === 'father' ? 2 : 3;
  return line;
}

/** How many generations of ancestors are recorded for someone. */
export function knownDepth(tree: Tree, center: ID, limit = 60): number {
  let level = new Set([center]);
  const seen = new Set(level);
  for (let g = 0; g < limit; g++) {
    const next = new Set<ID>();
    for (const x of level) {
      const p = parentsOf(tree, x);
      for (const r of [p.father, p.mother]) if (r && !seen.has(r.id)) next.add(r.id);
    }
    if (!next.size) return g;
    next.forEach((x) => seen.add(x));
    level = next;
  }
  return limit;
}

export interface Geometry {
  /** Outer radius of each generation, starting with the middle circle, which is 0 when a couple fills it. */
  r: number[];
  cx: number;
  cy: number;
}

/**
 * The chart is always a half circle. Anything wider puts ancestors below the middle, where names
 * have to turn over to stay upright and no longer run the same way as their children's.
 */
const START = -Math.PI;
export const SPAN = Math.PI;

const middle = (gens: number) => [0.3, 0.3, 0.24, 0.205, 0.17, 0.145, 0.125, 0.115, 0.108, 0.1, 0.095, 0.09, 0.085][gens];

/**
 * How deep each ring is. With few generations the outer rings get more, since names there run
 * outward. With many, nobody reads the outermost names without zooming in, so the inner ones get more.
 */
const depth = (g: number, gens: number) => (gens <= 6 ? (g <= 4 ? 1 : 1.3) : g <= 6 ? 1.6 : g <= 8 ? 1 : 0.7);

function rings(gens: number, R: number, pair: boolean): number[] {
  // Two names need more room than one.
  const r = [R * middle(gens) * (pair ? 1.5 : 1)];
  let total = 0;
  for (let g = 1; g <= gens; g++) total += depth(g, gens);
  for (let g = 1; g <= gens; g++) r.push(r[g - 1] + ((R - r[0]) * depth(g, gens)) / total);
  if (pair) r[0] = 0;
  return r;
}

/** How far the fan reaches below its flat edge, as a share of its radius. Only one person's circle does. */
const below = (gens: number, pair: boolean) => (pair ? 0 : middle(gens));

/** The height a fan needs to fill a width. */
export const heightFor = (w: number, gens: number, pad: number, pair: boolean): number => (w / 2 - pad) * (1 + below(gens, pair)) + pad * 2;

/** The largest fan that fits a box. */
export function fitFan(w: number, h: number, gens: number, pad = 14, pair = false): Geometry {
  const core = below(gens, pair);
  const W = Math.max(w - pad * 2, 60), H = Math.max(h - pad * 2, 60);
  const R = Math.min(W / 2, H / (1 + core));
  return { r: rings(gens, R, pair), cx: w / 2, cy: pad + (H - R * (1 + core)) / 2 + R };
}

export function anglesOf(g: number, i: number): [number, number] {
  const step = SPAN / 2 ** g;
  return [START + step * i, START + step * (i + 1)];
}

/** Which place is under a point, given relative to the middle of the unzoomed chart. */
export function placeAt(geo: Geometry, x: number, y: number): { g: number; i: number } | undefined {
  const d = Math.hypot(x, y);
  const g = geo.r.findIndex((r) => d <= r);
  if (g < 0) return undefined;
  if (g === 0) return { g: 0, i: 0 };
  if (y > 0) return undefined;
  // Straight left is one end of the half circle, and atan2 may call it either pi or minus pi.
  const a = x < 0 && y === 0 ? 0 : Math.atan2(y, x) - START;
  return { g, i: Math.min(2 ** g - 1, Math.floor((a / SPAN) * 2 ** g)) };
}

/** Box around part of the chart, for zooming to it. */
export function boundsOf(geo: Geometry, r0: number, r1: number, a0: number, a1: number) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let s = 0; s <= 24; s++) {
    const a = a0 + ((a1 - a0) * s) / 24;
    for (const r of [r0, r1]) {
      const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  }
  return { x0: x0 + geo.cx, y0: y0 + geo.cy, x1: x1 + geo.cx, y1: y1 + geo.cy };
}

/** The chain of places from someone in the chart down to the middle. */
export function pathDown(g: number, i: number): { g: number; i: number }[] {
  const out = [{ g, i }];
  while (g > 0) {
    g--;
    i >>= 1;
    out.push({ g, i });
  }
  return out;
}

export function findSlot(fan: Fan, id: ID): Slot | undefined {
  for (const row of fan.rows) for (const s of row.values()) if (s.id === id) return s;
  return undefined;
}
