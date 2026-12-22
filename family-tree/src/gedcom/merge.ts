import { produce } from 'immer';
import { dateDetail, datesAgree, formatDate, yearOf } from '../model/dates';
import { EVENTS } from '../model/events';
import { birthLike, childrenOf, deathLike, parentRefs, partnersOf, placeName } from '../model/kinship';
import { displayName, fold, givenNamesMatch, words } from '../model/names';
import { nowIso, type Citation, type EventType, type ID, type LifeEvent, type Person, type PersonName, type Tree } from '../model/types';

export interface Match {
  /** Person in the file being added. */
  from: ID;
  /** Person already in the tree. */
  to: ID;
  score: number;
  /** Certain enough to be ticked without asking. */
  likely: boolean;
  why: string[];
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
/** Things that happen to a person once. */
const ONCE = new Set<EventType>(['birth', 'death', 'burial', 'cremation']);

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

/** Finds people in the file who are probably already in the tree. */
export function findMatches(tree: Tree, incoming: Tree): Match[] {
  const mine = Object.values(tree.people).map(cardOf);
  const theirs = Object.values(incoming.people).map(cardOf);
  const bySurname = new Map<string, Card[]>();
  const byGiven = new Map<string, Card[]>();
  const put = (m: Map<string, Card[]>, k: string, c: Card) => (m.get(k) ?? m.set(k, []).get(k)!).push(c);
  for (const c of mine) for (const n of c.names) {
    if (n.surname) put(bySurname, n.surname, c);
    if (n.given[0]) put(byGiven, n.given[0][0], c);
  }
  const small = mine.length <= 200;

  const base = new Map<string, { a: Card; b: Card; score: number; why: string[] }>();
  for (const a of theirs) {
    const pool = new Set<Card>();
    for (const n of a.names) {
      for (const c of bySurname.get(n.surname) ?? []) pool.add(c);
      // In a small tree a woman may be entered under her married name only, so compare more widely.
      if (small && n.given[0]) for (const c of byGiven.get(n.given[0][0]) ?? []) pool.add(c);
    }
    if (a.refs.size) for (const c of mine) if ([...a.refs].some((r) => c.refs.has(r))) pool.add(c);
    if (small) for (const c of mine) if (c.names.some((n) => a.names.some((m) => m.given[0] && n.given[0] && givenNamesMatch(m.given[0], n.given[0])))) pool.add(c);
    for (const b of pool) {
      if (a.sex !== 'U' && b.sex !== 'U' && a.sex !== b.sex) continue;
      if ([...a.refs].some((r) => b.refs.has(r))) {
        base.set(`${a.id} ${b.id}`, { a, b, score: 40, why: ['same record number'] });
        continue;
      }
      const n = nameScore(a, b);
      if (n.score < -1) continue;
      const f = factScore(incoming, a.person, tree, b.person);
      base.set(`${a.id} ${b.id}`, { a, b, score: n.score + f.score, why: [...n.why, ...f.why] });
    }
  }

  // Relatives settle it: two Annas with the same husband and the same son are the same Anna.
  const relatives = (t: Tree, id: ID) => ({
    parent: parentRefs(t, id).map((r) => r.id), partner: partnersOf(t, id).map((p) => p.id), child: childrenOf(t, id),
  });
  const out: Match[] = [];
  for (const { a, b, score, why } of base.values()) {
    const ra = relatives(incoming, a.id), rb = relatives(tree, b.id);
    let bonus = 0;
    const reasons = [...why];
    for (const kind of ['parent', 'partner', 'child'] as const) {
      const used = new Set<ID>();
      for (const x of ra[kind]) {
        const y = rb[kind].find((r) => !used.has(r) && (base.get(`${x} ${r}`)?.score ?? 0) >= 2);
        if (!y) continue;
        used.add(y);
        bonus += kind === 'partner' ? 3 : 2.5;
        reasons.push(`same ${kind}, ${displayName(tree.people[y])}`);
      }
    }
    const total = score + Math.min(bonus, 9);
    if (total >= POSSIBLE) out.push({ from: a.id, to: b.id, score: total, likely: total >= LIKELY, why: reasons });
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

const union = <T>(a: T[] | undefined, b: T[] | undefined, key: (x: T) => string): T[] | undefined => {
  if (!b?.length) return a;
  const seen = new Set((a ?? []).map(key));
  return [...(a ?? []), ...b.filter((x) => !seen.has(key(x)) && seen.add(key(x)))];
};
const citeKey = (c: Citation) => `${c.docId}|${c.page ?? ''}`;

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
    const docKey = (d: { title: string; author?: string; files: unknown[]; missing?: string[] }) => `${fold(d.title)}|${fold(d.author ?? '')}`;
    const docByTitle = new Map(Object.values(t.docs).map((d) => [docKey(d), d.id]));
    for (const d of Object.values(incoming.docs)) {
      const known = docByTitle.get(docKey(d));
      if (!known) {
        t.docs[d.id] = { ...d, people: [...new Set(d.people.map(to))], ...(d.placeId && { placeId: to(d.placeId) }) };
        result.added.docs++;
        continue;
      }
      id.set(d.id, known);
      const old = t.docs[known];
      old.people = [...new Set([...old.people, ...d.people.map(to)])];
      for (const k of ['author', 'publication', 'repository', 'url', 'note', 'date'] as const) if (!old[k] && d[k]) Object.assign(old, { [k]: d[k] });
      const have = new Set([...old.files.map((f) => fold(f.name)), ...(old.missing ?? []).map(fold)]);
      const missing = [...(old.missing ?? []), ...(d.missing ?? []).filter((m) => !have.has(fold(m)))];
      if (missing.length) old.missing = missing;
    }

    const cites = (list: Citation[] | undefined) => list?.map((c) => ({ ...c, docId: to(c.docId) }));
    const event = (e: LifeEvent): LifeEvent => ({
      ...e, ...(e.placeId && { placeId: to(e.placeId) }), ...(e.cites && { cites: cites(e.cites) }),
    });
    const placeText = (pid: ID | undefined) => (pid && (t.places[pid]?.name ?? '')) || '';

    /** Joins two versions of one event, or returns false when they describe different things. */
    const joinEvent = (old: LifeEvent, e: LifeEvent): boolean => {
      if (old.type !== e.type || fold(old.label ?? '') !== fold(e.label ?? '')) return false;
      if (!datesAgree(old.date, e.date)) return false;
      const [pa, pb] = [words(placeText(old.placeId)), words(placeText(e.placeId))];
      const samePlace = !pa.length || !pb.length || pa[0] === pb[0] || pb.every((w) => pa.includes(w)) || pa.every((w) => pb.includes(w));
      if (!samePlace) return false;
      const once = ONCE.has(e.type) || e.type === 'marriage';
      if (!once) {
        // A second job or home isn't the first one just because neither has a date.
        const bothDated = old.date && e.date;
        const sameDetail = fold(old.detail ?? '') === fold(e.detail ?? '');
        if (!sameDetail && !(bothDated && (!old.detail || !e.detail))) return false;
        if (!bothDated && !sameDetail) return false;
      }
      if (dateDetail(e.date) > dateDetail(old.date)) old.date = e.date;
      if (e.placeId && pb.length > pa.length) old.placeId = e.placeId;
      if (!old.detail && e.detail) old.detail = e.detail;
      if (e.note && !old.note?.includes(e.note)) old.note = [old.note, e.note].filter(Boolean).join('\n\n');
      const joined = union(old.cites, e.cites, citeKey);
      if (joined) old.cites = joined;
      if (old.unsure && e.cites?.length) delete old.unsure;
      return true;
    };
    const addEvents = (list: LifeEvent[], more: LifeEvent[], personId?: ID): boolean => {
      let changed = false;
      for (const raw of more) {
        const e = event(raw);
        const before = JSON.stringify(list);
        if (list.some((old) => joinEvent(old, e))) {
          changed ||= JSON.stringify(list) !== before;
          continue;
        }
        const rival = ONCE.has(e.type) && list.find((old) => old.type === e.type);
        if (rival && personId) {
          const say = (x: LifeEvent) => [formatDate(x.date), placeText(x.placeId)].filter(Boolean).join(', ') || 'no date';
          result.conflicts.push({ personId, text: `${EVENTS[e.type].label}: the tree says ${say(rival)}, the file says ${say(e)}` });
          e.unsure = true;
        }
        list.push(e);
        changed = true;
      }
      return changed;
    };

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
      const notes = union(old.notes, copy.notes, (n) => n.text);
      if (notes) old.notes = notes;
      const c = union(old.cites, copy.cites, citeKey);
      if (c) old.cites = c;
      const refs = union(old.refs, copy.refs, (r) => `${r.type}:${r.value}`);
      if (refs) old.refs = refs;
      const raw = union(old.raw, copy.raw, (r) => r);
      if (raw) old.raw = raw;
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
      const raw = union(same.raw, f.raw, (r) => r);
      if (raw) same.raw = raw;
      if (JSON.stringify(same) !== before) same.at = at;
    }

    for (const table of ['texts', 'stories', 'questions', 'narratives'] as const) {
      for (const row of Object.values(incoming[table])) {
        if (t[table][row.id]) continue;
        const copy = structuredClone(row);
        if ('people' in copy) copy.people = copy.people.map(to);
        if ('docId' in copy) {
          copy.docId = to(copy.docId);
          copy.id = `${copy.docId}.${copy.file}.${copy.page}`;
          if (t.texts[copy.id]) continue;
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
