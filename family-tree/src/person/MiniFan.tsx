import { useMemo } from 'react';
import { showInChart } from '../fan/FanView';
import { parentsOf, startPair } from '../model/kinship';
import { displayName } from '../model/names';
import type { ID, Tree } from '../model/types';
import { useTree } from '../store/store';
import { STRONG, TINTS, useDark } from '../theme';

/** Where an ancestor sits, counted outward from the tree's starting person. */
export function positionOf(tree: Tree, id: ID, limit = 16): { g: number; i: number } | undefined {
  const root = tree.meta.tree.rootId;
  if (!root || !tree.people[root]) return undefined;
  if (root === id) return { g: 0, i: 0 };
  let level: { id: ID; i: number }[] = [{ id: root, i: 0 }];
  const seen = new Set([root]);
  for (let g = 1; g <= limit && level.length; g++) {
    const next: typeof level = [];
    for (const x of level) {
      const p = parentsOf(tree, x.id);
      for (const [ref, bit] of [[p.father, 0], [p.mother, 1]] as const) {
        if (!ref) continue;
        const i = x.i * 2 + bit;
        if (ref.id === id) return { g, i };
        if (!seen.has(ref.id)) {
          seen.add(ref.id);
          next.push({ id: ref.id, i });
        }
      }
    }
    level = next;
  }
  return undefined;
}

/** A thumbnail of the chart with one person's place, and the way back to the start, filled in. */
export function MiniFan({ id }: { id: ID }) {
  const tree = useTree();
  const tint = TINTS[useDark() ? 'dark' : 'light'];
  const at = useMemo(() => positionOf(tree, id), [tree, id]);
  const pair = !!startPair(tree);
  if (!at || (pair && !at.g)) return null;
  const rings = Math.max(3, at.g);
  const R = 44, r0 = pair ? 0 : 9, step = (R - r0) / rings;
  const arc = (g: number, i: number, n: number) => {
    const [a, b] = [Math.PI + (Math.PI * i) / n, Math.PI + (Math.PI * (i + 1)) / n];
    const [p, q] = [r0 + step * (g - 1) + 0.6, r0 + step * g - 0.6];
    const at2 = (r: number, t: number) => `${(46 + r * Math.cos(t)).toFixed(2)} ${(46 + r * Math.sin(t)).toFixed(2)}`;
    return `M${at2(p, a)}A${p} ${p} 0 0 1 ${at2(p, b)}L${at2(q, b)}A${q} ${q} 0 0 0 ${at2(q, a)}Z`;
  };
  const path = [];
  for (let g = at.g, i = at.i; g > 0; g--, i >>= 1) {
    const quarter = g > 1 ? i >> (g - 2) : i * 2;
    path.push(<path key={g} d={arc(g, i, 2 ** g)} fill={g === at.g ? STRONG[quarter] : tint[quarter][1]} />);
  }
  return (
    <button type="button" className="mini-fan" onClick={() => showInChart(id)} title="Show in the chart" aria-label={`Show ${displayName(tree.people[id])} in the chart`}>
      <svg viewBox="0 0 92 56" width="92" height="56" aria-hidden>
        {Array.from({ length: rings }, (_, n) => <path key={`r${n}`} d={arc(n + 1, 0, 1)} className="ring" />)}
        {path}
        {!pair && <circle cx="46" cy="46" r="7.5" className="mid" />}
      </svg>
    </button>
  );
}
