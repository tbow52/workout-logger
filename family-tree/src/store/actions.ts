import { addEvent, citeKey, union } from '../model/facts';
import { joinKept, linkIn, relink } from '../model/kept';
import { indexOf, parentRefs, parentsOf } from '../model/kinship';
import {
  newId, nowIso, type ChildKind, type DateValue, type Family, type ID, type LifeEvent, type Person, type PersonName, type Place, type Sex, type Tree,
} from '../model/types';
import { fold } from '../model/names';

/** Changes to the tree that touch more than one row. Each takes an Immer draft. */

export interface NewPerson {
  name: PersonName;
  sex?: Sex;
  living?: 'yes' | 'no';
}

export function addPerson(t: Tree, p: NewPerson): ID {
  const id = newId('p');
  t.people[id] = { id, names: [p.name], sex: p.sex ?? 'U', events: [], at: nowIso(), ...(p.living && { living: p.living }) };
  if (!t.meta.tree.rootId || !t.people[t.meta.tree.rootId]) t.meta.tree.rootId = id;
  return id;
}

const addFamily = (t: Tree, partners: ID[], children: ID[]): Family => {
  const id = newId('f');
  t.families[id] = { id, partners, children: children.map((c) => ({ id: c })), events: [], at: nowIso() };
  return t.families[id];
};

/** Families read straight from the draft, which the cached index doesn't know about yet. */
const familiesWithChild = (t: Tree, id: ID) => Object.values(t.families).filter((f) => f.children.some((c) => c.id === id));
const familiesWithPartner = (t: Tree, id: ID) => Object.values(t.families).filter((f) => f.partners.includes(id));

export function linkParent(t: Tree, childId: ID, parentId: ID, opts: { kind?: ChildKind; unsure?: boolean } = {}): void {
  if (childId === parentId) return;
  const kind = opts.kind ?? 'birth';
  const homes = familiesWithChild(t, childId);
  let f = homes.find((x) => x.partners.includes(parentId));
  if (!f) {
    // Join the family that already holds the other parent, if there's a free place and the relation matches.
    f = homes.find((x) => {
      const link = x.children.find((c) => c.id === childId);
      return x.partners.length < 2 && x.partners.every((p) => (link?.kinds?.[p] ?? 'birth') === kind);
    });
    const other = f?.partners[0];
    // If the two parents already share a family, the child belongs there.
    const joint = other && familiesWithPartner(t, parentId).find((x) => x.partners.includes(other));
    if (f && joint && joint !== f) {
      const link = f.children.find((c) => c.id === childId)!;
      f.children = f.children.filter((c) => c.id !== childId);
      joint.children.push(link);
      tidyFamily(t, f.id);
      f = joint;
    } else if (f && other && f.children.length > 1) {
      // Siblings may have a different second parent, so only this child moves.
      const link = f.children.find((c) => c.id === childId)!;
      const others = f.children.filter((c) => c.id !== childId);
      f.children = others;
      const created = addFamily(t, [other, parentId], []);
      created.children.push(link);
      f = created;
    } else if (f) f.partners.push(parentId);
    else f = addFamily(t, [parentId], [childId]);
  }
  const link = f.children.find((c) => c.id === childId)!;
  if (kind !== 'birth') link.kinds = { ...link.kinds, [parentId]: kind };
  setUnsure(link, parentId, !!opts.unsure);
}

function setUnsure(link: Family['children'][number], parentId: ID, unsure: boolean) {
  const rest = (link.unsure ?? []).filter((x) => x !== parentId);
  if (unsure) rest.push(parentId);
  if (rest.length) link.unsure = rest;
  else delete link.unsure;
}

export function setParentUnsure(t: Tree, childId: ID, parentId: ID, unsure: boolean): void {
  for (const f of familiesWithChild(t, childId)) {
    if (f.partners.includes(parentId)) setUnsure(f.children.find((c) => c.id === childId)!, parentId, unsure);
  }
}

export function linkPartner(t: Tree, a: ID, b: ID): ID {
  const known = familiesWithPartner(t, a).find((f) => f.partners.includes(b));
  if (known) return known.id;
  const alone = familiesWithPartner(t, a).find((f) => f.partners.length === 1 && !f.children.length);
  if (alone) {
    alone.partners.push(b);
    return alone.id;
  }
  return addFamily(t, [a, b], []).id;
}

/** Adds a child to a couple, or to one parent when the other isn't known. */
export function linkChild(t: Tree, parentId: ID, childId: ID, otherParent?: ID, kind: ChildKind = 'birth'): void {
  linkParent(t, childId, parentId, { kind });
  if (otherParent) linkParent(t, childId, otherParent, { kind });
}

export function linkSibling(t: Tree, id: ID, siblingId: ID): void {
  const home = familiesWithChild(t, id)[0];
  if (!home) addFamily(t, [], [id, siblingId]);
  else if (!home.children.some((c) => c.id === siblingId)) home.children.push({ id: siblingId });
}

export function unlink(t: Tree, a: ID, b: ID, as: 'parent' | 'child' | 'partner'): void {
  if (as === 'child') return unlink(t, b, a, 'parent');
  if (as === 'partner') {
    for (const f of familiesWithPartner(t, a)) {
      if (!f.partners.includes(b)) continue;
      // Their children keep both parents. Only a childless pairing disappears.
      if (!f.children.length) delete t.families[f.id];
    }
    return;
  }
  for (const f of familiesWithChild(t, a)) {
    if (!f.partners.includes(b)) continue;
    const link = f.children.find((c) => c.id === a)!;
    const others = f.partners.filter((p) => p !== b);
    f.children = f.children.filter((c) => c.id !== a);
    setUnsure(link, b, false);
    if (link.kinds) {
      delete link.kinds[b];
      if (!Object.keys(link.kinds).length) delete link.kinds;
    }
    if (others.length) {
      const created = addFamily(t, others, []);
      created.children.push(link);
    }
    tidyFamily(t, f.id);
  }
}

/** Removes a family that no longer joins anyone. */
function tidyFamily(t: Tree, id: ID) {
  const f = t.families[id];
  if (f && f.partners.length + f.children.length < 2 && !f.events.length) delete t.families[id];
}

const without = (list: ID[], id: ID) => list.filter((x) => x !== id);

export function removePerson(t: Tree, id: ID): void {
  for (const f of Object.values(t.families)) {
    if (f.partners.includes(id)) f.partners = without(f.partners, id);
    if (f.children.some((c) => c.id === id)) f.children = f.children.filter((c) => c.id !== id);
    for (const c of f.children) if (c.unsure?.includes(id)) setUnsure(c, id, false);
    if (!f.partners.length && f.children.length < 2) delete t.families[f.id];
    else tidyFamily(t, f.id);
  }
  for (const table of ['docs', 'stories', 'questions'] as const) {
    for (const row of Object.values(t[table])) if (row.people.includes(id)) row.people = without(row.people, id);
  }
  delete t.narratives[id];
  delete t.narratives[`line${id}`];
  delete t.people[id];
  if (t.meta.tree.rootId === id) {
    const next = Object.keys(t.people)[0];
    if (next) t.meta.tree.rootId = next;
    else delete t.meta.tree.rootId;
  }
}

export function removeDoc(t: Tree, id: ID): void {
  const strip = (x: { cites?: { docId: ID }[] }) => {
    if (!x.cites?.some((c) => c.docId === id)) return;
    x.cites = x.cites.filter((c) => c.docId !== id);
    if (!x.cites.length) delete x.cites;
  };
  for (const p of Object.values(t.people)) {
    strip(p);
    p.names.forEach(strip);
    p.events.forEach(strip);
    if (p.portrait === id) delete p.portrait;
  }
  for (const f of Object.values(t.families)) {
    strip(f);
    f.events.forEach(strip);
    f.children.forEach(strip);
  }
  for (const x of Object.values(t.texts)) if (x.docId === id) delete t.texts[x.id];
  delete t.docs[id];
}

/** Uses the place already in the tree when the name matches. */
export function placeFor(t: Tree, name: string, at?: Pick<Place, 'lat' | 'lon' | 'via' | 'now' | 'guess'>): ID | undefined {
  const clean = name.split(',').map((s) => s.trim()).filter(Boolean).join(', ');
  if (!clean) return undefined;
  const known = Object.values(t.places).find((p) => fold(p.name) === fold(clean));
  if (known) {
    if (known.lat === undefined && at?.lat !== undefined) Object.assign(known, at);
    return known.id;
  }
  const id = newId('l');
  t.places[id] = { id, name: clean, at: nowIso(), ...at };
  return id;
}

/** Drops places nothing refers to any more, so the map doesn't fill with typing leftovers. */
export function tidyPlaces(t: Tree): void {
  const used = new Set<ID | undefined>();
  for (const p of Object.values(t.people)) p.events.forEach((e) => used.add(e.placeId));
  for (const f of Object.values(t.families)) f.events.forEach((e) => used.add(e.placeId));
  for (const d of Object.values(t.docs)) used.add(d.placeId);
  for (const s of Object.values(t.stories)) used.add(s.placeId);
  for (const id of Object.keys(t.places)) if (!used.has(id)) delete t.places[id];
}

const joinRecords = (a: Partial<Pick<Person, 'notes' | 'cites' | 'refs'>>, b: typeof a) => ({
  notes: union(a.notes, b.notes, (n) => n.text), cites: union(a.cites, b.cites, citeKey), refs: union(a.refs, b.refs, (r) => `${r.type}:${r.value}`),
});

/** Joins two entries for the same person. `from` disappears into `into`. */
export function mergePeople(t: Tree, from: ID, into: ID): void {
  const a = t.people[from] as Person, b = t.people[into] as Person;
  for (const n of a.names) {
    const dup = b.names.some((x) => fold(`${x.given ?? ''}|${x.surname ?? ''}`) === fold(`${n.given ?? ''}|${n.surname ?? ''}`));
    if (!dup && (n.given || n.surname)) b.names.push({ ...n, kind: n.kind ?? 'aka' });
  }
  const placeText = (p: ID | undefined) => (p && t.places[p]?.name) || '';
  for (const e of a.events) addEvent(b.events, e, placeText);
  if (b.sex === 'U') b.sex = a.sex;
  if (!b.living && a.living) b.living = a.living;
  const { notes, cites, refs } = joinRecords(b, a);
  Object.assign(b, { ...(notes && { notes }), ...(cites && { cites }), ...(refs && { refs }) });
  const raw = joinKept(b.raw, a.raw);
  if (raw) b.raw = raw;
  if (!b.portrait && a.portrait) b.portrait = a.portrait;
  const swap = (list: ID[]) => [...new Set(list.map((x) => (x === from ? into : x)))];
  for (const f of Object.values(t.families)) {
    if (f.partners.includes(from)) f.partners = swap(f.partners);
    if (f.children.some((c) => c.id === from)) {
      const both = f.children.some((c) => c.id === into);
      f.children = both ? f.children.filter((c) => c.id !== from) : f.children.map((c) => (c.id === from ? { ...c, id: into } : c));
    }
    for (const c of f.children) {
      if (c.unsure?.includes(from)) c.unsure = swap(c.unsure);
      if (c.kinds?.[from]) {
        c.kinds[into] = c.kinds[from];
        delete c.kinds[from];
      }
    }
  }
  const moved = new Map([[from, into]]);
  // Two families with the same couple become one.
  const byCouple = new Map<string, Family>();
  for (const f of Object.values(t.families)) {
    if (f.partners.length < 2) continue;
    const key = [...f.partners].sort().join('+');
    const first = byCouple.get(key);
    if (!first) {
      byCouple.set(key, f);
      continue;
    }
    for (const c of f.children) if (!first.children.some((x) => x.id === c.id)) first.children.push(c);
    for (const e of f.events) addEvent(first.events, e, placeText);
    const { notes, cites } = joinRecords(first, f);
    Object.assign(first, { ...(notes && { notes }), ...(cites && { cites }) });
    const raw = joinKept(first.raw, f.raw);
    if (raw) first.raw = raw;
    moved.set(f.id, first.id);
    delete t.families[f.id];
  }
  for (const table of ['docs', 'stories', 'questions'] as const) {
    for (const row of Object.values(t[table])) if (row.people.includes(from)) row.people = swap(row.people);
  }
  for (const saga of Object.values(t.sagas)) for (const r of saga.parts.flatMap((p) => p.records ?? [])) if (r.person === from) r.person = into;
  if (t.narratives[from] && !t.narratives[into]) t.narratives[into] = { ...t.narratives[from], id: into };
  delete t.narratives[from];
  delete t.people[from];
  if (t.meta.tree.rootId === from) t.meta.tree.rootId = into;
  for (const row of [...Object.values(t.people), ...Object.values(t.families)]) {
    if (row.raw?.some((l) => moved.has(linkIn(l) ?? ''))) row.raw = relink(row.raw, (x) => moved.get(x) ?? x);
  }
}

/** Would making `parentId` a parent of `childId` put someone among their own ancestors? */
export function wouldLoop(tree: Tree, childId: ID, parentId: ID): boolean {
  const seen = new Set<ID>();
  const queue = [parentId];
  while (queue.length) {
    const x = queue.pop()!;
    if (x === childId) return true;
    if (seen.has(x)) continue;
    seen.add(x);
    for (const r of parentRefs(tree, x)) queue.push(r.id);
  }
  return false;
}

/** The couple someone's next parent would join, for choosing sensible defaults in forms. */
export function missingParents(tree: Tree, id: ID): ('father' | 'mother')[] {
  const p = parentsOf(tree, id);
  return (['father', 'mother'] as const).filter((k) => !p[k]);
}

export const familyOf = (tree: Tree, a: ID, b: ID): ID | undefined =>
  indexOf(tree).partnerFamilies.get(a)?.find((f) => tree.families[f].partners.includes(b));

/** Fills in one of someone's events, or adds it. Empty values are left out rather than stored. */
export function setFact(t: Tree, id: ID, type: LifeEvent['type'], fact: { date?: DateValue; placeId?: ID }): void {
  const p = t.people[id];
  if (!p || (!fact.date && !fact.placeId)) return;
  let e = p.events.find((x) => x.type === type);
  if (!e) p.events.push((e = { id: newId('e'), type }));
  if (fact.date) e.date = fact.date;
  if (fact.placeId) e.placeId = fact.placeId;
}

/** Where an event lives: on a person, or on a couple. */
export function findEvent(t: Tree, at: { person?: ID; family?: ID }, eventId: ID | undefined): LifeEvent | undefined {
  const owner = at.family ? t.families[at.family] : at.person ? t.people[at.person] : undefined;
  return owner?.events.find((e) => e.id === eventId);
}
