import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { exportGedcom } from '../../src/gedcom/export';
import { importGedcom } from '../../src/gedcom/import';
import { findMatches, mergeTrees } from '../../src/gedcom/merge';
import { decodeGedcom } from '../../src/gedcom/text';
import { formatDate } from '../../src/model/dates';
import { birthOf, livingState, parentsOf, placeName } from '../../src/model/kinship';
import { birthName, displayName } from '../../src/model/names';
import type { Tree } from '../../src/model/types';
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
  it('does not merge strangers who only share a surname', () => {
    const other = importGedcom(bytes('0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Peter /Hale/\n1 SEX M\n1 BIRT\n2 DATE 1802\n0 @I2@ INDI\n1 NAME Olga /Hale/\n1 SEX F\n0 TRLR\n')).tree;
    expect(findMatches(base, other)).toEqual([]);
  });
});
