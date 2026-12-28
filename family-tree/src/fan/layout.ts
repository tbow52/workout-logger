import { indexOf, parentsOf, type Line } from '../model/kinship';
import type { ID, Tree } from '../model/types';

export type Shape = 'half' | 'wide' | 'full';
export const DEGREES: Record<Shape, number> = { half: 180, wide: 240, full: 360 };
export const MAX_GENERATIONS = 12;

/** One place in the chart. Without an `id` it's a parent nobody has filled in yet. */
export interface Slot {
  g: number;
  i: number;
  id?: ID;
  /** Whose parent sits here. */
  child?: ID;
  as?: 'father' | 'mother';
  unsure?: boolean;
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
        row.set(i, { g, i, child: s.id, as, line, ...(ref && { id: ref.id }), ...(ref?.unsure && { unsure: true }) });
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
  /** Angle where the father's side starts, clockwise from the right. */
  a0: number;
  span: number;
  cx: number;
  cy: number;
}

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

/** The largest fan that fits a box. `auto` picks whichever shape gives the names most room. */
export function fitFan(w: number, h: number, gens: number, shape: Shape | 'auto', pad = 14, pair = false): Geometry & { shape: Shape } {
  const core = pair ? 0 : middle(gens);
  const W = Math.max(w - pad * 2, 60), H = Math.max(h - pad * 2, 60);
  const radius: Record<Shape, number> = {
    half: Math.min(W / 2, H / (1 + core)), wide: Math.min(W / 2, H / 1.5), full: Math.min(W, H) / 2,
  };
  const pick = shape !== 'auto' ? shape
    : (['half', 'wide', 'full'] as const).reduce((a, b) => (DEGREES[b] * radius[b] ** 2 > DEGREES[a] * radius[a] ** 2 * 1.04 ? b : a));
  const R = radius[pick];
  const below = pick === 'half' ? R * core : pick === 'wide' ? R / 2 : R;
  const span = (DEGREES[pick] * Math.PI) / 180;
  return { shape: pick, r: rings(gens, R, pair), a0: -Math.PI / 2 - span / 2, span, cx: w / 2, cy: pad + (H - R - below) / 2 + R };
}

export function anglesOf(geo: Geometry, g: number, i: number): [number, number] {
  const step = geo.span / 2 ** g;
  return [geo.a0 + step * i, geo.a0 + step * (i + 1)];
}

/** Which place is under a point, given relative to the middle of the unzoomed chart. */
export function placeAt(geo: Geometry, x: number, y: number): { g: number; i: number } | undefined {
  const d = Math.hypot(x, y);
  const g = geo.r.findIndex((r) => d <= r);
  if (g < 0) return undefined;
  if (g === 0) return { g: 0, i: 0 };
  let a = Math.atan2(y, x) - geo.a0;
  a -= Math.floor(a / (2 * Math.PI)) * 2 * Math.PI;
  return a > geo.span ? undefined : { g, i: Math.min(2 ** g - 1, Math.floor((a / geo.span) * 2 ** g)) };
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
