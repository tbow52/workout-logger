import { ancestorDepths, birthLike, deathLike, eventsOf, indexOf } from './kinship';
import { eventLabel } from './events';
import { displayName, firstName } from './names';
import type { DateValue, ID, Tree } from './types';

/** Something on a profile that can't be right, or almost never is. */
export interface Issue {
  key: string;
  people: ID[];
  text: string;
}

/** The earliest and latest year a date can mean. "About" gives it five years either way. */
function years(d: DateValue | undefined): [number, number] | undefined {
  if (!d?.a) return undefined;
  const y = d.a.bce ? -d.a.y : d.a.y;
  const end = d.b ? (d.b.bce ? -d.b.y : d.b.y) : y;
  switch (d.q) {
    case 'about': case 'calculated': case 'estimated': return [y - 5, y + 5];
    case 'before': case 'to': return [-Infinity, y];
    case 'after': case 'from': return [y, Infinity];
    case 'between': case 'span': return [y, end];
    default: return [y, y];
  }
}

const AFTER_DEATH = new Set(['burial', 'cremation', 'probate', 'other', 'will']);

/**
 * Looks for dates and links that contradict each other. Reports only what stays impossible after
 * allowing for vague dates, so a list of these is worth reading.
 */
export function findIssues(tree: Tree): Issue[] {
  const out: Issue[] = [];
  const name = (id: ID) => displayName(tree.people[id]);
  const say = (key: string, people: ID[], text: string) => void out.push({ key: `${key}${people.join('')}`, people, text });
  for (const p of Object.values(tree.people)) {
    const born = years(birthLike(p)?.date), died = years(deathLike(p)?.date);
    if (born && died) {
      if (died[1] < born[0]) {
        say('order', [p.id], `${name(p.id)} died before being born.`);
        continue;
      }
      if (died[0] - born[1] > 112) say('old', [p.id], `${name(p.id)} would have lived to ${died[0] - born[1]}.`);
    }
    for (const { event: e } of eventsOf(tree, p.id)) {
      const at = years(e.date);
      if (!at || e.type === 'birth' || e.type === 'death') continue;
      const what = eventLabel(e).toLowerCase();
      if (born && at[1] < born[0]) say(`${e.id}early`, [p.id], `${name(p.id)}'s ${what} is dated before their birth.`);
      else if (died && at[0] > died[1] + 1 && !AFTER_DEATH.has(e.type)) say(`${e.id}late`, [p.id], `${name(p.id)}'s ${what} is dated after their death.`);
      else if (born && e.type === 'marriage' && at[1] - born[0] < 13) say(`${e.id}young`, [p.id], `${name(p.id)} would have married at ${Math.max(0, at[1] - born[0])}.`);
    }
  }
  for (const f of Object.values(tree.families)) {
    for (const c of f.children) {
      const child = tree.people[c.id];
      const born = years(birthLike(child)?.date);
      for (const id of f.partners) {
        const parent = tree.people[id];
        if (!child || !parent || !born || (c.kinds?.[id] ?? 'birth') !== 'birth') continue;
        const theirs = years(birthLike(parent)?.date), died = years(deathLike(parent)?.date);
        const woman = parent.sex === 'F';
        const kid = firstName(child);
        if (theirs) {
          const [least, most] = [born[0] - theirs[1], born[1] - theirs[0]];
          if (most < 0) say('unborn', [id, c.id], `${name(id)} was born after their child ${kid}.`);
          else if (most < 13) say('young', [id, c.id], `${name(id)} would have been ${most} when ${kid} was born.`);
          else if (least > (woman ? 54 : 80)) say('late', [id, c.id], `${name(id)} would have been ${least} when ${kid} was born.`);
        }
        if (died && born[0] > died[1] + (woman ? 0 : 1)) say('gone', [id, c.id], `${kid} was born after ${name(id)} died.`);
      }
    }
  }
  // Someone listed among their own ancestors, usually from a bad merge.
  const up = indexOf(tree).parentFamilies;
  const seen = new Set<ID>();
  for (const id of up.keys()) {
    if (seen.has(id) || !inLoop(tree, id)) continue;
    ancestorDepths(tree, id).forEach((_, x) => seen.add(x));
    say('loop', [id], `${name(id)} is listed as their own ancestor.`);
  }
  return out;
}

function inLoop(tree: Tree, id: ID): boolean {
  const up = indexOf(tree).parentFamilies;
  const seen = new Set<ID>();
  const queue = [id];
  while (queue.length) {
    for (const fid of up.get(queue.pop()!) ?? []) for (const p of tree.families[fid].partners) {
      if (p === id) return true;
      if (!seen.has(p) && seen.add(p)) queue.push(p);
    }
  }
  return false;
}

let cached: { tree: Tree; list: Issue[] } | undefined;
export function issuesOf(tree: Tree): Issue[] {
  if (cached?.tree !== tree) cached = { tree, list: findIssues(tree) };
  return cached.list;
}
