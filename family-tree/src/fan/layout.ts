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
  /** Set, in place of `id`, where people already on the chart come up again. */
  again?: Again;
}

/** A block standing in for people who are on the chart already, because two relatives married. */
export interface Again {
  /** Who would be here, in order, each in a place of their own from `i` on. */
  ids: ID[];
  /** The last generation the block covers, which is as far as anything is known. */
  to: number;
  /** Where the first of them is drawn. The rest follow in the same order. */
  at: { g: number; i: number };
  /** The nearest person on the chart whose ancestors they all are. */
  side: ID;
}

export interface Fan {
  center: ID;
  /** The parents of `center` share the middle, and `center` isn't drawn. */
  pair: boolean;
  gens: number;
  /** Generation 1's own lines start at full strength when the chart is centred on a parent. */
  firstTint: number;
  rows: Map<number, Slot>[];
  /** Places in each generation that someone known fills, counting people once for every place. */
  filled: number[];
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
  const filled = rows.map((row) => [...row.values()].filter((s) => s.id).length);
  drawOnce(rows);
  if (pair) rows[0].clear();
  return { center, pair, gens, rows, filled, firstTint: center === tree.meta.tree.rootId ? 2 : 1 };
}

/**
 * When relatives marry, their shared ancestors come up once for each of them. The chart shows such a
 * family the first time only, and puts one block where it would be again.
 */
function drawOnce(rows: Map<number, Slot>[]): void {
  const first = new Map<ID, Slot>();
  for (const row of rows) {
    const repeats: Slot[] = [];
    // Of two places in one generation, the one that rests on no doubtful link is the one to keep.
    for (const s of [...row.values()].sort((a, b) => Number(!!a.doubt) - Number(!!b.doubt) || a.i - b.i)) {
      if (!s.id) continue;
      if (first.has(s.id)) repeats.push(s);
      else first.set(s.id, s);
    }
    let block: Slot & { again: Again } | undefined;
    for (const s of repeats.sort((a, b) => a.i - b.i)) {
      const at = first.get(s.id!)!;
      const to = clearBeyond(rows, s);
      const n = block?.again.ids.length ?? 0;
      row.delete(s.i);
      if (block && s.i === block.i + n && at.g === block.again.at.g && at.i === block.again.at.i + n) {
        block.again.ids.push(s.id!);
        block.again.to = Math.max(block.again.to, to);
        if (s.unsure) block.unsure = true;
      } else {
        const { id, ...place } = s;
        block = { ...place, again: { ids: [id!], to, at: { g: at.g, i: at.i }, side: at.child ?? id! } };
        row.set(s.i, block);
      }
      const { again } = block;
      let [up, a, b] = [again.at.g, again.at.i, again.at.i + again.ids.length - 1];
      while (a !== b) [up, a, b] = [up - 1, a >> 1, b >> 1];
      again.side = (again.ids.length > 1 && rows[up].get(a)?.id) || at.child || s.id!;
    }
  }
}

/** Empties every place beyond one, and says how far out someone known was. */
function clearBeyond(rows: Map<number, Slot>[], { g, i }: Slot): number {
  let to = g;
  for (let o = g + 1; o < rows.length; o++) {
    for (const s of [...rows[o].values()]) {
      if (s.i >> (o - g) !== i) continue;
      if (s.id) to = o;
      rows[o].delete(s.i);
    }
  }
  return to;
}

/** What is drawn at a place: the slot itself, or the block that covers it. */
export function slotAt(fan: Fan, { g, i }: { g: number; i: number }): Slot | undefined {
  const here = fan.rows[g]?.get(i);
  if (here) return here;
  for (let o = g; o > 0; o--) {
    for (const s of fan.rows[o].values()) {
      const n = (i >> (g - o)) - s.i;
      if (s.again && g <= s.again.to && n >= 0 && n < s.again.ids.length) return s;
    }
  }
  return undefined;
}

/** The two sides of whatever fills a slot. */
export const sidesOf = (s: Slot): [number, number] => [anglesOf(s.g, s.i)[0], anglesOf(s.g, s.i + (s.again?.ids.length ?? 1) - 1)[1]];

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
