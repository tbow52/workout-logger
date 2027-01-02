import type { DatePoint, DateQualifier, DateValue } from './types';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const GED_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/**
 * Month names as they turn up in records. Includes German and French, and the old church-book shorthand
 * that counts from March: 7ber is September, 10ber or Xber is December.
 */
const MONTH_WORDS: Record<string, number> = {
  januar: 1, janner: 1, jaenner: 1, februar: 2, feber: 2, marz: 3, maerz: 3, mrz: 3, mai: 5,
  juni: 6, juli: 7, sept: 9, okt: 10, oktober: 10, dez: 12, dezember: 12,
  janvier: 1, janv: 1, fevrier: 2, fevr: 2, fev: 2, mars: 3, avril: 4, avr: 4, juin: 6, juillet: 7, juil: 7, aout: 8,
  septembre: 9, octobre: 10, novembre: 11, decembre: 12,
  '7ber': 9, '8ber': 10, '9ber': 11, '10ber': 12, xber: 12,
};
MONTHS.forEach((m, i) => {
  MONTH_WORDS[m.toLowerCase()] = i + 1;
  MONTH_WORDS[SHORT[i].toLowerCase()] = i + 1;
});

const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const monthOf = (word: string): number | undefined =>
  MONTH_WORDS[strip(word).toLowerCase().replace(/\.$/, '')];

const isLeap = (y: number, julian?: boolean) =>
  julian ? y % 4 === 0 : (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

function validPoint(p: DatePoint): boolean {
  if (!Number.isInteger(p.y) || p.y < 1 || p.y > 2200) return false;
  if (p.m !== undefined && (p.m < 1 || p.m > 12)) return false;
  if (p.d !== undefined) {
    if (p.m === undefined || p.d < 1) return false;
    // Before 1753 a record may follow the Julian calendar, which had 29 February in 1700.
    const leap = isLeap(p.y, p.julian || p.y < 1753);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][p.m - 1];
    if (p.d > days) return false;
  }
  return true;
}

const point = (y: number, m?: number, d?: number, more?: Partial<DatePoint>): DatePoint | undefined => {
  const p: DatePoint = { y, ...(m !== undefined && { m }), ...(d !== undefined && { d }), ...more };
  return validPoint(p) ? p : undefined;
};

/** Reads one day, month or year. Numeric dates with slashes are read the American way. */
function parsePoint(input: string): DatePoint | undefined {
  let s = input.trim().replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!s) return undefined;
  const more: Partial<DatePoint> = {};
  if (/\bB\.?\s?C\.?(E\.?)?$/i.test(s)) {
    more.bce = true;
    s = s.replace(/\s*B\.?\s?C\.?(E\.?)?$/i, '');
  }
  let m: RegExpMatchArray | null;
  // Ancestry can lose the space in "4 Mar 1871".
  if ((m = s.match(/^(\d{1,2})(\p{L}{3,}\.?) ?(\d{3,4}\b.*)$/u)) && monthOf(m[2])) s = `${m[1]} ${m[2]} ${m[3]}`;

  if ((m = s.match(/^(\d{3,4})\/(\d{2}|\d{4})$/))) {
    const y = +m[1];
    const alt = m[2].length === 4 ? +m[2] : Math.floor((y + 1) / 100) * 100 + +m[2];
    return alt === y + 1 ? point(y, undefined, undefined, { ...more, alt }) : undefined;
  }
  if ((m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/))) return point(+m[1], +m[2], m[3] ? +m[3] : undefined, more);
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
    return +m[1] > 12 ? point(+m[3], +m[2], +m[1], more) : point(+m[3], +m[1], +m[2], more);
  }
  if ((m = s.match(/^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})$/))) return point(+m[3], +m[2], +m[1], more);
  if ((m = s.match(/^(\d{1,2})\/(\d{4})$/))) return point(+m[2], +m[1], undefined, more);
  if ((m = s.match(/^\d{3,4}$/))) return point(+s, undefined, undefined, more);

  // 12 March 1845 · 12. März 1845 · 12th of March 1845 · 12 MAR 1699/00
  if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th|er|\.)? (?:of )?([\p{L}\d]+\.?) (\d{3,4})(?:\/(\d{2}))?$/iu))) {
    const mo = monthOf(m[2]);
    if (mo) return withDual(+m[3], mo, +m[1], m[4], more);
  }
  // March 12 1845 · Mar. 12th 1845
  if ((m = s.match(/^(\p{L}+\.?) (\d{1,2})(?:st|nd|rd|th)? (\d{3,4})(?:\/(\d{2}))?$/iu))) {
    const mo = monthOf(m[1]);
    if (mo) return withDual(+m[3], mo, +m[2], m[4], more);
  }
  // March 1845
  if ((m = s.match(/^([\p{L}\d]+\.?) (?:of )?(\d{3,4})(?:\/(\d{2}))?$/iu))) {
    const mo = monthOf(m[1]);
    if (mo) return withDual(+m[2], mo, undefined, m[3], more);
  }
  return undefined;
}

function withDual(y: number, mo: number, d: number | undefined, dual: string | undefined, more: Partial<DatePoint>) {
  if (!dual) return point(y, mo, d, more);
  const alt = Math.floor((y + 1) / 100) * 100 + +dual;
  return alt === y + 1 ? point(y, mo, d, { ...more, alt }) : point(y, mo, d, more);
}

const PREFIXES: [RegExp, DateQualifier][] = [
  [/^(?:about|abt\.?|around|circa|ca\.?|c\.|c(?=\d)|approx(?:imately|\.)?|roughly|~|um) ?/i, 'about'],
  [/^(?:calculated|calc?\.?) /i, 'calculated'],
  [/^(?:estimated|est\.?) /i, 'estimated'],
  [/^(?:before|bef\.?|by|until|prior to|vor) /i, 'before'],
  [/^(?:after|aft\.?|since|nach) /i, 'after'],
];

/** Reads a date as people type it, or as GEDCOM writes it. Never throws and never loses the text. */
export function parseDate(input: string | undefined | null): DateValue | undefined {
  const raw = (input ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return undefined;

  let s = raw;
  let julian = false;
  const cal = s.match(/@#D([A-Z ]+)@ ?/i) ?? s.match(/\b(JULIAN|GREGORIAN|HEBREW|FRENCH_R) /);
  if (cal) {
    const name = cal[1].toUpperCase();
    if (name === 'HEBREW' || name.startsWith('FRENCH')) return foreignCalendar(raw, name);
    julian = name === 'JULIAN';
    s = s.replace(/@#D[A-Z ]+@ ?/gi, '').replace(/\b(JULIAN|GREGORIAN) /g, '');
  }
  const read = (part: string): DatePoint | undefined => {
    const p = parsePoint(part);
    return p && julian ? { ...p, julian: true } : p;
  };

  let m: RegExpMatchArray | null;
  if ((m = s.match(/^INT (.+?) ?\((.*)\)$/i))) {
    const a = read(m[1]);
    if (a) return { q: 'about', a, text: m[2] || raw };
  }
  if ((m = s.match(/^(?:between|bet\.?|btw\.?) (.+?) (?:and|&|-|–) (.+)$/i))) {
    const a = read(m[1]), b = read(m[2]);
    if (a && b) return { q: 'between', a, b };
  }
  if ((m = s.match(/^from (.+?) (?:to|until|-|–) (.+)$/i))) {
    const a = read(m[1]), b = read(m[2]);
    if (a && b) return { q: 'span', a, b };
  }
  if ((m = s.match(/^from (.+)$/i))) {
    const a = read(m[1]);
    if (a) return { q: 'from', a };
  }
  if ((m = s.match(/^to (.+)$/i))) {
    const a = read(m[1]);
    if (a) return { q: 'to', a };
  }
  if ((m = s.match(/^(?:the )?(\d{3})0'?s$/i))) {
    const y = +m[1] * 10;
    return { q: 'between', a: { y }, b: { y: y + 9 } };
  }
  if ((m = s.match(/^(\d{4}) ?[-–] ?(\d{4})$/))) {
    const a = read(m[1]), b = read(m[2]);
    if (a && b && b.y >= a.y) return { q: 'between', a, b };
  }
  for (const [re, q] of PREFIXES) {
    if (re.test(s)) {
      const a = read(s.replace(re, ''));
      if (a) return { q, a };
    }
  }
  if (/\?$/.test(s)) {
    const a = read(s.replace(/\s*\?+$/, ''));
    if (a) return { q: 'about', a };
  }
  const a = read(s);
  if (a) return { a };

  // Not a date we can fully read, such as "spring 1850". Keep the words and sort by the year.
  const text = s.replace(/^\((.*)\)$/, '$1');
  const year = text.match(/(?<!\d)(1[0-9]{3}|20[0-9]{2})(?!\d)/);
  return year ? { a: { y: +year[1] }, text } : { text };
}

/** Hebrew and French Republican years are converted roughly, only so the event sorts near its time. */
function foreignCalendar(raw: string, name: string): DateValue {
  const words = raw.replace(/@#D[A-Z ]+@ ?/gi, '').replace(/\b(HEBREW|FRENCH_R) /g, '').trim();
  const hebrew = name === 'HEBREW';
  const text = `${words} (${hebrew ? 'Hebrew' : 'French Republican'} calendar)`;
  const y = +(words.match(/(\d+)\s*$/)?.[1] ?? NaN);
  if (!y) return { text };
  return { q: 'about', a: { y: hebrew ? y - 3760 : y + 1791 }, text };
}

const num = (p: DatePoint): number =>
  (p.bce ? -p.y : p.y) * 372 + ((p.m ?? 7) - 1) * 31 + (p.d ?? (p.m ? 15 : 1));

/** A number that puts dates in order. Dates with less detail sort to the middle of their range. */
export function dateKey(d: DateValue | undefined): number | undefined {
  if (!d?.a) return undefined;
  const a = num(d.a);
  if (d.b && d.q === 'between') return (a + num(d.b)) / 2;
  // "Before 1900" comes ahead of January 1, 1900, and "after 1900" follows December 31.
  if (d.q === 'before' || d.q === 'to') return num({ m: 1, d: 1, ...d.a }) - 1;
  if (d.q === 'after') return num({ m: 12, d: 31, ...d.a }) + 1;
  return a;
}

export function yearOf(d: DateValue | undefined): number | undefined {
  if (!d?.a || d.a.bce) return undefined;
  if (d.b && d.q === 'between') return Math.round((d.a.y + d.b.y) / 2);
  return d.a.y;
}

/** Year as a fraction, for placing marks on a time axis. */
export function yearFraction(d: DateValue | undefined): number | undefined {
  const key = dateKey(d);
  return key === undefined ? undefined : key / 372;
}

/** True when the date names one day, month or year without "about" or a range. */
export const isExact = (d: DateValue | undefined): boolean => !!d?.a && !d.q && !d.text;

/** True when the date only says before or after when, so no age can be worked out from it. */
export const isOpenEnded = (d: DateValue | undefined): boolean => d?.q === 'before' || d?.q === 'after' || d?.q === 'to';

function showPoint(p: DatePoint, short: boolean): string {
  const y = `${p.y}${p.alt ? `/${String(p.alt).slice(-2)}` : ''}${p.bce ? ' BCE' : ''}`;
  if (!p.m) return y;
  const mo = short ? SHORT[p.m - 1] : MONTHS[p.m - 1];
  return p.d ? `${mo} ${p.d}, ${y}` : `${mo} ${y}`;
}

export function formatDate(d: DateValue | undefined, style: 'long' | 'short' = 'long'): string {
  if (!d) return '';
  if (d.text) return d.text;
  if (!d.a) return '';
  const short = style === 'short';
  const a = showPoint(d.a, short);
  const b = d.b ? showPoint(d.b, short) : '';
  const cal = d.a.julian && !short ? ' (Julian calendar)' : '';
  switch (d.q) {
    case 'about': return `${short ? 'c. ' : 'about '}${a}${cal}`;
    case 'calculated': return `${short ? 'c. ' : 'about '}${a}${short ? '' : ' (calculated)'}${cal}`;
    case 'estimated': return `${short ? 'c. ' : 'about '}${a}${short ? '' : ' (estimated)'}${cal}`;
    case 'before': return `before ${a}${cal}`;
    case 'after': return `after ${a}${cal}`;
    case 'between': return short ? `${a}–${b}` : `between ${a} and ${b}${cal}`;
    case 'span': return short ? `${a}–${b}` : `from ${a} to ${b}${cal}`;
    case 'from': return `from ${a}${cal}`;
    case 'to': return `until ${a}${cal}`;
    default: return a + cal;
  }
}

/** The date as it reads inside a sentence: "on March 12, 1845", "in 1845", "about 1845". */
export function dateInSentence(d: DateValue | undefined): string {
  if (!d) return '';
  if (d.text || d.q) return formatDate(d);
  return d.a?.d ? `on ${formatDate(d)}` : `in ${formatDate(d)}`;
}

/** The year with its uncertainty, for a lifespan such as "c. 1850–1912". */
export function yearLabel(d: DateValue | undefined): string {
  if (!d?.a) return '';
  const y = `${d.a.y}${d.a.bce ? ' BCE' : ''}`;
  switch (d.q) {
    case 'about': case 'calculated': case 'estimated': return `c. ${y}`;
    case 'before': case 'to': return `before ${y}`;
    case 'after': return `after ${y}`;
    case 'between': return `c. ${yearOf(d)}`;
    default: return d.text ? `c. ${y}` : y;
  }
}

function gedPoint(p: DatePoint): string {
  const y = `${p.y}${p.alt ? `/${String(p.alt).slice(-2)}` : ''}${p.bce ? ' B.C.' : ''}`;
  const day = p.d && p.m ? `${p.d} ` : '';
  const body = `${day}${p.m ? `${GED_MONTHS[p.m - 1]} ` : ''}${y}`;
  return p.julian ? `@#DJULIAN@ ${body}` : body;
}

/** GEDCOM 5.5.1 spelling. Text that isn't a date is written as a phrase. */
export function gedcomDate(d: DateValue): string {
  if (!d.a) return d.text ? `(${d.text})` : '';
  const a = gedPoint(d.a);
  if (d.text) return `INT ${a} (${d.text})`;
  switch (d.q) {
    case 'about': return `ABT ${a}`;
    case 'calculated': return `CAL ${a}`;
    case 'estimated': return `EST ${a}`;
    case 'before': return `BEF ${a}`;
    case 'after': return `AFT ${a}`;
    case 'between': return d.b ? `BET ${a} AND ${gedPoint(d.b)}` : a;
    case 'span': return d.b ? `FROM ${a} TO ${gedPoint(d.b)}` : `FROM ${a}`;
    case 'from': return `FROM ${a}`;
    case 'to': return `TO ${a}`;
    default: return a;
  }
}

/** Whether two dates could describe the same event. Used when matching imported facts. */
export function datesAgree(x: DateValue | undefined, y: DateValue | undefined): boolean {
  if (!x?.a || !y?.a) return true;
  const loose = [x.q, y.q].some((q) => q !== undefined);
  if (loose) return Math.abs((yearOf(x) ?? 0) - (yearOf(y) ?? 0)) <= 5;
  if (x.a.y !== y.a.y) return false;
  if (x.a.m && y.a.m && x.a.m !== y.a.m) return false;
  return !(x.a.d && y.a.d && x.a.d !== y.a.d);
}

/** How much a date says: a full day beats a month, a month beats a year. */
export function dateDetail(d: DateValue | undefined): number {
  if (!d) return 0;
  if (!d.a) return 1;
  return 2 + (d.q || d.text ? 0 : 1) + (d.a.m ? 1 : 0) + (d.a.d ? 1 : 0);
}

/** Whole years between two dates, or undefined when either isn't known well enough. */
export function yearsBetween(from: DateValue | undefined, to: DateValue | undefined): { years: number; exact: boolean } | undefined {
  if (!from?.a || !to?.a || from.a.bce || to.a.bce) return undefined;
  const y1 = yearOf(from)!, y2 = yearOf(to)!;
  const full = isExact(from) && isExact(to) && from.a.m && to.a.m && from.a.d && to.a.d;
  if (full) {
    const early = to.a.m! < from.a.m! || (to.a.m === from.a.m && to.a.d! < from.a.d!);
    return { years: y2 - y1 - (early ? 1 : 0), exact: true };
  }
  return { years: y2 - y1, exact: false };
}

/** Days from one full date to another, or undefined when either lacks its day. */
export function daysBetween(from: DateValue | undefined, to: DateValue | undefined): number | undefined {
  if (!isExact(from) || !isExact(to) || !from?.a?.d || !to?.a?.d || !from.a.m || !to.a.m) return undefined;
  const at = (p: { y: number; m?: number; d?: number }) => Date.UTC(p.y, p.m! - 1, p.d!);
  return Math.round((at(to.a) - at(from.a)) / 86_400_000);
}

/** Today in the viewer's own time zone. */
export function today(): DateValue {
  const t = new Date();
  return { a: { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() } };
}
