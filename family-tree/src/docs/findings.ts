import { formatDate, parseDate } from '../model/dates';
import { EVENTS } from '../model/events';
import { addEvent, joinEvent } from '../model/facts';
import { ancestorDepths, partnersOf, placeName } from '../model/kinship';
import { givenNamesMatch, parseName, words } from '../model/names';
import { newId, nowIso, type Doc, type Finding, type ID, type LifeEvent, type Tree } from '../model/types';
import { addPerson, placeFor } from '../store/actions';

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
    if (!best) continue;
    if (about.includes(p.id)) best += 1.5;
    if (depth.has(p.id)) best += 0.3;
    out.push({ id: p.id, score: best });
  }
  return out.filter((x) => x.score >= 2.5 || about.includes(x.id)).sort((a, b) => b.score - a.score).slice(0, 6).map((x) => x.id);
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

function eventFrom(t: Tree, doc: Doc, f: Finding): LifeEvent {
  const date = parseDate(f.date), placeId = placeFor(t, f.place ?? '');
  return {
    id: newId('e'), type: f.type, ...(f.type === 'other' && f.label && { label: f.label }), ...(date && { date }), ...(placeId && { placeId }),
    ...(f.detail && { detail: f.detail }), ...(!f.sure && { unsure: true }),
    cites: [{ docId: doc.id, ...(f.page && { page: `page ${f.page}` }), ...(f.quote && { quote: f.quote }) }],
  };
}

/** What adding a finding would do, so the button can say it. */
export function effectOf(tree: Tree, doc: Doc, f: Finding, id: ID): { kind: 'new' } | { kind: 'backs' } | { kind: 'differs'; from: string } {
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

/** Puts a finding on someone's profile, with the document as its source. */
export function acceptFinding(t: Tree, docId: ID, findingId: ID, to: ID | 'new'): ID | undefined {
  const doc = t.docs[docId];
  const f = doc?.findings?.find((x) => x.id === findingId);
  if (!f) return undefined;
  const id = to === 'new' ? addPerson(t, { name: { ...parseName(f.person) } }) : to;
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
  if (!doc.people.includes(id)) doc.people.push(id);
  Object.assign(f, { done: 'added', personId: id });
  return id;
}

export function skipFinding(t: Tree, docId: ID, findingId: ID): void {
  const f = t.docs[docId]?.findings?.find((x) => x.id === findingId);
  if (f) f.done = 'skipped';
}

export const openFindings = (d: Doc): Finding[] => (d.findings ?? []).filter((f) => !f.done);
