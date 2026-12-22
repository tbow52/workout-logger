import { dateDetail, datesAgree } from './dates';
import { fold, words } from './names';
import type { Citation, EventType, ID, LifeEvent } from './types';

/** Things that happen to a person once. */
export const ONCE = new Set<EventType>(['birth', 'death', 'burial', 'cremation']);

export const citeKey = (c: Citation) => `${c.docId}|${c.page ?? ''}`;
export const union = <T>(a: T[] | undefined, b: T[] | undefined, key: (x: T) => string): T[] | undefined => {
  if (!b?.length) return a;
  const seen = new Set((a ?? []).map(key));
  return [...(a ?? []), ...b.filter((x) => !seen.has(key(x)) && seen.add(key(x)))];
};

type PlaceText = (id: ID | undefined) => string;

/** Joins two versions of one event into the first, or returns false when they describe different things. */
export function joinEvent(old: LifeEvent, e: LifeEvent, placeText: PlaceText): boolean {
  if (old.type !== e.type || fold(old.label ?? '') !== fold(e.label ?? '')) return false;
  if (!datesAgree(old.date, e.date)) return false;
  const [pa, pb] = [words(placeText(old.placeId)), words(placeText(e.placeId))];
  const samePlace = !pa.length || !pb.length || pa[0] === pb[0] || pb.every((w) => pa.includes(w)) || pa.every((w) => pb.includes(w));
  if (!samePlace) return false;
  if (!ONCE.has(e.type) && e.type !== 'marriage') {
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
}

/**
 * Adds an event to a list. When something that happens only once is already there with other details,
 * both versions stay and the new one is marked unsure. Returns the one it disagrees with.
 */
export function addEvent(list: LifeEvent[], e: LifeEvent, placeText: PlaceText): { joined: boolean; rival?: LifeEvent } {
  if (list.some((old) => joinEvent(old, e, placeText))) return { joined: true };
  const rival = ONCE.has(e.type) ? list.find((old) => old.type === e.type) : undefined;
  list.push(rival ? { ...e, unsure: true } : e);
  return { joined: false, ...(rival && { rival }) };
}
