import { compareEvents, allEvents, ancestorDepths, birthLike, deathLike, eventsOf, indexOf, livingState, placeName, type Line } from '../model/kinship';
import { formatDate, yearFraction, yearOf, yearsBetween } from '../model/dates';
import { DOC_KINDS } from '../model/events';
import { happened } from '../model/phrases';
import type { DateValue, DocKind, EventType, ID, Tree } from '../model/types';
import { countLine } from '../theme';
import { chooser, type Who } from './who';

export type What = 'all' | 'birth' | 'marriage' | 'death' | 'move' | 'work' | 'story';

export const WHAT: Record<What, string> = {
  all: 'Every event', birth: 'Births', marriage: 'Marriages', death: 'Deaths', move: 'Homes and moves', work: 'Work and service', story: 'Stories and letters',
};
export const TYPES: Record<Exclude<What, 'all' | 'story'>, EventType[]> = {
  birth: ['birth', 'christening', 'baptism', 'adoption'],
  marriage: ['engagement', 'banns', 'license', 'marriage', 'separation', 'divorce', 'annulment'],
  death: ['death', 'burial', 'cremation', 'will', 'probate'],
  move: ['emigration', 'immigration', 'naturalization', 'residence', 'census', 'property'],
  work: ['occupation', 'military', 'education', 'graduation', 'retirement'],
};
/** Documents that are events themselves. Certificates only repeat the event they record. */
const TELLING: DocKind[] = ['letter', 'photo', 'newspaper', 'interview'];

/** Wars, migrations and hard times that shaped where families went. */
export const WORLD: [from: number, to: number | undefined, text: string][] = [
  [1608, undefined, 'Québec is founded'],
  [1618, 1648, "Thirty Years' War"],
  [1620, undefined, 'The Mayflower reaches Plymouth'],
  [1775, 1783, 'American Revolutionary War'],
  [1789, undefined, 'The French Revolution begins'],
  [1803, 1815, 'Napoleonic Wars'],
  [1845, 1852, 'Great Famine in Ireland'],
  [1861, 1865, 'American Civil War'],
  [1862, undefined, 'The Homestead Act opens western land to settlers'],
  [1869, undefined, 'The first railroad across the United States is finished'],
  [1892, undefined, 'Ellis Island opens'],
  [1914, 1918, 'First World War'],
  [1918, 1920, 'Influenza pandemic'],
  [1924, undefined, 'The United States sharply limits immigration'],
  [1929, 1939, 'Great Depression'],
  [1939, 1945, 'Second World War'],
  [1950, 1953, 'Korean War'],
  [1955, 1975, 'Vietnam War'],
  [1969, undefined, 'First people on the Moon'],
  [1989, undefined, 'The Berlin Wall falls'],
  [2020, undefined, 'COVID-19 is declared a pandemic'],
];
/** The ones wide enough and few enough to shade behind everyone's lives. */
export const WARS: [from: number, to: number, name: string][] = [
  [1775, 1783, 'Revolutionary War'], [1861, 1865, 'Civil War'], [1914, 1918, 'WWI'], [1939, 1945, 'WWII'],
];

export interface Row {
  key: string;
  type: 'event' | 'story' | 'doc' | 'world';
  year?: number;
  when: string;
  people: ID[];
  /** Follows the names, or stands alone when nobody is named. */
  what: string;
  place?: string;
  /** A detail the wording leaves out, such as a ship or who told a story. */
  rest?: string;
  /** The one person it's about, whose relation to you is worth saying. */
  about?: ID;
  line?: Line;
  unsure?: boolean;
  sourced?: boolean;
  doc?: ID;
}

export function timelineRows(tree: Tree, who: Who, what: What, world: boolean): { dated: Row[]; undated: Row[] } {
  const wanted = chooser(tree, who);
  const { lineOf } = indexOf(tree);
  type Keyed = { row: Row; date?: DateValue; type: EventType };
  const found: Keyed[] = [];
  const types = what === 'all' || what === 'story' ? undefined : new Set(TYPES[what]);
  if (what !== 'story') {
    for (const { event: e, people, familyId } of allEvents(tree)) {
      if (types && !types.has(e.type)) continue;
      if (!people.length || !people.some(wanted)) continue;
      const { words, label, rest } = happened(e);
      const place = placeName(tree, e.placeId);
      const born = people.length === 1 && !familyId && (e.type === 'death' || e.type === 'immigration' || e.type === 'emigration') ? birthLike(tree.people[people[0]])?.date : undefined;
      const age = born && yearsBetween(born, e.date);
      const aged = age && age.years > 0 && age.years < 115 ? `, at ${age.exact ? '' : 'about '}${age.years}` : '';
      found.push({
        date: e.date, type: e.type,
        row: {
          key: `${familyId ?? people[0]}${e.id}`, type: 'event', when: formatDate(e.date, 'short'), people,
          what: `${words ?? `: ${label}`}${aged}`,
          ...(place && { place: e.type === 'emigration' ? `from ${place}` : place }), ...(rest && { rest }), ...(people.length === 1 && { about: people[0] }),
          line: lineOf.get(people.find((p) => typeof lineOf.get(p) === 'number') ?? people[0]),
          ...(e.unsure && { unsure: true }), ...(e.cites?.length && { sourced: true }),
          ...(yearOf(e.date) !== undefined && { year: yearOf(e.date)! }),
        },
      });
    }
  }
  if (what === 'all' || what === 'story') {
    for (const s of Object.values(tree.stories)) {
      const people = s.people.filter((p) => tree.people[p]);
      if (who !== 'all' && !people.some(wanted)) continue;
      found.push({ date: s.date, type: 'other', row: {
        key: s.id, type: 'story', when: formatDate(s.date, 'short'), people, what: s.title, place: placeName(tree, s.placeId), rest: s.teller ? `told by ${s.teller}` : 'story',
        ...(people[0] && { line: lineOf.get(people[0]) }), ...(yearOf(s.date) !== undefined && { year: yearOf(s.date)! }),
      } });
    }
    for (const d of Object.values(tree.docs)) {
      const people = d.people.filter((p) => tree.people[p]);
      if (!TELLING.includes(d.kind) || !d.date || (who !== 'all' && !people.some(wanted))) continue;
      found.push({ date: d.date, type: 'other', row: {
        key: d.id, type: 'doc', doc: d.id, when: formatDate(d.date, 'short'), people, what: d.title, place: placeName(tree, d.placeId), rest: DOC_KINDS[d.kind].toLowerCase(),
        ...(people[0] && { line: lineOf.get(people[0]) }), ...(yearOf(d.date) !== undefined && { year: yearOf(d.date)! }),
      } });
    }
  }
  found.sort((a, b) => compareEvents({ event: { id: '', type: a.type, date: a.date }, people: [] }, { event: { id: '', type: b.type, date: b.date }, people: [] }));
  const family = found.filter((f) => f.row.year !== undefined).map((f) => f.row);
  const undated = found.filter((f) => f.row.year === undefined).map((f) => f.row);
  if (!world || !family.length) return { dated: family, undated };

  // World events go in only while the family's own story is running.
  const first = family[0].year!, last = Math.max(family.at(-1)!.year!, first);
  const dated: Row[] = [];
  const outside = WORLD.filter(([from, to]) => (to ?? from) >= first && from <= last);
  let n = 0;
  const place = (until: number) => {
    while (n < outside.length && outside[n][0] <= until) {
      const [from, to, text] = outside[n++];
      dated.push({ key: `w${from}${text}`, type: 'world', year: Math.max(from, first), when: to ? `${from}–${to}` : String(from), people: [], what: text });
    }
  };
  for (const row of family) {
    place(row.year!);
    dated.push(row);
  }
  place(Infinity);
  return { dated, undated };
}

export const decadeOf = (year: number): number => Math.floor(year / 10) * 10;

/** Family events per decade and line, with the empty decades in between. */
export function decades(rows: Row[]): { decade: number; parts: number[]; total: number }[] {
  const years = rows.filter((r) => r.type !== 'world').map((r) => r.year!);
  if (!years.length) return [];
  const [from, to] = [decadeOf(Math.min(...years)), decadeOf(Math.max(...years))];
  const out = Array.from({ length: (to - from) / 10 + 1 }, (_, i) => ({ decade: from + i * 10, parts: [0, 0, 0, 0, 0, 0], total: 0 }));
  for (const r of rows) {
    if (r.type === 'world') continue;
    const d = out[(decadeOf(r.year!) - from) / 10];
    countLine(d.parts, r.line);
    d.total++;
  }
  return out;
}

export interface Life {
  id: ID;
  from: number;
  to: number;
  /** The start or end is only the first or last thing recorded. */
  openStart: boolean;
  openEnd: boolean;
  line?: Line;
  /** Generations above the starting person, for direct ancestors. */
  depth?: number;
}

/** Everyone who can be drawn as a bar in time, grouped by line with the closest generations first. */
export function lives(tree: Tree, who: Who, now: number): { groups: { line?: number; people: Life[] }[]; undated: ID[] } {
  const wanted = chooser(tree, who);
  const { lineOf } = indexOf(tree);
  const depth = ancestorDepths(tree, tree.meta.tree.rootId!);
  const groups = new Map<number, Life[]>();
  const undated: ID[] = [];
  for (const p of Object.values(tree.people)) {
    if (!wanted(p.id)) continue;
    const born = yearFraction(birthLike(p)?.date), died = yearFraction(deathLike(p)?.date);
    const between = eventsOf(tree, p.id).map(({ event }) => yearFraction(event.date)).filter((y): y is number => y !== undefined);
    if (born === undefined && died === undefined && !between.length) {
      undated.push(p.id);
      continue;
    }
    // Someone who may still be living gets a bar that fades out instead of an end.
    const living = livingState(p), alive = living === 'yes';
    const from = born ?? Math.min(...between), to = died ?? (living === 'no' ? Math.max(...between) : now);
    const line = lineOf.get(p.id);
    const life: Life = {
      id: p.id, from: Math.min(from, to), to: Math.max(from, to), openStart: born === undefined, openEnd: died === undefined && !alive,
      line, ...(depth.has(p.id) && { depth: depth.get(p.id)! }),
    };
    const key = typeof line === 'number' ? line : -1;
    groups.set(key, [...(groups.get(key) ?? []), life]);
  }
  const order = [...groups].sort((a, b) => a[0] - b[0]);
  return {
    groups: order.map(([line, people]) => ({ ...(line >= 0 && { line }), people: people.sort((a, b) => b.from - a.from) })),
    undated,
  };
}
