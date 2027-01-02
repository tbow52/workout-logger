import { describe, expect, it } from 'vitest';
import { composeLife, composeLine, factSheet } from '../../src/narrative/compose';
import { findIssues } from '../../src/model/checks';
import { parseDate } from '../../src/model/dates';
import { emptyTree } from '../../src/model/types';
import { family, person, threeGenerations } from './helpers';

const at = (t: ReturnType<typeof emptyTree>, id: string, name: string) => void (t.places[id] = { id, name });

describe('life stories from facts', () => {
  it('says nothing that was not recorded', () => {
    const t = threeGenerations();
    expect(composeLife(t, 'me')).toEqual(['Robin Hale is the child of Peter Hale and Anna Hale.']);
    expect(composeLife(t, 'mf')[0]).toBe("Viktor Moss's birth isn't recorded yet.");
  });
  it('says which links are not certain', () => {
    const text = composeLife(threeGenerations(), 'mom').join(' ');
    expect(text).toContain("Viktor Moss may be Anna's father, but that isn't confirmed yet.");
    expect(text).not.toContain('to Selma Moss and Viktor Moss');
  });
  it('never states a doubtful parent as fact, whoever the story is about', () => {
    const t = threeGenerations();
    expect(composeLife(t, 'mf').join(' ')).toBe("Viktor Moss's birth isn't recorded yet. Viktor may be the father of Anna, but that isn't confirmed yet.");
    expect(composeLife(t, 'mm').join(' ')).toContain("Selma had one known child, Anna. Viktor Moss may be the father of Anna, but that isn't confirmed yet.");
    person(t, 'aunt', 'Greta/Moss', 'F');
    t.families.f3.children.push({ id: 'aunt' });
    expect(composeLife({ ...t }, 'mm').join(' ')).toContain('Selma and Viktor Moss had one known child, Greta. Selma also had one known child, Anna. Viktor Moss may be');
    expect(factSheet(t, 'mf')).toContain('Child: Anna Hale, 1952 [NOT CONFIRMED]');
  });
  it('never passes a surname off as a first name', () => {
    const t = threeGenerations();
    person(t, 'baby', '/Hale', 'M');
    t.families.f2.children.push({ id: 'baby' });
    expect(composeLife(t, 'dad').join(' ')).toContain("Peter's known sibling is someone whose first name isn't known.");
    person(t, 'aunt', 'Greta/Hale', 'F');
    t.families.f2.children.push({ id: 'aunt' });
    expect(composeLife(t, 'dad').join(' ')).toContain("Peter's known siblings are Greta and one whose first name isn't known.");
    expect(composeLife(t, 'ff').join(' ')).toContain("had three known children, Peter, Greta and one whose first name isn't known.");
  });
  it('joins a birth and baptism, and names a place once', () => {
    const t = emptyTree();
    at(t, 'p1', 'Sundby, Norway');
    at(t, 'p2', 'Quebec, Canada');
    const p = person(t, 'a', 'Kari/Moen', 'F', { birth: '11 Mar 1842', baptism: '12 Mar 1842', immigration: '1864', death: '6 Apr 1892' });
    p.events[0].placeId = p.events[1].placeId = 'p1';
    p.events[2].placeId = p.events[3].placeId = 'p2';
    p.events[2].detail = 'By way of Skien';
    expect(composeLife(t, 'a')).toEqual([
      'Kari Moen was born on March 11, 1842 in Sundby, Norway, and baptized there the next day.',
      'Kari arrived in Quebec, Canada in 1864, at about 22 (by way of Skien).',
      'Kari died there on April 6, 1892, at 50.',
    ]);
  });
  it('reads well when a date only says before, and when the death says where rather than why', () => {
    const t = emptyTree();
    const a = person(t, 'a', 'Ada/Moe', 'F', { birth: '19 Jun 1833', death: '23 Dec 1887' });
    person(t, 'b', 'Bo/Lie', 'M');
    family(t, 'f', ['a', 'b'], []);
    t.families.f.events.push({ id: 'w', type: 'marriage', date: parseDate('before 4 Apr 1857') });
    const died = a.events.find((e) => e.type === 'death')!;
    died.detail = 'In the hospital, of heart disease';
    const text = composeLife(t, 'a').join(' ');
    expect(text).toContain('Ada married Bo Lie before April 4, 1857.');
    expect(text).toContain('at 54, in the hospital, of heart disease.');
    died.detail = 'Influenza';
    expect(composeLife(t, 'a').join(' ')).toContain('at 54, of influenza.');
  });
  it('gathers censuses in one place into a sentence', () => {
    const t = emptyTree();
    at(t, 'p1', 'Lowell, Massachusetts');
    const p = person(t, 'a', 'Ada/Moe', 'F', { birth: '1870' });
    for (const y of [1900, 1910, 1920]) p.events.push({ id: `r${y}`, type: 'census', date: parseDate(String(y)), placeId: 'p1' });
    expect(composeLife(t, 'a').join(' ')).toContain('Ada lived in Lowell, Massachusetts between 1900 and 1920.');
  });
  it('sums up a line', () => {
    const [lead, , gap] = composeLine(threeGenerations(), 'dad');
    expect(lead).toBe('Two ancestors of Peter Hale are known, over one generation. The earliest with a date is Lars Hale, born in 1920.');
    expect(gap ?? '').toBe('');
    expect(composeLine(threeGenerations(), 'mom')[0]).toBe('Two ancestors of Anna Hale are known, over one generation. One of them rests on a parent link nobody has confirmed.');
  });
});

describe('facts that contradict each other', () => {
  it('finds impossible dates and nothing else', () => {
    const t = emptyTree();
    person(t, 'mum', 'Ada/Moe', 'F', { birth: '1800', death: '1830' });
    person(t, 'dad', 'Bo/Moe', 'M', { birth: '1795', death: '3 May 1834' });
    person(t, 'c1', 'Carl/Moe', 'M', { birth: '1825' });
    person(t, 'c2', 'Dora/Moe', 'F', { birth: 'about 1834' });
    person(t, 'c3', 'Else/Moe', 'F', { birth: '1840' });
    person(t, 'odd', 'Finn/Moe', 'M', { birth: '1900', death: '1890' });
    family(t, 'f', ['dad', 'mum'], ['c1', 'c2', 'c3']);
    expect(findIssues(t).map((i) => i.text).sort()).toEqual([
      'Else was born after Ada Moe died.', 'Else was born after Bo Moe died.', 'Finn Moe died before being born.',
    ]);
  });
  it('notices someone listed as their own ancestor', () => {
    const t = threeGenerations();
    family(t, 'bad', ['me'], ['ff']);
    expect(findIssues(t).some((i) => /own ancestor/.test(i.text))).toBe(true);
  });
  it('leaves adopted children and unsure ages alone', () => {
    const t = emptyTree();
    person(t, 'mum', 'Ada/Moe', 'F', { birth: '1800' });
    person(t, 'kid', 'Bo/Moe', 'M', { birth: '1805' });
    family(t, 'f', ['mum'], [{ id: 'kid', kinds: { mum: 'adopted' } }]);
    expect(findIssues(t)).toEqual([]);
  });
});
