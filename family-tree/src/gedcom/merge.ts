import { produce } from 'immer';
import { datesAgree, formatDate, yearOf } from '../model/dates';
import { EVENTS } from '../model/events';
import { addEvent, citeKey, union } from '../model/facts';
import { joinKept, relink } from '../model/kept';
import { birthLike, childrenOf, deathLike, parentRefs, partnersOf, placeName } from '../model/kinship';
import { displayName, fold, givenNamesMatch, words } from '../model/names';
import { nowIso, textId, type Citation, type Doc, type ID, type LifeEvent, type Person, type PersonName, type Tree } from '../model/types';
import { lifeNote, storyNote } from './export';

export interface Match {
  /** Person in the file being added. */
  from: ID;
  /** Person already in the tree. */
  to: ID;
  score: number;
  /** Certain enough to be ticked without asking. */
  likely: boolean;
  /** What agrees about the two people themselves. */
  why: string[];
  /** Relatives of theirs who match too, such as "child Anna Hale". */
  kin: string[];
}

export interface MergeResult {
  tree: Tree;
  added: { people: number; families: number; docs: number; places: number };
  updated: number;
  /** Facts where the file and the tree disagree. Both versions are kept. */
  conflicts: { personId: ID; text: string }[];
}

const LIKELY = 8;
const POSSIBLE = 5;
/** Numbers that only mean something inside one file. */
const LOCAL_REFS = new Set(['RIN', 'REFN']);

interface Card {
  id: ID;
  sex: Person['sex'];
  names: { given: string[]; surname: string }[];
  refs: Set<string>;
  person: Person;
}

const cardOf = (p: Person): Card => ({
  id: p.id, sex: p.sex, person: p,
  names: p.names.map((n) => ({ given: words(`${n.given ?? ''} ${n.nick ?? ''}`), surname: words(n.surname ?? '').join(' ') })),
  refs: new Set((p.refs ?? []).filter((r) => !LOCAL_REFS.has(r.type)).map((r) => `${r.type}:${r.value}`)),
});

function nameScore(a: Card, b: Card): { score: number; why: string[] } {
  let given = -4, why = '';
  for (const x of a.names) for (const y of b.names) {
    if (!x.given.length || !y.given.length) {
      given = Math.max(given, 0);
      continue;
    }
    const first = x.given[0] === y.given[0] ? 3 : givenNamesMatch(x.given[0], y.given[0]) ? 2 : 0;
    // People are often recorded by their middle name.
    const crossed = !first && (y.given.slice(1).some((g) => g.length > 1 && g === x.given[0]) || x.given.slice(1).some((g) => g.length > 1 && g === y.given[0])) ? 1.5 : 0;
    let s = first || crossed || -4;
    if (first && x.given[1] && y.given[1]) s += x.given[1] === y.given[1] ? 1 : givenNamesMatch(x.given[1], y.given[1]) ? 0.5 : -2;
    if (s > given) {
      given = s;
      why = first === 3 ? 'same first name' : first ? 'first names are forms of the same name' : 'known by a middle name';
    }
  }
  const mine = new Set(a.names.map((n) => n.surname).filter(Boolean));
  const theirs = new Set(b.names.map((n) => n.surname).filter(Boolean));
  const shared = [...mine].some((s) => theirs.has(s));
  const surname = !mine.size || !theirs.size ? 0 : shared ? 3 : -3;
  return { score: given + surname, why: [...(given > 0 ? [why] : []), ...(shared ? ['same surname'] : [])] };
}

function factScore(from: Tree, a: Person, to: Tree, b: Person): { score: number; why: string[] } {
  let score = 0;
  const why: string[] = [];
  for (const [label, x, y] of [['birth', birthLike(a), birthLike(b)], ['death', deathLike(a), deathLike(b)]] as const) {
    if (x?.date?.a && y?.date?.a) {
      if (datesAgree(x.date, y.date)) {
        score += x.date.a.d && y.date.a.d ? 6 : 4;
        why.push(`same ${label} date`);
      } else {
        const gap = Math.abs((yearOf(x.date) ?? 0) - (yearOf(y.date) ?? 0));
        score -= gap <= 1 ? 1 : gap <= 3 ? 4 : 10;
      }
    }
    const px = words(placeName(from, x?.placeId))[0], py = words(placeName(to, y?.placeId))[0];
    if (px && px === py) {
      score += 1.5;
      why.push(`same ${label}place`.replace('deathplace', 'place of death'));
    }
  }
  return { score, why };
}

interface Pair {
  a: Card;
  b: Card;
  score: number;
  why: string[];
}

const nameless = (c: Card): boolean => c.names.every((n) => !n.given.length && !n.surname);
const KIN = ['parent', 'partner', 'child'] as const;
/** Names this alike are worth following to the relatives. */
const ALIKE = 6;

/** Finds people in the file who are probably already in the tree. */
export function findMatches(tree: Tree, incoming: Tree): Match[] {
  const mine = Object.values(tree.people).map(cardOf);
  const theirs = Object.values(incoming.people).map(cardOf);
  const lists = { surname: new Map<string, Card[]>(), first: new Map<string, Card[]>(), noSurname: new Map<string, Card[]>(), ref: new Map<string, Card[]>() };
  const put = (m: Map<string, Card[]>, k: string, c: Card) => (m.get(k) ?? m.set(k, []).get(k)!).push(c);
  for (const c of mine) {
    for (const r of c.refs) put(lists.ref, r, c);
    for (const n of c.names) {
      if (n.surname) put(lists.surname, n.surname, c);
      if (!n.given[0]) continue;
      put(lists.first, n.given[0], c);
      if (!n.surname) put(lists.noSurname, n.given[0], c);
    }
  }
  const small = mine.length <= 200;

  const base = new Map<string, Pair>();
  /** Scores two people by themselves, once. Returns the pair when it's new and possible. */
  const compare = (a: Card, b: Card): Pair | undefined => {
    const key = `${a.id} ${b.id}`;
    if (base.has(key) || (a.sex !== 'U' && b.sex !== 'U' && a.sex !== b.sex)) return undefined;
    let pair: Pair;
    if ([...a.refs].some((r) => b.refs.has(r))) pair = { a, b, score: 40, why: ['same record number'] };
    else {
      const n = nameScore(a, b);
      if (n.score < -1) return undefined;
      const f = factScore(incoming, a.person, tree, b.person);
      pair = { a, b, score: n.score + f.score, why: [...n.why, ...f.why] };
    }
    base.set(key, pair);
    return pair;
  };
  for (const a of theirs) {
    const pool = new Set<Card>();
    const add = (found: Card[] | undefined) => found?.forEach((c) => pool.add(c));
    for (const r of a.refs) add(lists.ref.get(r));
    for (const n of a.names) {
      if (n.surname) add(lists.surname.get(n.surname));
      if (n.given[0]) add((n.surname ? lists.noSurname : lists.first).get(n.given[0]));
    }
    // In a small tree a woman may be entered under her married name only, so compare more widely.
    if (small) add(mine.filter((c) => c.names.some((n) => a.names.some((m) => m.given[0] && n.given[0] && givenNamesMatch(m.given[0], n.given[0])))));
    for (const b of pool) compare(a, b);
  }

  // One tree at a time, since looking someone up needs an index of the whole tree.
  const relatives = (t: Tree) => new Map(Object.keys(t.people).map((id) => [id, {
    parent: parentRefs(t, id).map((r) => r.id), partner: partnersOf(t, id).map((p) => p.id), child: childrenOf(t, id),
  }]));
  const kinIn = relatives(incoming), kinHere = relatives(tree);
  const cardIn = new Map(theirs.map((c) => [c.id, c])), cardHere = new Map(mine.map((c) => [c.id, c]));
  // Someone with no surname, or no name at all, is found through relatives who do match.
  const trail = [...base.values()].filter((p) => p.score >= ALIKE);
  for (const { a, b } of trail) {
    for (const kind of KIN) for (const x of kinIn.get(a.id)![kind]) for (const y of kinHere.get(b.id)![kind]) {
      const found = compare(cardIn.get(x)!, cardHere.get(y)!);
      if (found && found.score >= ALIKE) trail.push(found);
    }
  }

  // Relatives settle it: two Annas with the same husband and the same son are the same Anna.
  const out: Match[] = [];
  for (const { a, b, score, why } of base.values()) {
    const ra = kinIn.get(a.id)!, rb = kinHere.get(b.id)!;
    let bonus = 0;
    const kin: string[] = [], kinds = new Set<string>();
    for (const kind of KIN) {
      const used = new Set<ID>();
      for (const x of ra[kind]) {
        const y = rb[kind].find((r) => !used.has(r) && (base.get(`${x} ${r}`)?.score ?? 0) >= 2);
        if (!y) continue;
        used.add(y);
        kinds.add(kind);
        // A relative whose full name matches too says more than one who is only similar, above all a spouse.
        const sure = base.get(`${x} ${y}`)!.score >= ALIKE;
        bonus += kind === 'partner' ? (sure ? 5 : 3) : sure ? 3 : 2.5;
        kin.push(`${kind} ${displayName(tree.people[y])}`);
      }
    }
    const blank = [a, b].filter(nameless).length;
    // The same husband's unnamed wife in both, or the unnamed mother of the same child.
    const unnamed = blank === 2 && kin.length ? 4.5 : blank && kinds.has('partner') && kinds.has('child') ? 2 : 0;
    const total = score + Math.min(bonus, 9) + unnamed;
    if (total >= POSSIBLE) out.push({ from: a.id, to: b.id, score: total, likely: total >= LIKELY, why: blank === 2 ? [...why, 'neither has a name yet'] : why, kin });
  }

  // One person can only be one other person, so the best pairs go first.
  out.sort((x, y) => y.score - x.score);
  const usedFrom = new Set<ID>(), usedTo = new Set<ID>();
  /** The second best score for each person in the file. `out` is sorted, so it's the second one seen. */
  const runnerUp = new Map<ID, number>();
  const seen = new Set<ID>();
  for (const m of out) {
    if (!seen.has(m.from)) seen.add(m.from);
    else if (!runnerUp.has(m.from)) runnerUp.set(m.from, m.score);
  }
  return out.filter((m) => {
    if (usedFrom.has(m.from) || usedTo.has(m.to)) return false;
    usedFrom.add(m.from);
    usedTo.add(m.to);
    // Two people in the tree fit equally well: leave the choice to the family.
    if (m.score - (runnerUp.get(m.from) ?? -1) < 1) m.likely = false;
    return true;
  });
}

const sameName = (a: PersonName, b: PersonName) =>
  words(a.given ?? '').join(' ') === words(b.given ?? '').join(' ') && words(a.surname ?? '').join(' ') === words(b.surname ?? '').join(' ');

/**
 * Adds an imported tree to the existing one. Nothing already in the tree is overwritten: gaps are
 * filled, new facts are added, and where the two disagree both versions stay and are listed.
 */
export function mergeTrees(tree: Tree, incoming: Tree, matches: Pick<Match, 'from' | 'to'>[]): MergeResult {
  const at = nowIso();
  const result: MergeResult = { tree, added: { people: 0, families: 0, docs: 0, places: 0 }, updated: 0, conflicts: [] };
  const id = new Map<ID, ID>(matches.map((m) => [m.from, m.to]));
  const to = (x: ID): ID => id.get(x) ?? x;

  result.tree = produce(tree, (t) => {
    const placeByName = new Map(Object.values(t.places).map((p) => [fold(p.name), p.id]));
    for (const p of Object.values(incoming.places)) {
      const known = placeByName.get(fold(p.name));
      if (known) {
        id.set(p.id, known);
        const old = t.places[known];
        if (old.lat === undefined && p.lat !== undefined) Object.assign(old, { lat: p.lat, lon: p.lon, via: p.via });
      } else {
        t.places[p.id] = p;
        result.added.places++;
      }
    }
    const docKey = (d: Doc) => `${fold(d.title)}|${fold(d.author ?? '')}`;
    const fileNames = (d: Doc) => [...d.files.map((f) => fold(f.name)), ...(d.missing ?? []).map(fold)];
    const docsByTitle = new Map<string, Doc[]>();
    for (const d of Object.values(tree.docs)) (docsByTitle.get(docKey(d)) ?? docsByTitle.set(docKey(d), []).get(docKey(d))!).push(d);
    for (const d of Object.values(incoming.docs)) {
      // Two pictures called "Wedding" are two pictures, unless they share a file.
      const mine = fileNames(d);
      const known = docsByTitle.get(docKey(d))?.find((x) => {
        const theirs = fileNames(x);
        return !mine.length || !theirs.length || theirs.some((f) => mine.includes(f));
      })?.id;
      if (!known) {
        t.docs[d.id] = { ...d, people: [...new Set(d.people.map(to))], ...(d.placeId && { placeId: to(d.placeId) }) };
        result.added.docs++;
        continue;
      }
      id.set(d.id, known);
      const old = t.docs[known];
      old.people = [...new Set([...old.people, ...d.people.map(to)])];
      for (const k of ['author', 'publication', 'repository', 'url', 'note', 'date'] as const) if (!old[k] && d[k]) Object.assign(old, { [k]: d[k] });
      if (!old.placeId && d.placeId) old.placeId = to(d.placeId);
      if (old.kind === 'other') old.kind = d.kind;
      const have = new Set([...old.files.map((f) => fold(f.name)), ...(old.missing ?? []).map(fold)]);
      const missing = [...(old.missing ?? []), ...(d.missing ?? []).filter((m) => !have.has(fold(m)))];
      if (missing.length) old.missing = missing;
    }

    const cites = (list: Citation[] | undefined) => list?.map((c) => ({ ...c, docId: to(c.docId) }));
    const event = (e: LifeEvent): LifeEvent => ({
      ...e, ...(e.placeId && { placeId: to(e.placeId) }), ...(e.cites && { cites: cites(e.cites) }),
    });
    const placeText = (pid: ID | undefined) => (pid && (t.places[pid]?.name ?? '')) || '';

    const addEvents = (list: LifeEvent[], more: LifeEvent[], personId?: ID): boolean => {
      let changed = false;
      for (const raw of more) {
        const e = event(raw);
        const before = JSON.stringify(list);
        const { rival } = addEvent(list, e, placeText);
        changed ||= JSON.stringify(list) !== before;
        if (!rival || !personId) continue;
        const say = (x: LifeEvent) => [formatDate(x.date), placeText(x.placeId)].filter(Boolean).join(', ') || 'no date';
        result.conflicts.push({ personId, text: `${EVENTS[e.type].label}: the tree says ${say(rival)}, the file says ${say(e)}` });
      }
      return changed;
    };

    // A story comes back as a note when the file was once exported from here.
    const told = new Set([...Object.values(tree.stories).map(storyNote), ...Object.values(tree.narratives).map(lifeNote)]);
    for (const p of Object.values(incoming.people)) {
      const target = id.get(p.id);
      const copy: Person = {
        ...p, events: p.events.map(event),
        ...(p.names && { names: p.names.map((n) => ({ ...n, ...(n.cites && { cites: cites(n.cites) }) })) }),
        ...(p.cites && { cites: cites(p.cites) }), ...(p.portrait && { portrait: to(p.portrait) }),
      };
      if (!target) {
        t.people[p.id] = copy;
        result.added.people++;
        continue;
      }
      const old = t.people[target];
      const before = JSON.stringify(old);
      for (const n of copy.names) mergeName(old, n);
      if (old.sex === 'U') old.sex = copy.sex;
      if (!old.living && copy.living) old.living = copy.living;
      addEvents(old.events, p.events, target);
      const notes = union(old.notes, copy.notes?.filter((n) => !told.has(n.text)), (n) => n.text);
      if (notes) old.notes = notes;
      const c = union(old.cites, copy.cites, citeKey);
      if (c) old.cites = c;
      const refs = union(old.refs, copy.refs, (r) => `${r.type}:${r.value}`);
      if (refs) old.refs = refs;
      if (!old.portrait && copy.portrait) old.portrait = copy.portrait;
      if (JSON.stringify(old) !== before) {
        old.at = at;
        result.updated++;
      }
    }

    const familiesOf = new Map<ID, ID[]>();
    for (const f of Object.values(tree.families)) {
      for (const p of [...f.partners, ...f.children.map((c) => c.id)]) (familiesOf.get(p) ?? familiesOf.set(p, []).get(p)!).push(f.id);
    }
    for (const f of Object.values(incoming.families)) {
      const partners = [...new Set(f.partners.map(to))];
      const children = f.children.map((c) => ({
        ...c, id: to(c.id),
        ...(c.kinds && { kinds: Object.fromEntries(Object.entries(c.kinds).map(([k, v]) => [to(k), v])) }),
        ...(c.unsure && { unsure: c.unsure.map(to) }), ...(c.cites && { cites: cites(c.cites) }),
      }));
      const kids = new Set(children.map((c) => c.id));
      const nearby = new Set([...partners, ...kids].flatMap((p) => familiesOf.get(p) ?? []));
      const same = [...nearby].map((x) => t.families[x]).find((x) => {
        const shared = x.partners.filter((p) => partners.includes(p)).length;
        if (shared === 2 || (shared === 1 && x.partners.length === 1 && partners.length === 1)) return true;
        const sharedKids = x.children.some((c) => kids.has(c.id));
        // One parent known on either side and the same child: the file fills in the other parent.
        return sharedKids && shared >= Math.min(x.partners.length, partners.length) && new Set([...x.partners, ...partners]).size <= 2;
      });
      if (!same) {
        if (partners.length || children.length) {
          t.families[f.id] = { ...f, partners, children, events: f.events.map(event), ...(f.cites && { cites: cites(f.cites) }) };
          result.added.families++;
        }
        continue;
      }
      id.set(f.id, same.id);
      const before = JSON.stringify(same);
      for (const p of partners) if (!same.partners.includes(p)) same.partners.push(p);
      for (const c of children) {
        const link = same.children.find((x) => x.id === c.id);
        if (!link) same.children.push(c);
        else {
          if (c.kinds) link.kinds = { ...c.kinds, ...link.kinds };
          const joined = union(link.cites, c.cites, citeKey);
          if (joined) link.cites = joined;
        }
      }
      addEvents(same.events, f.events);
      const notes = union(same.notes, f.notes, (n) => n.text);
      if (notes) same.notes = notes;
      if (JSON.stringify(same) !== before) same.at = at;
    }
    // Kept lines can point to anyone in the file, so they wait until everyone has their place.
    for (const table of ['people', 'families', 'docs'] as const) {
      for (const row of Object.values(incoming[table])) {
        const home = row.raw && t[table][to(row.id)];
        if (!home) continue;
        const joined = joinKept(to(row.id) === row.id ? undefined : home.raw, relink(row.raw, to));
        if (joined) home.raw = joined;
      }
    }

    // A file has one text for a whole document, so it's only of use when none of its pages has been read.
    const read = new Set(Object.values(tree.texts).map((x) => x.docId));
    for (const table of ['texts', 'stories', 'questions', 'narratives'] as const) {
      for (const row of Object.values(incoming[table])) {
        if (t[table][row.id]) continue;
        const copy = structuredClone(row);
        if ('people' in copy) copy.people = copy.people.map(to);
        if ('docId' in copy) {
          copy.docId = to(copy.docId);
          copy.id = textId(copy.docId, copy.file, copy.page);
          if (read.has(copy.docId)) continue;
        }
        if (table === 'narratives') copy.id = to(copy.id);
        (t[table] as Record<ID, unknown>)[copy.id] = copy;
      }
    }
    if (!t.meta.tree.rootId || !t.people[t.meta.tree.rootId]) {
      const root = incoming.meta.tree.rootId;
      if (root) t.meta.tree.rootId = to(root);
    }
  });
  return result;
}

/** Adds a name unless the person already has it. A fuller version replaces a shorter one that says the same. */
function mergeName(p: Person, n: PersonName) {
  if (!n.given && !n.surname) return;
  const same = p.names.find((x) => sameName(x, n));
  if (same) {
    for (const k of ['prefix', 'suffix', 'nick', 'kind'] as const) if (!same[k] && n[k]) Object.assign(same, { [k]: n[k] });
    const cites = union(same.cites, n.cites, citeKey);
    if (cites) same.cites = cites;
    if (same.unsure && n.cites?.length) delete same.unsure;
    return;
  }
  if (!p.names[0]?.given && !p.names[0]?.surname) {
    p.names = [n];
    return;
  }
  // "Karin Lind" becomes "Karin Marie Lind" when everything the shorter name says still holds.
  const fuller = p.names.find((x) => {
    const [a, b] = [words(x.given ?? ''), words(n.given ?? '')];
    return a.length > 0 && a.length < b.length && a.every((w, i) => w === b[i]) && words(x.surname ?? '').join(' ') === words(n.surname ?? '').join(' ');
  });
  if (fuller) {
    fuller.given = n.given;
    if (n.cites?.length) {
      fuller.cites = union(fuller.cites, n.cites, citeKey);
      delete fuller.unsure;
    }
    return;
  }
  const hasBirth = p.names.some((x) => x.kind === 'birth');
  p.names.push({ ...n, kind: n.kind ?? (hasBirth ? 'aka' : 'birth') });
}
