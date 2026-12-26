import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { exportGedcom } from '../../src/gedcom/export';
import { importGedcom } from '../../src/gedcom/import';
import { findMatches, mergeTrees, type Match } from '../../src/gedcom/merge';
import { decodeGedcom } from '../../src/gedcom/text';
import { formatDate } from '../../src/model/dates';
import { birthOf, livingState, parentsOf, placeName } from '../../src/model/kinship';
import { birthName, displayName } from '../../src/model/names';
import type { Tree } from '../../src/model/types';
import { familyTree } from '../../src/sample/family';
import { mergePeople } from '../../src/store/actions';
import { threeGenerations } from './helpers';

const bytes = (s: string) => new TextEncoder().encode(s);
const file = (n: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${n}`, import.meta.url)));
const find = (t: Tree, name: string) => {
  const p = Object.values(t.people).find((x) => displayName(x) === name);
  if (!p) throw new Error(`${name} not found among ${Object.values(t.people).map(displayName).join(', ')}`);
  return p;
};

describe('reading a typical export', () => {
  const { tree, report } = importGedcom(file('ancestry-style.ged'));
  it('reads people, names and links', () => {
    expect(Object.keys(tree.people)).toHaveLength(8);
    expect(tree.meta.tree.title).toBe('Hale Family Tree');
    const peter = find(tree, 'Peter James Hale');
    expect(displayName(tree.people[parentsOf(tree, peter.id).father!.id])).toBe('Lars Erik Hale');
    expect(find(tree, 'Viktor Moss Jr.').names[0]).toMatchObject({ nick: 'Vic', suffix: 'Jr.' });
    expect(find(tree, 'Karin Marie Lind').names[1]).toMatchObject({ given: 'Karin', surname: 'Hale', kind: 'married' });
    expect(find(tree, 'Selma').names[0].surname).toBeUndefined();
  });
  it('reads dates, places and what happened', () => {
    const lars = find(tree, 'Lars Erik Hale');
    expect(formatDate(birthOf(lars)?.date)).toBe('between 1919 and 1921');
    expect(placeName(tree, birthOf(lars)?.placeId)).toBe('Småland, Sweden');
    expect(livingState(lars)).toBe('no');
    expect(lars.events.find((e) => e.type === 'military')).toMatchObject({ detail: 'WWII, U.S. Army' });
    expect(lars.notes?.[0].text).toBe('He never spoke about the war, but kept a box of letters in the barn until 1980.\nSecond line with an @ sign.');
    expect(find(tree, 'Viktor Moss Jr.').events[0]).toMatchObject({ type: 'immigration' });
  });
  it('keeps adoption and step links apart from birth', () => {
    const ida = find(tree, 'Ida Hale');
    expect(parentsOf(tree, ida.id).father?.kind).toBe('adopted');
    expect(parentsOf(tree, find(tree, 'Anna Moss').id).mother?.kind).toBe('birth');
  });
  it('turns sources and media into documents linked to people', () => {
    const census = Object.values(tree.docs).find((d) => d.kind === 'census')!;
    expect(census).toMatchObject({ author: 'National Archives', repository: 'Ancestry.com' });
    expect(birthOf(find(tree, 'Peter James Hale'))?.cites?.[0]).toMatchObject({ docId: census.id, quality: 2 });
    expect(report.missing).toEqual(['Lars_Hale_1943.jpg']);
    const lars = find(tree, 'Lars Erik Hale');
    expect(tree.docs[lars.portrait!]).toMatchObject({ title: 'Lars in uniform', kind: 'photo', people: [lars.id] });
  });
  it('leaves out Social Security numbers, says so, and keeps what it cannot show', () => {
    expect(JSON.stringify(tree)).not.toContain('123-45-6789');
    expect(report.notes.join(' ')).toMatch(/1 Social Security number left out/);
    expect(report.notes.join(' ')).toMatch(/1 temple ordinance kept/);
    expect(report.notes.join(' ')).toMatch(/1 link pointed to records that aren't in the file/);
    expect(find(tree, 'Karin Marie Lind').raw).toEqual(['1 _WEIRD something only this program knows', '2 DATE 1930']);
  });
  it('writes a file that reads back the same', () => {
    const text = exportGedcom(tree);
    expect(text.split('\r\n').every((l) => bytes(l).length <= 255)).toBe(true);
    const again = importGedcom(bytes(text)).tree;
    const shape = (t: Tree) => Object.values(t.people).map((p) => ({
      name: displayName(p), names: p.names.length, sex: p.sex, raw: p.raw, notes: p.notes?.map((n) => n.text),
      father: displayName(t.people[parentsOf(t, p.id).father?.id ?? '']), kind: parentsOf(t, p.id).father?.kind,
      events: p.events.map((e) => [e.type, e.label, formatDate(e.date), placeName(t, e.placeId), e.detail, e.cites?.map((c) => [t.docs[c.docId].title, c.page, c.quality])]),
    }));
    expect(shape(again)).toEqual(shape(tree));
    expect(Object.values(again.docs).find((d) => d.kind === 'census')).toMatchObject({ author: 'National Archives', repository: 'Ancestry.com' });
  });
});

const ged = (...lines: string[]) => bytes(['0 HEAD', '1 CHAR UTF-8', ...lines, '0 TRLR'].join('\n'));
/** A family with links and details in the places programs like to put them. All made up. */
const odd = () => ged(
  '0 @I7@ INDI', '1 NAME Josef /Lind/', '1 SEX M', '1 FAMS @F9@',
  '0 @I3@ INDI', '1 NAME Karin /Moss/', '1 ALIA Kari /Moss/', '1 ALIA @I8@', '1 SEX F', '1 FAMS @F9@',
  '1 ASSO @I8@', '2 RELA Godmother', '1 _FRIEND @I7@', '2 DATE 1930', '1 _ENEMY @I99@', '2 DATE 1930', '1 _TAG @T1@', '2 DATE 1930',
  '1 _SCAN @O1@', '1 _LONG ' + 'word '.repeat(60) + 'end',
  '0 @I8@ INDI', '1 NAME Selma /Hale/', '1 SEX F', '1 DEAT', '2 DATE 1950', '2 AGE 43y 2m', '2 CAUS Pneumonia', '1 BURI', '2 ADDR Oak Hill Cemetery',
  '0 @I9@ INDI', '1 NAME Ida /Lind/', '1 FAMC @F9@', '2 SOUR @S4@', '1 SLGC', '2 FAMC @F9@',
  '1 BAPM', '2 ASSO @I8@', '3 ROLE GODP', '2 RELI Lutheran', '1 EVEN tall, blue eyes', '2 TYPE Description', '1 EVEN won the raffle',
  '0 @F9@ FAM', '1 HUSB @I7@', '1 WIFE @I3@', '1 CHIL @I9@', '1 MARR', '2 TYPE Civil', '2 HUSB', '3 AGE 25', '2 WIFE', '3 AGE 22y', '2 SOUR @S4@',
  '0 @S4@ SOUR', '1 TITL Ledger 12', '1 _KIND church', '1 DATA', '2 EVEN BIRT', '3 DATE FROM 1842 TO 1866', '3 PLAC Lund, Sweden', '1 TEXT Josef Lind, son of', '2 CONT nobody known',
  '0 @S5@ SOUR', '1 TITL Tape', '1 DATA', '2 AGNC County archive', '2 EVEN DEAT', '3 DATE FROM 1900 TO 1910',
  '0 @T1@ _TAGS', '1 NAME DNA match', '0 @O1@ OBJE', '1 FILE a/b/scan.jpg', '1 TITL A scan',
);
const back = (t: Tree) => importGedcom(bytes(exportGedcom(t))).tree;

describe('details other programs write', () => {
  const { tree, report } = importGedcom(odd());
  const again = back(tree);
  const named = (t: Tree, id: string) => displayName(t.people[id]);
  /** Kept lines with every link written as the name it leads to, so two trees can be compared. */
  const lines = (t: Tree, name: string) => find(t, name).raw?.map((l) => l.replace(/@\{(.+)\}@/, (_, id: string) => `<${t.people[id] ? named(t, id) : t.families[id]?.partners.map((p) => named(t, p)).join('+') ?? '?'}>`));

  it('keeps links in lines it cannot show, whatever numbers an export gives them', () => {
    const karin = lines(tree, 'Karin Moss')!;
    expect(karin).toContain('1 ALIA <Selma Hale>');
    expect(karin.slice(karin.indexOf('1 ASSO <Selma Hale>'), 5)).toEqual(['1 ASSO <Selma Hale>', '2 RELA Godmother', '1 _FRIEND <Josef Lind>', '2 DATE 1930']);
    expect(lines(tree, 'Ida Lind')).toEqual(['1 SLGC', '2 FAMC <Josef Lind+Karin Moss>']);
    for (const n of ['Karin Moss', 'Ida Lind']) expect(lines(again, n)).toEqual(lines(tree, n));
    expect(exportGedcom(tree)).not.toMatch(/@\{|@I99@|@T1@/);
  });
  it('writes out the records a kept line pointed to when they have no place here', () => {
    const karin = lines(tree, 'Karin Moss')!;
    expect(karin).toContain('1 _TAG DNA match');
    expect(karin.join('\n')).toContain('1 _SCAN\n2 FILE a/b/scan.jpg\n2 TITL A scan');
    expect(karin.join('\n')).not.toContain('_ENEMY');
    expect(report.notes.join(' ')).toMatch(/details this app has no place for are kept/);
    expect(exportGedcom(tree).split('\r\n').every((l) => l.length <= 255)).toBe(true);
  });
  it('drops a kept link, and what hangs from it, once the person is gone', () => {
    const t = structuredClone(tree);
    delete t.people[find(t, 'Selma Hale').id];
    const text = exportGedcom(t);
    expect(text).not.toMatch(/ASSO|RELA|ALIA/);
    expect(text).toContain('_FRIEND');
  });
  it('reads an alias as another name', () => {
    for (const t of [tree, again]) expect(find(t, 'Karin Moss').names.map((n) => [n.given, n.surname, n.kind])).toEqual([['Karin', 'Moss', undefined], ['Kari', 'Moss', 'aka']]);
  });
  it('keeps what kind of wedding it was, ages, and who stood beside them', () => {
    for (const t of [tree, again]) {
      const wed = Object.values(t.families)[0].events[0];
      expect(wed).toMatchObject({ type: 'marriage', detail: 'Civil', note: "Husband's age: 25 years\nWife's age: 22 years" });
      const selma = find(t, 'Selma Hale').events;
      expect(selma[0]).toMatchObject({ detail: 'Pneumonia', note: 'Age given: 43 years, 2 months' });
      expect(selma[1]).toMatchObject({ detail: 'Oak Hill Cemetery' });
      const ida = find(t, 'Ida Lind').events;
      expect(ida[0].note).toBe('Religion: Lutheran\nGodparent: Selma Hale');
      expect(ida[1]).toMatchObject({ label: 'Description', detail: 'tall, blue eyes' });
      expect(ida[2]).toMatchObject({ label: 'won the raffle' });
      expect(find(t, 'Karin Moss').notes?.map((n) => n.text)).toEqual(['Godmother: Selma Hale']);
    }
    expect(importGedcom(ged('0 @I1@ INDI', '1 NAME A /B/', '1 FAMS @F1@', '0 @F1@ FAM', '1 HUSB @I1@', '1 MARR', '2 TYPE Marriage', '2 DATE 1900')).tree.families).toSatisfy((f: Tree['families']) => !Object.values(f)[0].events[0].detail);
  });
  it('gives a wedding written on a person to the couple, once, unless there were two', () => {
    const wed = ['1 MARR', '2 DATE 8Nov 1872', '2 PLAC Oakby'];
    const couple = (...more: string[]) => importGedcom(ged('0 @I1@ INDI', '1 NAME A /B/', '1 SEX M', ...wed, '1 FAMS @F1@', ...more,
      '0 @I2@ INDI', '1 NAME C /D/', '1 SEX F', ...wed, '1 FAMS @F1@', '0 @F1@ FAM', '1 HUSB @I1@', '1 WIFE @I2@', '0 @F2@ FAM', '1 HUSB @I1@')).tree;
    const once = couple(), a = find(once, 'A B');
    expect(Object.values(once.families)[0].events).toHaveLength(1);
    expect(Object.values(once.families)[0].events[0]).toMatchObject({ type: 'marriage', date: { a: { y: 1872, m: 11, d: 8 } } });
    expect(a.raw).toBeUndefined();
    const twice = couple('1 FAMS @F2@');
    expect(find(twice, 'A B').raw?.[0]).toBe('1 MARR');
    expect(Object.values(twice.families).map((f) => f.events.length)).toEqual([1, 0]);
  });
  it('keeps the kind, years, place and words of a source, and which parents it proves', () => {
    for (const t of [tree, again]) {
      const doc = Object.values(t.docs).find((d) => d.title === 'Ledger 12')!;
      expect(doc.kind).toBe('church');
      expect(formatDate(doc.date)).toBe('from 1842 to 1866');
      expect(placeName(t, doc.placeId)).toBe('Lund, Sweden');
      expect(Object.values(t.texts).map((x) => [x.docId, x.original])).toEqual([[doc.id, 'Josef Lind, son of\nnobody known']]);
      expect(Object.values(t.families)[0].children[0].cites?.map((c) => c.docId)).toEqual([doc.id]);
      const tape = Object.values(t.docs).find((d) => d.title === 'Tape')!;
      expect([formatDate(tape.date), tape.raw]).toEqual(['from 1900 to 1910', ['1 DATA', '2 AGNC County archive', '2 EVEN DEAT', '3 DATE FROM 1900 TO 1910']]);
    }
  });
});

describe('what an export from here brings back', () => {
  const t = threeGenerations();
  const scan = (name: string) => ({ key: name, name, type: 'image/jpeg', size: 1 });
  t.docs.photo = { id: 'photo', title: 'Summer', kind: 'photo', files: [scan('summer.jpg')], people: ['dad', 'mom'], added: '' };
  t.docs.face = { id: 'face', title: 'Peter', kind: 'photo', files: [scan('peter.jpg')], people: ['dad'], added: '' };
  t.docs.letter = { id: 'letter', title: 'Letter', kind: 'letter', files: [scan('l1.png'), scan('l2.png')], people: ['ff', 'fm'], added: '', date: { a: { y: 1942 } } };
  t.docs.cert = { id: 'cert', title: 'Certificate', kind: 'birth', files: [], people: ['dad'], added: '' };
  t.people.dad.portrait = 'face';
  t.people.dad.events[0].cites = [{ docId: 'cert' }];
  t.texts.letterx0x1 = { id: 'letterx0x1', docId: 'letter', file: 0, page: 1, original: 'Kära Karin', english: 'Dear Karin', by: 'claude', at: '' };
  t.texts.letterx1x1 = { id: 'letterx1x1', docId: 'letter', file: 1, page: 1, original: 'Din Lars', english: 'Your Lars', by: 'claude', at: '' };
  t.stories.s = { id: 's', title: 'The barn', text: 'It burned twice.', people: ['ff'], teller: 'Peter', added: '' };
  t.narratives.ff = { id: 'ff', text: 'Lars farmed.', by: 'you', basis: '', at: '' };

  it('pictures, records and words stay with the right people, once', () => {
    const r = back(t);
    expect(Object.values(r.docs).map((d) => [d.title, d.kind, d.people.map((p) => displayName(r.people[p])).sort(), d.missing]).sort()).toEqual([
      ['Certificate', 'birth', ['Peter Hale'], undefined],
      ['Letter', 'letter', ['Karin Hale', 'Lars Hale'], ['l1.png', 'l2.png']],
      ['Peter', 'photo', ['Peter Hale'], ['peter.jpg']],
      ['Summer', 'photo', ['Anna Hale', 'Peter Hale'], ['summer.jpg']],
    ]);
    expect(r.docs[find(r, 'Peter Hale').portrait!].title).toBe('Peter');
    expect(find(r, 'Peter Hale').cites).toBeUndefined();
    expect(Object.values(r.texts)).toMatchObject([{ original: 'Kära Karin\n\nDin Lars', english: 'Dear Karin\n\nYour Lars' }]);
    expect(find(r, 'Lars Hale').notes?.map((n) => n.text)).toEqual(['The barn (told by Peter)\nIt burned twice.', 'Life story\nLars farmed.']);
  });
  it('adding it to the tree it came from adds nothing', () => {
    const r = back(t);
    const m = mergeTrees(t, r, findMatches(t, r));
    expect(m.added).toEqual({ people: 0, families: 0, docs: 0, places: 0 });
    expect(m.conflicts).toEqual([]);
    expect(m.tree.texts).toEqual(t.texts);
    // Not even when only the second page had been read.
    const half = { ...t, texts: { letterx1x1: t.texts.letterx1x1 } };
    expect(mergeTrees(half, r, findMatches(half, r)).tree.texts).toEqual(half.texts);
    expect(m.tree.people.ff.notes).toBeUndefined();
    expect(m.tree.docs.photo.files).toEqual(t.docs.photo.files);
  });
});

describe('versions and encodings', () => {
  it('reads GEDCOM 7', () => {
    const { tree, report } = importGedcom(file('version7.ged'));
    const p = find(tree, 'Aino Virtanen');
    expect(report.version).toBe('7.0');
    expect(formatDate(birthOf(p)?.date)).toBe('February 3, 1700 (Julian calendar)');
    expect(p.notes?.[0].text).toBe('A shared note\nwith two lines');
    expect(p.refs?.[0].value).toBe('KWCJ-XYZ');
  });
  const sample = (char: string) => `0 HEAD\n1 CHAR ${char}\n0 @I1@ INDI\n1 NAME František /Dvořák/\n0 TRLR\n`;
  it('reads ANSEL, where the accent comes before its letter', () => {
    const map: Record<string, number[]> = { š: [0xe9, 0x73], ř: [0xe9, 0x72], á: [0xe2, 0x61] };
    const ansel = new Uint8Array([...sample('ANSEL')].flatMap((c) => map[c] ?? [c.charCodeAt(0)]));
    expect(decodeGedcom(ansel).encoding).toBe('ANSEL');
    expect(find(importGedcom(ansel).tree, 'František Dvořák')).toBeTruthy();
  });
  it('reads UTF-16 and Windows files', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, ...[...sample('UNICODE')].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
    expect(find(importGedcom(utf16).tree, 'František Dvořák')).toBeTruthy();
    const win = new Uint8Array([...'0 HEAD\n1 CHAR ANSI\n0 @I1@ INDI\n1 NAME J\u00fcrgen /M\u00fcller/\n0 TRLR'].map((c) => c.charCodeAt(0)));
    expect(find(importGedcom(win).tree, 'Jürgen Müller')).toBeTruthy();
  });
  it('refuses files that are not GEDCOM', () => {
    expect(() => importGedcom(bytes('name,born\nAnna,1950'))).toThrow(/GEDCOM/);
  });
});

describe('adding a file to an existing tree', () => {
  const base = threeGenerations();
  base.people.fm.names.push({ given: 'Karin', surname: 'Lind', kind: 'birth', unsure: true });
  const { tree: incoming } = importGedcom(file('ancestry-style.ged'));
  const matches = findMatches(base, incoming);
  const pair = (id: string) => matches.find((m) => m.to === id);

  it('recognizes the people already there, by nickname, married name or family', () => {
    expect(matches.filter((m) => m.likely).map((m) => m.to).sort()).toEqual(['dad', 'ff', 'fm', 'me', 'mf', 'mm', 'mom'].sort());
    expect(pair('mom')?.why.join(' ')).toMatch(/same partner|same birth/);
  });

  const merged = mergeTrees(base, incoming, matches);
  it('fills gaps without duplicates and keeps what the family wrote', () => {
    expect(merged.added.people).toBe(1);
    expect(Object.keys(merged.tree.people)).toHaveLength(8);
    expect(Object.keys(merged.tree.families)).toHaveLength(3);
    const dad = merged.tree.people.dad;
    expect(formatDate(birthOf(dad)?.date)).toBe('June 4, 1950');
    expect(displayName(dad)).toBe('Peter James Hale');
    expect(merged.tree.people.ff.events.filter((e) => e.type === 'birth')).toHaveLength(1);
  });
  it('confirms an unsure birth name when the file cites a record for it', () => {
    expect(birthName(merged.tree.people.fm)).toMatchObject({ given: 'Karin Marie', surname: 'Lind' });
    expect(birthName(merged.tree.people.fm)?.unsure).toBeUndefined();
  });
  it('keeps doubt about a parent until there is proof', () => {
    expect(parentsOf(merged.tree, 'mom').father).toMatchObject({ id: 'mf', unsure: true });
  });
  it('adding the same file again changes nothing', () => {
    const again = importGedcom(file('ancestry-style.ged')).tree;
    const second = mergeTrees(merged.tree, again, findMatches(merged.tree, again).filter((m) => m.likely));
    expect(second.added).toEqual({ people: 0, families: 0, docs: 0, places: 0 });
    expect(second.conflicts).toEqual([]);
    const counts = (t: Tree) => Object.values(t.people).map((p) => [p.id, p.events.length, p.names.length, p.notes?.length]);
    expect(counts(second.tree)).toEqual(counts(merged.tree));
  });
  it('keeps both versions when dates disagree', () => {
    const t = threeGenerations();
    t.people.dad.events[0].date = { a: { y: 1951, m: 6, d: 4 } };
    const r = mergeTrees(t, incoming, findMatches(t, incoming));
    expect(r.conflicts).toEqual([{ personId: 'dad', text: 'Birth: the tree says June 4, 1951, the file says June 4, 1950, Clarkson, Colfax, Nebraska, USA' }]);
    expect(r.tree.people.dad.events.filter((e) => e.type === 'birth').map((e) => !!e.unsure)).toEqual([false, true]);
  });
  it('moves links in kept lines to the people they now mean', () => {
    const once = importGedcom(odd()).tree;
    const twice = importGedcom(odd()).tree;
    const r = mergeTrees(once, twice, findMatches(once, twice).filter((m) => m.likely));
    expect(r.added.people).toBe(0);
    for (const id of Object.keys(once.people)) expect(r.tree.people[id].raw).toEqual(once.people[id].raw);
    // A sub-line that two records share is kept for both.
    expect(find(r.tree, 'Karin Moss').raw?.filter((l) => l === '2 DATE 1930')).toHaveLength(2);
    const joined = structuredClone(once);
    const extra = structuredClone(find(once, 'Selma Hale'));
    joined.people.dup = { ...extra, id: 'dup' };
    mergePeople(joined, extra.id, 'dup');
    expect(exportGedcom(joined)).toContain('2 RELA Godmother');
    expect(JSON.stringify(joined)).not.toContain(extra.id);
  });
  it('finds people without a surname, or without any name, through their family', () => {
    const file = () => ged(
      '0 @I1@ INDI', '1 NAME Josef /Lind/', '1 SEX M', '1 FAMS @F1@', '1 FAMS @F2@', '0 @I2@ INDI', '1 NAME Karin //', '1 SEX F', '1 FAMS @F1@',
      '0 @I3@ INDI', '1 NAME Unknown /Unknown/', '1 SEX F', '1 FAMS @F2@', '0 @I4@ INDI', '1 NAME Ida /Lind/', '1 SEX F', '1 FAMC @F2@',
      '0 @F1@ FAM', '1 HUSB @I1@', '1 WIFE @I2@', '0 @F2@ FAM', '1 HUSB @I1@', '1 WIFE @I3@', '1 CHIL @I4@',
      // Enough others that the tree no longer counts as small.
      ...Array.from({ length: 220 }, (_, i) => [`0 @X${i}@ INDI`, `1 NAME Person${i} /Other${i}/`]).flat(),
    );
    const once = importGedcom(file()).tree, twice = importGedcom(file()).tree;
    const found = findMatches(once, twice);
    // The filler people share a name and nothing else, so they are offered but not ticked.
    const filler = (m: Match) => displayName(once.people[m.to]).startsWith('Person');
    expect(found.filter(filler).every((m) => !m.likely)).toBe(true);
    expect(found.filter((m) => !filler(m)).map((m) => [displayName(once.people[m.to]), m.likely]).sort()).toEqual([['Ida Lind', true], ['Josef Lind', true], ['Karin', true], ['Name not known', true]]);
    expect(mergeTrees(once, twice, found).added.people).toBe(0);
    expect(found.find((m) => displayName(once.people[m.to]) === 'Name not known')?.why).toEqual(['neither has a name yet']);
  });
  it('matches a whole tree against its own export quickly', () => {
    const t = familyTree();
    const again = importGedcom(bytes(exportGedcom(t))).tree;
    const start = performance.now();
    const m = findMatches(t, again);
    expect(performance.now() - start).toBeLessThan(3000);
    expect(m.filter((x) => !x.likely || displayName(t.people[x.to]) !== displayName(again.people[x.from]))).toEqual([]);
    const r = mergeTrees(t, again, m);
    expect(r).toMatchObject({ added: { people: 0, families: 0, docs: 0, places: 0 }, updated: 0, conflicts: [] });
  });
  it('keeps two pictures with the same title apart', () => {
    const photo = (f: string) => importGedcom(ged('0 @I1@ INDI', '1 NAME Peter /Hale/', '1 OBJE', '2 FILE ' + f, '2 TITL Wedding')).tree;
    const one = mergeTrees(base, photo('a.jpg'), []).tree;
    expect(mergeTrees(one, photo('b.jpg'), []).added.docs).toBe(1);
    expect(mergeTrees(one, photo('a.jpg'), []).added.docs).toBe(0);
  });
  it('does not merge strangers who only share a surname', () => {
    const other = importGedcom(bytes('0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Peter /Hale/\n1 SEX M\n1 BIRT\n2 DATE 1802\n0 @I2@ INDI\n1 NAME Olga /Hale/\n1 SEX F\n0 TRLR\n')).tree;
    expect(findMatches(base, other)).toEqual([]);
  });
});
