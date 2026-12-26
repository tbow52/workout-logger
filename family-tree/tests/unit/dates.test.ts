import { describe, expect, it } from 'vitest';
import { dateKey, datesAgree, formatDate, gedcomDate, parseDate, yearLabel, yearsBetween } from '../../src/model/dates';

const show = (s: string) => formatDate(parseDate(s));

describe('reading dates', () => {
  it.each([
    ['12 MAR 1845', 'March 12, 1845'],
    ['March 12, 1845', 'March 12, 1845'],
    ['Mar. 12th, 1845', 'March 12, 1845'],
    ['12th of March 1845', 'March 12, 1845'],
    ['3/12/1845', 'March 12, 1845'],
    ['23/12/1845', 'December 23, 1845'],
    ['12.3.1845', 'March 12, 1845'],
    ['1845-03-12', 'March 12, 1845'],
    ['12. März 1845', 'March 12, 1845'],
    ['4 Jänner 1801', 'January 4, 1801'],
    ['9 Févr 1811', 'February 9, 1811'],
    ['3 août 1817', 'August 3, 1817'],
    ['1er janvier 1860', 'January 1, 1860'],
    ['4Mar 1871', 'March 4, 1871'],
    ['abt 8Nov1872', 'about November 8, 1872'],
    ['9 7ber 1788', 'September 9, 1788'],
    ['24 Xber 1790', 'December 24, 1790'],
    ['March 1845', 'March 1845'],
    ['1845', '1845'],
    ['abt 1845', 'about 1845'],
    ['c1845', 'about 1845'],
    ['ca. 1845', 'about 1845'],
    ['1845?', 'about 1845'],
    ['BEF 1900', 'before 1900'],
    ['AFT 2 FEB 1900', 'after February 2, 1900'],
    ['BET 1880 AND 1885', 'between 1880 and 1885'],
    ['1880-1885', 'between 1880 and 1885'],
    ['1880s', 'between 1880 and 1889'],
    ['FROM 1914 TO 1918', 'from 1914 to 1918'],
    ['11 FEB 1699/00', 'February 11, 1699/00'],
    ['@#DJULIAN@ 5 OCT 1582', 'October 5, 1582 (Julian calendar)'],
    ['JULIAN 29 FEB 1700', 'February 29, 1700 (Julian calendar)'],
    ['spring 1850', 'spring 1850'],
    ['(during the war)', 'during the war'],
    ['44 B.C.', undefined],
  ])('%s', (input, out) => {
    if (out === undefined) expect(parseDate(input)).toBeTruthy();
    else expect(show(input)).toBe(out);
  });

  it('keeps impossible dates as words instead of inventing one', () => {
    expect(parseDate('30 FEB 1850')).toEqual({ a: { y: 1850 }, text: '30 FEB 1850' });
    expect(parseDate('31/31/1850')?.text).toBe('31/31/1850');
    expect(parseDate('')).toBeUndefined();
    expect(parseDate('unknown')).toEqual({ text: 'unknown' });
  });

  it('keeps foreign calendars readable and roughly in order', () => {
    const h = parseDate('@#DHEBREW@ 13 CSH 5650')!;
    expect(h.text).toContain('Hebrew calendar');
    expect(h.a?.y).toBe(1890);
    expect(parseDate('@#DFRENCH R@ 11 NIVO 6')?.a?.y).toBe(1797);
  });
});

describe('ordering and comparing', () => {
  it('sorts from vague to exact in a sensible order', () => {
    const list = ['AFT 1900', '1899', 'BEF 1900', '1 JAN 1900', '31 DEC 1900', 'BET 1880 AND 1884'];
    const sorted = [...list].sort((a, b) => dateKey(parseDate(a))! - dateKey(parseDate(b))!);
    expect(sorted).toEqual(['BET 1880 AND 1884', '1899', 'BEF 1900', '1 JAN 1900', '31 DEC 1900', 'AFT 1900']);
    expect(dateKey(parseDate('unknown'))).toBeUndefined();
  });

  it('knows which dates can describe the same event', () => {
    expect(datesAgree(parseDate('1845'), parseDate('12 MAR 1845'))).toBe(true);
    expect(datesAgree(parseDate('ABT 1843'), parseDate('12 MAR 1845'))).toBe(true);
    expect(datesAgree(parseDate('1843'), parseDate('12 MAR 1845'))).toBe(false);
    expect(datesAgree(parseDate('12 MAR 1845'), parseDate('13 MAR 1845'))).toBe(false);
  });

  it('counts age by the day when it can', () => {
    expect(yearsBetween(parseDate('12 MAR 1845'), parseDate('11 MAR 1900'))).toEqual({ years: 54, exact: true });
    expect(yearsBetween(parseDate('12 MAR 1845'), parseDate('12 MAR 1900'))).toEqual({ years: 55, exact: true });
    expect(yearsBetween(parseDate('1845'), parseDate('1900'))).toEqual({ years: 55, exact: false });
  });
});

it('writes GEDCOM dates that read back the same', () => {
  for (const s of [
    '12 MAR 1845', 'MAR 1845', '1845', 'ABT 1845', 'CAL 1845', 'EST 1845', 'BEF 1900', 'AFT 1900',
    'BET 1880 AND 1885', 'FROM 1914 TO 1918', 'FROM 1914', 'TO 1918', '11 FEB 1699/00',
    '@#DJULIAN@ 5 OCT 1582', '(during the war)', 'INT 1850 (spring 1850)',
  ]) {
    const once = parseDate(s)!;
    expect(gedcomDate(once)).toBe(s);
    expect(gedcomDate(parseDate(gedcomDate(once))!)).toBe(s);
  }
  expect(yearLabel(parseDate('BET 1880 AND 1885'))).toBe('c. 1883');
});
