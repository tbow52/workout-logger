import { ancestorDepths, indexOf, isDoubtful, type Line } from '../model/kinship';
import { displayName } from '../model/names';
import type { ID, Tree } from '../model/types';
import { useTree } from '../store/store';
import { STRONG } from '../theme';

/** Which part of the family to show: everyone, direct ancestors, or one of the four lines. */
export type Who = 'all' | 'direct' | '0' | '1' | '2' | '3';

export function chooser(tree: Tree, who: Who): (id: ID) => boolean {
  if (who === 'all') return () => true;
  if (who === 'direct') {
    const depth = ancestorDepths(tree, tree.meta.tree.rootId!);
    return (id) => depth.has(id);
  }
  const { lineOf } = indexOf(tree);
  const wanted: (Line | undefined)[] = [Number(who) as Line, who < '2' ? 'f' : 'm', 'self'];
  return (id) => wanted.includes(lineOf.get(id));
}

/** The grandparent each line runs through, or their place in the family when the name isn't known. */
export function lineNames(tree: Tree, markDoubt = false): string[] {
  const { lineOf } = indexOf(tree);
  const root = tree.meta.tree.rootId!;
  const names = ["Father's father", "Father's mother", "Mother's father", "Mother's mother"];
  for (const [id, d] of ancestorDepths(tree, root)) {
    const l = lineOf.get(id);
    if (d === 2 && typeof l === 'number') names[l] = displayName(tree.people[id]) + (markDoubt && isDoubtful(tree, root, id) ? '?' : '');
  }
  return names;
}

export function WhoPick({ id, value, onChange, quiet }: { id: string; value: Who; onChange: (who: Who) => void; quiet: string }) {
  const names = lineNames(useTree());
  return (
    <label className="pick"><span className={quiet}>People</span>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as Who)}>
        <option value="all">Everyone</option>
        <option value="direct">Direct ancestors</option>
        {names.map((n, i) => <option key={i} value={i}>{n}'s line</option>)}
      </select>
    </label>
  );
}

/** What the four colors stand for. */
export function LineKey() {
  const names = lineNames(useTree(), true);
  return <ul className="line-key" aria-label="Family lines">{names.map((n, i) => <li key={i}><i className="dot" style={{ background: STRONG[i] }} />{n}</li>)}</ul>;
}
