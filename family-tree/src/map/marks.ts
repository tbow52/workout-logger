import { allEvents, compareEvents, eventsOf, indexOf, livingState, birthLike, deathLike, type Line } from '../model/kinship';
import { today, yearOf } from '../model/dates';
import type { EventType, ID, Tree } from '../model/types';
import { countLine } from '../theme';
import { toMap } from './world';

/** A place with the people who belong on it. */
export interface Spot {
  id: ID;
  x: number;
  y: number;
  people: Set<ID>;
}
/** One mark on the map: a place, or several that would overlap at this zoom. */
export interface Mark {
  x: number;
  y: number;
  /** Radius in pixels. */
  r: number;
  spots: Spot[];
  people: Set<ID>;
  /** People by line, as in `countLine`. */
  parts: number[];
}
export interface Stop {
  place: ID;
  x: number;
  y: number;
  type: EventType;
  year?: number;
}
export interface Journey {
  id: ID;
  line?: Line;
  /** The first and last year they were alive, as far as the records say. */
  from: number;
  to: number;
  stops: Stop[];
}
export interface Flow {
  a: Mark;
  b: Mark;
  /** Index into the counts by line. */
  part: number;
  n: number;
}

/** Every located place, by what happened there. */
export function spotsOf(tree: Tree, wanted: (id: ID) => boolean, types?: EventType[]): Spot[] {
  const spots = new Map<ID, Spot>();
  for (const { event: e, people } of allEvents(tree)) {
    if (types && !types.includes(e.type)) continue;
    for (const p of people) if (wanted(p)) add(tree, spots, e.placeId, p);
  }
  return [...spots.values()];
}

function add(tree: Tree, spots: Map<ID, Spot>, placeId: ID | undefined, person: ID): void {
  const place = placeId ? tree.places[placeId] : undefined;
  if (!place || place.lat === undefined || place.lon === undefined) return;
  let s = spots.get(place.id);
  if (!s) {
    const [x, y] = toMap(place.lat, place.lon);
    spots.set(place.id, (s = { id: place.id, x, y, people: new Set() }));
  }
  s.people.add(person);
}

/** The places someone is recorded in, in order, without repeats in a row. */
export function stopsOf(tree: Tree, id: ID): Stop[] {
  const out: Stop[] = [];
  for (const { event: e } of eventsOf(tree, id).slice().sort(compareEvents)) {
    const place = e.placeId ? tree.places[e.placeId] : undefined;
    if (!place || place.lat === undefined || place.lon === undefined) continue;
    const last = out.at(-1);
    if (last?.place === place.id) continue;
    const [x, y] = toMap(place.lat, place.lon);
    out.push({ place: place.id, x, y, type: e.type, ...(yearOf(e.date) !== undefined && { year: yearOf(e.date)! }) });
  }
  return out;
}

export function journeys(tree: Tree): Journey[] {
  const { lineOf } = indexOf(tree);
  const now = yearOf(today())!;
  const out: Journey[] = [];
  for (const p of Object.values(tree.people)) {
    const stops = stopsOf(tree, p.id);
    if (!stops.length) continue;
    const years = eventsOf(tree, p.id).map(({ event }) => yearOf(event.date)).filter((y): y is number => y !== undefined);
    const born = yearOf(birthLike(p)?.date), died = yearOf(deathLike(p)?.date);
    if (!years.length) continue;
    out.push({
      id: p.id, line: lineOf.get(p.id), stops,
      from: born ?? Math.min(...years), to: died ?? (livingState(p) === 'no' ? Math.max(...years) : now),
    });
  }
  return out;
}

/** Where everyone alive in a year was last recorded by then. */
export function spotsIn(tree: Tree, all: Journey[], year: number, wanted: (id: ID) => boolean): Spot[] {
  const spots = new Map<ID, Spot>();
  for (const j of all) {
    if (year < j.from || year > j.to || !wanted(j.id)) continue;
    let here: Stop | undefined;
    for (const s of j.stops) if (s.year !== undefined && s.year <= year) here = s;
    if (here) add(tree, spots, here.place, j.id);
  }
  return [...spots.values()];
}

export const radius = (people: number): number => (people < 2 ? 7 : Math.min(32, 10.5 + 1.8 * Math.sqrt(people)));

/** Joins places whose marks would overlap at this zoom. The mark stays on the place with the most people. */
export function gather(tree: Tree, spots: Spot[], k: number): Mark[] {
  const { lineOf } = indexOf(tree);
  const marks: Mark[] = [];
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) * k;
  for (const s of [...spots].sort((a, b) => b.people.size - a.people.size || (a.id < b.id ? -1 : 1))) {
    const r = radius(s.people.size);
    let into: Mark | undefined, closest = Infinity;
    for (const m of marks) {
      const d = near(m, s);
      if (d < (m.r + r) * 0.86 && d < closest) [into, closest] = [m, d];
    }
    if (into) join(into, [s]);
    else marks.push({ x: s.x, y: s.y, r, spots: [s], people: new Set(s.people), parts: [] });
  }
  // Marks grow as places join them, so some may touch now.
  for (let i = 0; i < marks.length; i++) {
    for (let j = i + 1; j < marks.length; j++) {
      if (near(marks[i], marks[j]) >= (marks[i].r + marks[j].r) * 0.85) continue;
      const [big, small] = marks[i].people.size >= marks[j].people.size ? [marks[i], marks[j]] : [marks[j], marks[i]];
      join(big, small.spots);
      marks[i] = big;
      marks.splice(j, 1);
      i = -1;
      break;
    }
  }
  for (const m of marks) {
    m.parts = [0, 0, 0, 0, 0, 0];
    for (const p of m.people) countLine(m.parts, lineOf.get(p));
  }
  return marks;
}
function join(m: Mark, spots: Spot[]): void {
  for (const s of spots) {
    m.spots.push(s);
    for (const p of s.people) m.people.add(p);
  }
  m.r = radius(m.people.size);
}

/** People's moves between the marks in view, counted by line. */
export function flows(all: Journey[], marks: Mark[], wanted: (id: ID) => boolean, during?: [from: number, to: number]): Flow[] {
  const markOf = new Map<ID, Mark>();
  for (const m of marks) for (const s of m.spots) markOf.set(s.id, m);
  const order = new Map(marks.map((m, i) => [m, i]));
  const out = new Map<string, Flow>();
  for (const j of all) {
    if (!wanted(j.id)) continue;
    const part = typeof j.line === 'number' ? j.line : j.line === undefined ? 4 : 5;
    for (let i = 1; i < j.stops.length; i++) {
      const year = j.stops[i].year;
      if (during && (year === undefined || year < during[0] || year > during[1])) continue;
      const a = markOf.get(j.stops[i - 1].place), b = markOf.get(j.stops[i].place);
      if (!a || !b || a === b) continue;
      const key = `${order.get(a)}>${order.get(b)}>${part}`;
      const f = out.get(key);
      if (f) f.n++;
      else out.set(key, { a, b, part, n: 1 });
    }
  }
  return [...out.values()].sort((a, b) => b.n - a.n);
}
