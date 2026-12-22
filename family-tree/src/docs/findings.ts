import { formatDate, parseDate } from '../model/dates';
import { EVENTS } from '../model/events';
import { addEvent, joinEvent } from '../model/facts';
import { ancestorDepths, childrenOf, isUnsureLink, parentsOf, partnersOf, placeName } from '../model/kinship';
import { birthName, fold, fullName, givenNamesMatch, parseName, words } from '../model/names';
import { newId, nowIso, type Doc, type Finding, type ID, type LifeEvent, type Person, type PersonName, type Tree } from '../model/types';
import { addPerson, placeFor } from '../store/actions';

/** True when a record's name is only given names, as a child is usually entered: "Nora Jean". */
const onlyGiven = (p: Person, said: string): boolean => {
  const all = words(said);
  return p.names.some((x) => {
    const theirs = words(x.given ?? '');
    return all.length > 0 && all.every((w, i) => (i ? theirs.some((h) => givenNamesMatch(h, w)) : !!theirs[0] && givenNamesMatch(theirs[0], w)));
  });
};

/**
 * Who a name in a record probably is, best first. Spelling drifts between records, so the given name may
 * match as a known variant and the surname may differ slightly.
 */
export function likelyPeople(tree: Tree, name: string, about: ID[] = []): ID[] {
  const n = parseName(name);
  const given = words(n.given ?? name), surname = words(n.surname ?? '').join(' ');
  if (!given.length) return [];
  const depth = tree.meta.tree.rootId ? ancestorDepths(tree, tree.meta.tree.rootId) : new Map<ID, number>();
  const out: { id: ID; score: number }[] = [];
  for (const p of Object.values(tree.people)) {
    let best = 0;
    for (const x of p.names) {
      const theirs = words(x.given ?? '');
      if (!theirs.length || !givenNamesMatch(theirs[0], given[0])) continue;
      const own = words(x.surname ?? '').join(' ');
      const same = !surname || !own ? 0.4 : own === surname ? 3 : close(own, surname) ? 2 : -1;
      if (same < 0) continue;
      best = Math.max(best, 1 + same + given.slice(1).filter((g) => theirs.slice(1).some((h) => givenNamesMatch(g, h))).length * 0.5);
    }
    if (surname && onlyGiven(p, name)) best = Math.max(best, 2.6);
    if (!best) continue;
    if (about.includes(p.id)) best += 1.5;
    if (depth.has(p.id)) best += 0.3;
    out.push({ id: p.id, score: best });
  }
  return out.filter((x) => x.score >= 2.5 || about.includes(x.id)).sort((a, b) => b.score - a.score).slice(0, 6).map((x) => x.id);
}

export interface Tie {
  rel: 'father' | 'mother' | 'parent' | 'partner' | 'child';
  name: string;
}
/** Reads "mother of Anna" as a family link. */
export function tieOf(relation: string | undefined): Tie | undefined {
  const m = relation?.match(/^(?:the )?(?:(?:legitimate|illegitimate|natural|late|deceased|eldest|oldest|second|third|younger|youngest|only|infant|unmarried|widowed) )*(father|mother|parent|husband|wife|widow|widower|spouse|bride|groom|son|daughter|child)(?: \w+)? of (?:the )?(.+)$/i);
  if (!m) return undefined;
  const word = m[1].toLowerCase();
  const rel = word === 'father' || word === 'mother' || word === 'parent' ? word : /^(son|daughter|child)$/.test(word) ? 'child' : 'partner';
  return { rel, name: m[2] };
}

export type Who = Record<string, ID | 'new' | '' | undefined>;

/** The person a tie points at, once their name in the document has been matched to someone. */
export function tiedTo(tree: Tree, who: Who, key: string, tie: Tie | undefined): ID | undefined {
  if (!tie) return undefined;
  const typed = words(tie.name);
  const id = Object.entries(who).find(([k, x]) => x && x !== 'new' && k !== key && typed.every((w) => words(k).includes(w)))?.[1];
  return id && tree.people[id] ? id : undefined;
}

/**
 * Matches every name in a document to someone in the tree. Names alone miss a mother entered under her
 * maiden name, so what the record says about who belongs to whom counts too.
 */
export function matchPeople(tree: Tree, doc: Doc, said: Who = {}): Who {
  const names = new Map<string, Finding[]>();
  for (const f of doc.findings ?? []) names.set(fold(f.person), [...(names.get(fold(f.person)) ?? []), f]);
  const out: Who = {};
  for (const [key, list] of names) {
    const dealt = list.find((f) => f.done && f.personId && tree.people[f.personId])?.personId;
    const pick = said[key] ?? dealt;
    if (pick !== undefined) out[key] = pick;
    else out[key] = likelyPeople(tree, list[0].person, doc.people)[0];
  }
  // A tie can lead to another one, as from a child to its mother to her father.
  for (let again = true, turn = 0; again && turn < 4; turn++) {
    again = false;
    for (const [key, list] of names) {
      if (out[key] !== undefined) continue;
      const tie = tieOf(list.find((f) => f.relation)?.relation);
      const other = tiedTo(tree, out, key, tie);
      if (!tie || !other) continue;
      const up = parentsOf(tree, other);
      const near = tie.rel === 'father' ? [up.father?.id] : tie.rel === 'mother' ? [up.mother?.id] : tie.rel === 'parent' ? [up.father?.id, up.mother?.id]
        : tie.rel === 'partner' ? partnersOf(tree, other).map((p) => p.id) : childrenOf(tree, other);
      const first = words(parseName(list[0].person).given ?? list[0].person)[0];
      const hit = near.find((id) => id && tree.people[id].names.some((n) => words(n.given ?? '')[0] && givenNamesMatch(words(n.given ?? '')[0], first)));
      if (hit) [out[key], again] = [hit, true];
    }
  }
  return out;
}

export type NameNews =
  /** The record gives a name the profile has as not confirmed. */
  | { kind: 'backs'; at: number; name: PersonName }
  /** The record gives a name the profile doesn't have. */
  | { kind: 'new'; name: PersonName; likely: boolean };

/** What a record adds to someone's names: a maiden name, a fuller first name, another spelling, or proof of one in doubt. */
export function nameNews(p: Person, said: string): NameNews | undefined {
  const n = parseName(said);
  const surname = words(n.surname ?? '').join(' '), given = words(n.given ?? '').filter((w) => w.length > 1);
  if (!surname || !given.length || onlyGiven(p, said)) return undefined;
  const same = p.names.map((x, at) => ({ x, at })).filter(({ x }) => words(x.surname ?? '').join(' ') === surname);
  const doubtful = same.find(({ x }) => x.unsure);
  if (doubtful) return { kind: 'backs', at: doubtful.at, name: doubtful.x };
  const born = p.names.some((x) => x.kind === 'birth');
  if (same.length) {
    // "Lawrence Allen" where the family only ever said "Larry".
    const known = new Set(p.names.flatMap((x) => words(x.given ?? '')));
    if (given.every((w) => known.has(w))) return undefined;
    return { kind: 'new', name: { ...n, kind: born ? 'aka' : 'birth' }, likely: given.length > words(same[0].x.given ?? '').length };
  }
  const spelling = p.names.some((x) => close(words(x.surname ?? '').join(' '), surname));
  const kind = spelling ? 'other' : born || p.sex === 'M' || birthName(p) ? 'aka' : 'birth';
  return { kind: 'new', name: { ...n, kind }, likely: kind === 'birth' };
}

export function applyName(t: Tree, docId: ID, id: ID, news: NameNews, sure: boolean): void {
  const cites = [{ docId }];
  if (news.kind === 'new') {
    t.people[id].names.push({ ...news.name, ...(!sure && { unsure: true }), cites });
    return;
  }
  const x = t.people[id].names[news.at];
  if (!x || fullName(x) !== fullName(news.name)) return;
  if (sure) delete x.unsure;
  x.cites = [...(x.cites ?? []).filter((c) => c.docId !== docId), ...cites];
}

/** The child and parent of a link the tree has as not confirmed and this record supports. */
export function doubtSettled(tree: Tree, tie: Tie | undefined, id: ID, other: ID | undefined): { child: ID; parent: ID } | undefined {
  if (!tie || !other || tie.rel === 'partner') return undefined;
  const [child, parent] = tie.rel === 'child' ? [id, other] : [other, id];
  return isUnsureLink(tree, child, parent) ? { child, parent } : undefined;
}

/** One or two letters apart, as in Meyer and Meier. */
function close(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 2 || a[0] !== b[0]) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= (Math.max(a.length, b.length) > 6 ? 2 : 1);
}

type Fact = Finding & { type: LifeEvent['type'] };
export const isFact = (f: Finding): f is Fact => f.type !== 'named';

function eventFrom(t: Tree, doc: Doc, f: Fact): LifeEvent {
  const date = parseDate(f.date), placeId = placeFor(t, f.place ?? '');
  return {
    id: newId('e'), type: f.type, ...(f.type === 'other' && f.label && { label: f.label }), ...(date && { date }), ...(placeId && { placeId }),
    ...(f.detail && { detail: f.detail }), ...(!f.sure && { unsure: true }),
    cites: [{ docId: doc.id, ...(f.page && { page: `page ${f.page}` }), ...(f.quote && { quote: f.quote }) }],
  };
}

/** What adding a finding would do, so the button can say it. */
export function effectOf(tree: Tree, doc: Doc, f: Fact, id: ID): { kind: 'new' } | { kind: 'backs' } | { kind: 'differs'; from: string } {
  const p = tree.people[id];
  const scratch = { ...tree, places: { ...tree.places } };
  const e = eventFrom(scratch, doc, f);
  const say = (x: ID | undefined) => placeName(scratch, x);
  const list = EVENTS[f.type].family ? partnersOf(tree, id).flatMap((x) => tree.families[x.familyId].events) : p.events;
  if (list.some((old) => joinEvent(structuredClone(old), e, say))) return { kind: 'backs' };
  const rival = ['birth', 'death', 'burial', 'cremation'].includes(f.type) ? list.find((x) => x.type === f.type) : undefined;
  if (rival) return { kind: 'differs', from: [formatDate(rival.date), say(rival.placeId)].filter(Boolean).join(', ') || 'no date' };
  return { kind: 'new' };
}

/** Puts a finding on someone's profile, with the document as its source. `only` adds the person without the fact. */
export function acceptFinding(t: Tree, docId: ID, findingId: ID, to: ID | 'new', only = false): ID | undefined {
  const doc = t.docs[docId];
  const f = doc?.findings?.find((x) => x.id === findingId);
  if (!f) return undefined;
  const id = to === 'new' ? addPerson(t, { name: { ...parseName(f.person) } }) : to;
  if (!doc.people.includes(id)) doc.people.push(id);
  Object.assign(f, { done: only ? 'skipped' : 'added', personId: id });
  if (only || !isFact(f)) return id;
  const e = eventFrom(t, doc, f);
  const say = (x: ID | undefined) => placeName(t, x);
  if (EVENTS[f.type].family) {
    // A wedding belongs to the couple. With no partner known yet, it waits on a family of one.
    const homes = Object.values(t.families).filter((x) => x.partners.includes(id));
    const home = homes.find((x) => x.events.some((old) => joinEvent(structuredClone(old), e, say))) ?? homes.find((x) => !x.events.some((old) => old.type === f.type)) ?? homes[0];
    if (home) addEvent(home.events, e, say);
    else {
      const fid = newId('f');
      t.families[fid] = { id: fid, partners: [id], children: [], events: [e], at: nowIso() };
    }
  } else addEvent(t.people[id].events, e, say);
  return id;
}

/** Leaves a fact off. Who it was about is kept when known, since other names in the record hang on it. */
export function skipFinding(t: Tree, docId: ID, findingId: ID, about?: ID): void {
  const doc = t.docs[docId], f = doc?.findings?.find((x) => x.id === findingId);
  if (!f) return;
  Object.assign(f, { done: 'skipped', ...(about && { personId: about }) });
  if (about && !doc.people.includes(about)) doc.people.push(about);
}

export const openFindings = (d: Doc): Finding[] => (d.findings ?? []).filter((f) => !f.done);
