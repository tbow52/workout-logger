import { dateKey, yearLabel, yearOf } from './dates';
import { EVENTS } from './events';
import { birthName, firstName } from './names';
import type { ChildKind, DateValue, Doc, Family, ID, LifeEvent, Person, Story, Tree } from './types';

export interface ParentRef {
  id: ID;
  familyId: ID;
  kind: ChildKind;
  unsure: boolean;
}

export interface Parents {
  father?: ParentRef;
  mother?: ParentRef;
  familyId?: ID;
}

/** An event together with whose it is, so a marriage shows on both partners' lines. */
export interface PlacedEvent {
  event: LifeEvent;
  people: ID[];
  familyId?: ID;
}

/** Lookups worked out once per version of the tree. */
export interface Index {
  parentFamilies: Map<ID, ID[]>;
  partnerFamilies: Map<ID, ID[]>;
  docsOf: Map<ID, Doc[]>;
  storiesOf: Map<ID, Story[]>;
  /** The grandparent line (0 to 3) each relative belongs to, seen from the root. */
  lineOf: Map<ID, Line>;
  /** Relations to the root, kept once worked out. */
  relations: Map<ID, string>;
  /** The tree without its unsure parent links. Null when it has none. */
  firm?: Tree | null;
}

/**
 * Colours follow the four grandparents: 0 father's father, 1 father's mother, 2 mother's father,
 * 3 mother's mother. 'f' and 'm' are each parent with their brothers and sisters, where two lines
 * meet. 'self' is the starting person and everyone else who descends from both parents.
 */
export type Line = 0 | 1 | 2 | 3 | 'f' | 'm' | 'self';

const push = <V>(map: Map<ID, V[]>, key: ID, value: V) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

const indexes = new WeakMap<Tree, Index>();
let last: { tree: Tree; index: Index } | undefined;

export function indexOf(tree: Tree): Index {
  if (last?.tree === tree) return last.index;
  const have = indexes.get(tree);
  if (have) {
    last = { tree, index: have };
    return have;
  }
  const parentFamilies = new Map<ID, ID[]>();
  const partnerFamilies = new Map<ID, ID[]>();
  for (const f of Object.values(tree.families)) {
    for (const p of f.partners) if (tree.people[p]) push(partnerFamilies, p, f.id);
    for (const c of f.children) if (tree.people[c.id]) push(parentFamilies, c.id, f.id);
  }
  // Documents that name someone, and documents that back up something about them.
  const named = new Map<ID, Set<ID>>();
  const name = (p: ID, docId: ID) => void (named.get(p) ?? named.set(p, new Set()).get(p)!).add(docId);
  for (const d of Object.values(tree.docs)) for (const p of d.people) name(p, d.id);
  for (const p of Object.values(tree.people)) {
    for (const x of [p, ...p.names, ...p.events]) for (const c of x.cites ?? []) name(p.id, c.docId);
  }
  for (const f of Object.values(tree.families)) {
    for (const x of [f, ...f.events]) for (const c of x.cites ?? []) for (const p of f.partners) name(p, c.docId);
  }
  const docsOf = new Map<ID, Doc[]>();
  for (const [p, ids] of named) {
    const docs = [...ids].map((id) => tree.docs[id]).filter(Boolean);
    if (docs.length && tree.people[p]) docsOf.set(p, docs);
  }
  const storiesOf = new Map<ID, Story[]>();
  for (const s of Object.values(tree.stories)) for (const p of new Set(s.people)) push(storiesOf, p, s);
  const index: Index = { parentFamilies, partnerFamilies, docsOf, storiesOf, lineOf: new Map(), relations: new Map() };
  last = { tree, index };
  indexes.set(tree, index);
  index.lineOf = findLines(tree, index);
  return index;
}

const linkTo = (f: Family, childId: ID) => f.children.find((c) => c.id === childId);

export function parentRefs(tree: Tree, id: ID): ParentRef[] {
  const out: ParentRef[] = [];
  for (const fid of indexOf(tree).parentFamilies.get(id) ?? []) {
    const f = tree.families[fid];
    const link = linkTo(f, id);
    for (const p of f.partners) {
      if (tree.people[p]) {
        out.push({ id: p, familyId: fid, kind: link?.kinds?.[p] ?? 'birth', unsure: !!link?.unsure?.includes(p) });
      }
    }
  }
  return out;
}

const KIND_ORDER: ChildKind[] = ['birth', 'adopted', 'foster', 'step'];

/**
 * The two parents the chart follows. Birth parents come before adoptive ones. When sexes aren't
 * recorded, the first partner takes the father's place in the drawing, which says nothing about them.
 */
export function parentsOf(tree: Tree, id: ID): Parents {
  const refs = parentRefs(tree, id);
  if (!refs.length) {
    const familyId = indexOf(tree).parentFamilies.get(id)?.[0];
    return familyId ? { familyId } : {};
  }
  const best = KIND_ORDER.find((k) => refs.some((r) => r.kind === k))!;
  const familyId = refs.find((r) => r.kind === best)!.familyId;
  const pair = refs.filter((r) => r.familyId === familyId);
  const out: Parents = { familyId };
  const rest: ParentRef[] = [];
  for (const r of pair) {
    const sex = tree.people[r.id].sex;
    if (sex === 'M' && !out.father) out.father = r;
    else if (sex === 'F' && !out.mother) out.mother = r;
    else rest.push(r);
  }
  for (const r of rest) {
    if (!out.father) out.father = r;
    else if (!out.mother) out.mother = r;
  }
  return out;
}

export function childrenOf(tree: Tree, id: ID): ID[] {
  const out = new Set<ID>();
  for (const fid of indexOf(tree).partnerFamilies.get(id) ?? []) {
    for (const c of tree.families[fid].children) if (tree.people[c.id]) out.add(c.id);
  }
  return byBirth(tree, [...out]);
}

export function partnersOf(tree: Tree, id: ID): { id: ID; familyId: ID }[] {
  const out: { id: ID; familyId: ID }[] = [];
  for (const fid of indexOf(tree).partnerFamilies.get(id) ?? []) {
    for (const p of tree.families[fid].partners) if (p !== id && tree.people[p]) out.push({ id: p, familyId: fid });
  }
  return out;
}

export function siblingsOf(tree: Tree, id: ID): { id: ID; half: boolean }[] {
  const mine = new Set(parentRefs(tree, id).map((r) => r.id));
  const seen = new Map<ID, boolean>();
  for (const fid of indexOf(tree).parentFamilies.get(id) ?? []) {
    for (const c of tree.families[fid].children) if (c.id !== id && tree.people[c.id]) seen.set(c.id, false);
  }
  for (const p of mine) {
    for (const c of childrenOf(tree, p)) {
      if (c === id || seen.has(c)) continue;
      const shared = parentRefs(tree, c).filter((r) => mine.has(r.id)).length;
      seen.set(c, shared < 2);
    }
  }
  return byBirth(tree, [...seen.keys()]).map((s) => ({ id: s, half: seen.get(s)! }));
}

export function byBirth(tree: Tree, ids: ID[]): ID[] {
  const key = new Map(ids.map((id) => [id, dateKey(birthOf(tree.people[id])?.date) ?? Infinity]));
  return ids.map((id, i) => ({ id, i })).sort((a, b) => {
    const d = key.get(a.id)! - key.get(b.id)!;
    return Number.isNaN(d) || d === 0 ? a.i - b.i : d;
  }).map((x) => x.id);
}

const first = (p: Person | undefined, ...types: LifeEvent['type'][]): LifeEvent | undefined => {
  for (const t of types) {
    const found = p?.events.filter((e) => e.type === t);
    if (found?.length) return found.find((e) => e.date) ?? found[0];
  }
  return undefined;
};

export const birthOf = (p: Person | undefined) => first(p, 'birth');
export const deathOf = (p: Person | undefined) => first(p, 'death');
/** Birth, or a baptism soon after it when no birth is recorded. */
export const birthLike = (p: Person | undefined) => {
  const birth = birthOf(p);
  return birth?.date ? birth : first(p, 'baptism', 'christening') ?? birth;
};
export const deathLike = (p: Person | undefined) => {
  const death = deathOf(p);
  return death?.date ? death : first(p, 'burial', 'cremation') ?? death;
};

const OLDEST = 110;

/** 'yes', 'no', or 'unknown'. Nobody is assumed dead unless a record or simple arithmetic says so. */
export function livingState(p: Person): 'yes' | 'no' | 'unknown' {
  if (p.events.some((e) => e.type === 'death' || e.type === 'burial' || e.type === 'cremation' || e.type === 'probate')) return 'no';
  if (p.living) return p.living;
  const born = yearOf(birthLike(p)?.date);
  return born !== undefined && new Date().getFullYear() - born > OLDEST ? 'no' : 'unknown';
}

export function lifespan(p: Person): string {
  const b = yearLabel(birthLike(p)?.date);
  const d = yearLabel(deathLike(p)?.date);
  if (b && d) return `${b}–${d}`;
  if (b) return livingState(p) === 'no' ? `${b}–?` : `born ${b}`;
  if (d) return `died ${d}`;
  return '';
}

/** Every event in someone's life, their own and their marriages, in order. */
export function eventsOf(tree: Tree, id: ID): PlacedEvent[] {
  const p = tree.people[id];
  if (!p) return [];
  const out: PlacedEvent[] = p.events.map((event) => ({ event, people: [id] }));
  for (const fid of indexOf(tree).partnerFamilies.get(id) ?? []) {
    const f = tree.families[fid];
    for (const event of f.events) out.push({ event, people: f.partners.filter((x) => tree.people[x]), familyId: fid });
  }
  return out.sort(compareEvents);
}

export function compareEvents(a: PlacedEvent, b: PlacedEvent): number {
  const ka = dateKey(a.event.date), kb = dateKey(b.event.date);
  const ra = EVENTS[a.event.type].rank, rb = EVENTS[b.event.type].rank;
  if (ka === undefined && kb === undefined) return ra - rb;
  // Undated births still belong first and undated deaths last.
  if (ka === undefined) return ra <= 1 ? -1 : 1;
  if (kb === undefined) return rb <= 1 ? 1 : -1;
  // Same year but different precision: trust the order things happen in a life.
  const sameYear = yearOf(a.event.date) === yearOf(b.event.date);
  const vague = !a.event.date?.a?.m || !b.event.date?.a?.m;
  if (sameYear && vague) return ra - rb || ka - kb;
  return ka - kb || ra - rb;
}

export function allEvents(tree: Tree): PlacedEvent[] {
  const out: PlacedEvent[] = [];
  for (const p of Object.values(tree.people)) for (const event of p.events) out.push({ event, people: [p.id] });
  for (const f of Object.values(tree.families)) {
    for (const event of f.events) out.push({ event, people: f.partners.filter((x) => tree.people[x]), familyId: f.id });
  }
  return out.sort(compareEvents);
}

/** Steps up from someone to each ancestor. Safe on trees where someone is their own ancestor by mistake. */
export function ancestorDepths(tree: Tree, id: ID): Map<ID, number> {
  const depth = new Map<ID, number>([[id, 0]]);
  let level = [id];
  while (level.length) {
    const next: ID[] = [];
    for (const x of level) {
      for (const r of parentRefs(tree, x)) {
        if (depth.has(r.id)) continue;
        depth.set(r.id, depth.get(x)! + 1);
        next.push(r.id);
      }
    }
    level = next;
  }
  return depth;
}

function findLines(tree: Tree, index: Index): Map<ID, Line> {
  const line = new Map<ID, Line>();
  const root = tree.meta.tree.rootId;
  if (!root || !tree.people[root]) return line;
  line.set(root, 'self');
  const { father, mother } = parentsOf(tree, root);
  const climb = (start: ID | undefined, value: Line) => {
    const queue = start ? [start] : [];
    while (queue.length) {
      const x = queue.pop()!;
      if (line.has(x)) continue;
      line.set(x, value);
      for (const r of parentRefs(tree, x)) queue.push(r.id);
    }
  };
  for (const [parent, side, base] of [[father, 'f', 0], [mother, 'm', 2]] as const) {
    if (!parent) continue;
    if (!line.has(parent.id)) line.set(parent.id, side);
    const up = parentsOf(tree, parent.id);
    climb(up.father?.id, base as Line);
    climb(up.mother?.id, (base + 1) as Line);
  }
  // Aunts, uncles and cousins take the line they descend from, partners the line they married into.
  const queue = [...line.keys()];
  for (let i = 0; i < queue.length; i++) {
    for (const fid of index.partnerFamilies.get(queue[i]) ?? []) {
      const f = tree.families[fid];
      const lines = new Set(f.partners.map((p) => line.get(p)).filter((l) => l !== undefined));
      const merged = lines.size > 1 ? joinLines(lines) : line.get(queue[i])!;
      for (const c of f.children) {
        if (!line.has(c.id) && tree.people[c.id]) {
          line.set(c.id, merged);
          queue.push(c.id);
        }
      }
    }
  }
  for (const [x, l] of [...line]) {
    if (l === 'self') continue;
    for (const p of partnersOf(tree, x)) if (!line.has(p.id)) line.set(p.id, l);
  }
  return line;
}

function joinLines(lines: Set<Line>): Line {
  const father = lines.has(0) || lines.has(1) || lines.has('f');
  const mother = lines.has(2) || lines.has(3) || lines.has('m');
  return lines.has('self') || (father && mother) ? 'self' : father ? 'f' : 'm';
}

const ordinal = (n: number): string => {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
};

const bySex = (p: Person | undefined, m: string, f: string, u: string): string =>
  p?.sex === 'M' ? m : p?.sex === 'F' ? f : u;

const greats = (n: number, word: string): string =>
  n <= 0 ? word : n === 1 ? `great-${word}` : `${ordinal(n)} great-${word}`;

/** "grandfather", "2nd cousin once removed", "wife of your uncle". Undefined when no link is known. */
export function relationship(tree: Tree, fromId: ID, toId: ID): string | undefined {
  const to = tree.people[toId];
  if (!to || !tree.people[fromId]) return undefined;
  const direct = bloodRelation(tree, fromId, toId);
  if (direct) return direct;
  if (partnersOf(tree, fromId).some((p) => p.id === toId)) return bySex(to, 'husband', 'wife', 'partner');
  for (const p of partnersOf(tree, toId)) {
    const link = bloodRelation(tree, fromId, p.id);
    if (link) return `${bySex(to, 'husband', 'wife', 'partner')} of your ${link}`;
  }
  for (const p of partnersOf(tree, fromId)) {
    const link = bloodRelation(tree, p.id, toId);
    if (link) {
      const mine = bySex(tree.people[p.id], 'husband', 'wife', 'partner');
      return `your ${mine}'s ${link}`;
    }
  }
  return undefined;
}

function bloodRelation(tree: Tree, fromId: ID, toId: ID): string | undefined {
  const to = tree.people[toId];
  if (fromId === toId) return 'you';
  const mine = ancestorDepths(tree, fromId);
  const theirs = ancestorDepths(tree, toId);
  let best: { up: number; down: number } | undefined;
  for (const [x, up] of mine) {
    const down = theirs.get(x);
    if (down !== undefined && (!best || up + down < best.up + best.down)) best = { up, down };
  }
  if (!best) return undefined;
  const { up, down } = best;
  if (down === 0) {
    const kind = up === 1 ? parentRefs(tree, fromId).find((r) => r.id === toId)?.kind : undefined;
    const prefix = kind === 'adopted' ? 'adoptive ' : kind === 'foster' ? 'foster ' : kind === 'step' ? 'step' : '';
    if (up === 1) return prefix + bySex(to, 'father', 'mother', 'parent');
    return greats(up - 2, bySex(to, 'grandfather', 'grandmother', 'grandparent'));
  }
  if (up === 0) {
    if (down === 1) {
      const kind = parentRefs(tree, toId).find((r) => r.id === fromId)?.kind;
      const prefix = kind === 'adopted' ? 'adopted ' : kind === 'foster' ? 'foster ' : kind === 'step' ? 'step' : '';
      return prefix + bySex(to, 'son', 'daughter', 'child');
    }
    return greats(down - 2, bySex(to, 'grandson', 'granddaughter', 'grandchild'));
  }
  if (up === 1 && down === 1) {
    const half = siblingsOf(tree, fromId).find((s) => s.id === toId)?.half;
    return (half ? 'half-' : '') + bySex(to, 'brother', 'sister', 'sibling');
  }
  if (down === 1) return greats(up - 2, bySex(to, 'uncle', 'aunt', "parent's sibling"));
  if (up === 1) return greats(down - 2, bySex(to, 'nephew', 'niece', "sibling's child"));
  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  const times = removed === 0 ? '' : removed === 1 ? ' once removed' : removed === 2 ? ' twice removed' : ` ${removed} times removed`;
  return `${ordinal(degree)} cousin${times}`;
}

/** The tree with only the parent links people are sure of, or null when no link is in doubt. */
export function firmTree(tree: Tree): Tree | null {
  const index = indexOf(tree);
  return (index.firm ??= withoutDoubts(tree));
}

function withoutDoubts(tree: Tree): Tree | null {
  const families: Record<ID, Family> = {};
  let any = false;
  for (const f of Object.values(tree.families)) {
    const doubted = f.children.filter((c) => c.unsure?.length);
    families[f.id] = doubted.length ? { ...f, children: f.children.filter((c) => !c.unsure?.length) } : f;
    for (const { unsure, ...c } of doubted) {
      any = true;
      const id = `${f.id} ${c.id}`;
      families[id] = { ...f, id, partners: f.partners.filter((p) => !unsure!.includes(p)), children: [c], events: [] };
    }
  }
  return any ? { ...tree, families } : null;
}

/** Whether how two people are related rests on a parent link nobody has confirmed. */
export function isDoubtful(tree: Tree, fromId: ID, toId: ID): boolean {
  const firm = firmTree(tree);
  if (!firm) return false;
  // With one parent in doubt, a brother or sister still shares the other one.
  const plain = (from: Tree) => relationship(from, fromId, toId)?.replace('half-', '');
  return plain(firm) !== plain(tree);
}

/** The father and mother the tree starts from, when it starts from a couple and both are known. */
export function startPair(tree: Tree): [ID, ID] | undefined {
  const { rootId, start } = tree.meta.tree;
  if (start !== 'parents' || !rootId || !tree.people[rootId]) return undefined;
  const { father, mother } = parentsOf(tree, rootId);
  return father && mother && [father.id, mother.id];
}

/** The one person in the middle of the tree. Undefined when it starts from a couple. */
export const startPerson = (tree: Tree): ID | undefined => (startPair(tree) ? undefined : tree.meta.tree.rootId);

/** "Anna", or "Anna and Erik" when the tree starts from a couple. */
export const startName = (tree: Tree): string =>
  (startPair(tree) ?? [tree.meta.tree.rootId!]).map((id) => firstName(tree.people[id])).join(' and ');

/** Generations above the start, for direct ancestors. Whoever the tree starts from is 0. */
export function startDepths(tree: Tree): Map<ID, number> {
  const root = tree.meta.tree.rootId;
  if (!root) return new Map();
  const depth = ancestorDepths(tree, root);
  if (!startPair(tree)) return depth;
  return new Map([...depth].filter(([, d]) => d > 0).map(([id, d]) => [id, d - 1]));
}

/** Where each of the four lines begins, for when the grandparent's name isn't known. */
export function sideNames(tree: Tree): string[] {
  const [father, mother] = startPair(tree)?.map((id) => firstName(tree.people[id])) ?? ['Father', 'Mother'];
  return [`${father}'s father`, `${father}'s mother`, `${mother}'s father`, `${mother}'s mother`];
}

/** "Erik's grandfather", or "Erik and Anna's daughter" for someone who descends from both. */
function relationToPair(tree: Tree, pair: [ID, ID], toId: ID): string {
  const names = pair.map((id) => firstName(tree.people[id]));
  if (pair.includes(toId)) {
    const n = pair[0] === toId ? 1 : 0;
    return `${names[n]}'s ${relationship(tree, pair[n], toId) ?? 'partner'}`;
  }
  // A link that only runs through the other one of the couple is better told from that one.
  const links = pair.map((id) => {
    const r = relationship(tree, id, toId);
    return r?.startsWith('your ') ? undefined : r;
  });
  if (!links[0] && !links[1]) {
    const by = pair.findIndex((id) => relationship(tree, id, toId));
    return by < 0 ? 'not linked to them yet' : relationship(tree, pair[by], toId)!.replace('your ', `${names[by]}'s `);
  }
  const both = links[0] !== undefined && links[0] === links[1];
  const n = links[0] !== undefined ? 0 : 1;
  const link = links[n]!;
  const whose = `${both ? names.join(' and ') : names[n]}'s`;
  const doubt = isDoubtful(tree, pair[n], toId) ? 'maybe ' : '';
  return doubt + (link.includes(' of your ') ? link.replace(' of your ', ` of ${whose} `) : `${whose} ${link}`);
}

/**
 * "your grandfather", "maybe your grandfather", "you", or an honest "not linked to you yet".
 * Told from the couple by name when the tree starts from one.
 */
export function relationLabel(tree: Tree, toId: ID): string {
  const root = tree.meta.tree.rootId;
  if (!root) return '';
  const { relations } = indexOf(tree);
  let label = relations.get(toId);
  const pair = startPair(tree);
  if (label === undefined && pair) relations.set(toId, (label = relationToPair(tree, pair, toId)));
  if (label === undefined) {
    const r = relationship(tree, root, toId);
    label = !r ? 'not linked to you yet' : r === 'you' ? r : `${isDoubtful(tree, root, toId) ? 'maybe ' : ''}${r.startsWith('your ') ? '' : 'your '}${r}`;
    relations.set(toId, label);
  }
  return label;
}

export type Proof = 'sourced' | 'unsure' | 'none';

/** How well something is supported. Doubt wins over sources until someone clears it. */
export function proofOf(x: { unsure?: boolean; cites?: { docId: ID }[] } | undefined): Proof {
  if (!x) return 'none';
  if (x.unsure) return 'unsure';
  return x.cites?.length ? 'sourced' : 'none';
}

export const PROOF_LABEL: Record<Proof, string> = {
  sourced: 'Backed by a document',
  unsure: 'Not sure yet',
  none: 'No document yet',
};

export const isUnsureLink = (tree: Tree, childId: ID, parentId: ID): boolean =>
  parentRefs(tree, childId).some((r) => r.id === parentId && r.unsure);

/** "born Lind", or "maybe born Lind", for someone the family knows by another surname. */
export function bornAs(p: Person): string {
  const b = birthName(p);
  return b ? `${b.unsure ? 'maybe ' : ''}born ${b.surname}` : '';
}

export function placeName(tree: Tree, id: ID | undefined): string {
  return (id && tree.places[id]?.name) || '';
}

/** First part of a place, for tight spaces. */
export const shortPlace = (name: string): string => name.split(',')[0].trim();
/** The town with its state or country, for tight spots: "Omaha, Nebraska" from "Omaha, Douglas, Nebraska, USA". */
export function briefPlace(name: string): string {
  const parts = name.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length > 2 && /^(usa|u\.s\.a?\.?|united states( of america)?)$/i.test(parts.at(-1)!)) parts.pop();
  return parts.length > 2 ? `${parts[0]}, ${parts.at(-1)}` : parts.join(', ');
}

export function datedRange(events: { date?: DateValue }[]): [number, number] | undefined {
  const years = events.map((e) => yearOf(e.date)).filter((y): y is number => y !== undefined);
  return years.length ? [Math.min(...years), Math.max(...years)] : undefined;
}
