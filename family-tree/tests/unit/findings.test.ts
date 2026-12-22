import { describe, expect, it } from 'vitest';
import { checkReading } from '../../src/ai/read';
import { acceptFinding, applyName, doubtSettled, effectOf, isFact, likelyPeople, matchPeople, nameNews, tieOf } from '../../src/docs/findings';
import type { Doc, Finding, Tree } from '../../src/model/types';
import { family, person, threeGenerations } from './helpers';

const finding = (id: string, person_: string, more: Partial<Finding> = {}): Finding => ({ id, person: person_, type: 'named', sure: true, ...more });
function withDoc(t: Tree, findings: Finding[], people: string[] = []): Doc {
  return (t.docs.d = { id: 'd', title: 'Baptism of Anna', kind: 'baptism', files: [], people, findings, added: '2026-01-01T00:00:00.000Z' });
}

describe('matching names in a record to people', () => {
  it('finds a child entered by given names only', () => {
    const t = threeGenerations();
    t.people.mom.names[0].given = 'Anna Marie';
    expect(likelyPeople(t, 'Anna Marie')[0]).toBe('mom');
    expect(likelyPeople(t, 'Anna Sofie')).toEqual([]);
  });

  it('finds a mother under her maiden name through her child', () => {
    const t = threeGenerations();
    const doc = withDoc(t, [
      finding('1', 'Anna Hale', { type: 'birth', date: '1952' }),
      finding('2', 'Viktor Moss', { relation: 'father of Anna' }),
      finding('3', 'Selma Lindqvist', { relation: 'mother of Anna' }),
      finding('4', 'Olga Lindqvist', { relation: 'mother of Selma' }),
    ]);
    expect(matchPeople(t, doc)).toEqual({ 'anna hale': 'mom', 'viktor moss': 'mf', 'selma lindqvist': 'mm', 'olga lindqvist': undefined });
    // Someone's own choice wins, and an emptied one stays empty.
    expect(matchPeople(t, doc, { 'selma lindqvist': 'fm', 'viktor moss': '' })).toMatchObject({ 'selma lindqvist': 'fm', 'viktor moss': '' });
  });

  it("doesn't pick a relative with a different first name", () => {
    const t = threeGenerations();
    const doc = withDoc(t, [finding('1', 'Anna Hale', { type: 'birth' }), finding('3', 'Greta Lindqvist', { relation: 'mother of Anna' })]);
    expect(matchPeople(t, doc)['greta lindqvist']).toBeUndefined();
  });

  it('reads how a record ties people together', () => {
    expect(tieOf('mother of Anna')).toEqual({ rel: 'mother', name: 'Anna' });
    expect(tieOf('legitimate son of Viktor')).toEqual({ rel: 'child', name: 'Viktor' });
    expect(tieOf('late husband of Selma')).toEqual({ rel: 'partner', name: 'Selma' });
    expect(tieOf('grandmother of Anna')).toBeUndefined();
    expect(tieOf('wife of Viktor Moss')).toEqual({ rel: 'partner', name: 'Viktor Moss' });
    expect(tieOf('godfather')).toBeUndefined();
  });
});

describe('what a record says about a name', () => {
  it('offers a maiden name, and notices one it backs up', () => {
    const t = threeGenerations();
    const news = nameNews(t.people.mm, 'Selma Lindqvist')!;
    expect(news).toEqual({ kind: 'new', name: { given: 'Selma', surname: 'Lindqvist', kind: 'birth' }, likely: true });
    applyName(t, 'd', 'mm', news, false);
    expect(t.people.mm.names[1]).toEqual({ given: 'Selma', surname: 'Lindqvist', kind: 'birth', unsure: true, cites: [{ docId: 'd' }] });
    const again = nameNews(t.people.mm, 'Selma Lindqvist')!;
    expect(again.kind).toBe('backs');
    applyName(t, 'd2', 'mm', again, true);
    expect(t.people.mm.names[1]).toEqual({ given: 'Selma', surname: 'Lindqvist', kind: 'birth', cites: [{ docId: 'd' }, { docId: 'd2' }] });
    expect(nameNews(t.people.mm, 'Selma Lindqvist')).toBeUndefined();
  });

  it('offers a fuller first name and treats a small difference as a spelling', () => {
    const t = threeGenerations();
    person(t, 'larry', 'Larry/Hale', 'M');
    expect(nameNews(t.people.larry, 'Lawrence Allen Hale')).toMatchObject({ kind: 'new', name: { given: 'Lawrence Allen', kind: 'birth' }, likely: true });
    expect(nameNews(t.people.larry, 'L. Hale')).toBeUndefined();
    expect(nameNews(t.people.fm, 'Karin Halle')).toMatchObject({ kind: 'new', name: { surname: 'Halle', kind: 'other' }, likely: false });
    expect(nameNews(t.people.dad, 'Peter')).toBeUndefined();
  });
});

describe('adding what was found', () => {
  it('adds someone only named, without a made-up fact', () => {
    const t = threeGenerations();
    const doc = withDoc(t, [finding('1', 'Olga Lindqvist', { relation: 'mother of Selma' })]);
    const id = acceptFinding(t, 'd', '1', 'new')!;
    expect(t.people[id]).toMatchObject({ names: [{ given: 'Olga', surname: 'Lindqvist' }], events: [] });
    expect(doc.people).toEqual([id]);
    expect(doc.findings![0]).toMatchObject({ done: 'added', personId: id });
  });

  it('settles a parent link that was in doubt', () => {
    const t = threeGenerations();
    expect(doubtSettled(t, tieOf('father of Anna'), 'mf', 'mom')).toEqual({ child: 'mom', parent: 'mf' });
    expect(doubtSettled(t, tieOf('daughter of Viktor'), 'mom', 'mf')).toEqual({ child: 'mom', parent: 'mf' });
    expect(doubtSettled(t, tieOf('mother of Anna'), 'mm', 'mom')).toBeUndefined();
    expect(doubtSettled(t, tieOf('wife of Viktor'), 'mm', 'mf')).toBeUndefined();
  });

  it('says whether a fact is new, already there, or different', () => {
    const t = threeGenerations();
    const birth = finding('1', 'Anna Hale', { type: 'birth', date: '2 SEP 1952' });
    const doc = withDoc(t, [birth]);
    if (!isFact(birth)) throw new Error('a birth is a fact');
    expect(effectOf(t, doc, birth, 'mom')).toEqual({ kind: 'backs' });
    expect(effectOf(t, doc, { ...birth, date: '1949' }, 'mom')).toEqual({ kind: 'differs', from: '1952' });
    expect(effectOf(t, doc, { ...birth, type: 'baptism' }, 'mom')).toEqual({ kind: 'new' });
    acceptFinding(t, 'd', '1', 'mom');
    const e = t.people.mom.events.filter((x) => x.type === 'birth');
    expect(e).toHaveLength(1);
    expect(e[0].date?.a).toEqual({ y: 1952, m: 9, d: 2 });
    expect(e[0].cites).toEqual([{ docId: 'd' }]);
  });

  it('puts a wedding on the couple', () => {
    const t = threeGenerations();
    family(t, 'f9', ['me']);
    withDoc(t, [finding('1', 'Peter Hale', { type: 'marriage', date: '1974' })]);
    acceptFinding(t, 'd', '1', 'dad');
    expect(t.families.f1.events).toMatchObject([{ type: 'marriage', cites: [{ docId: 'd' }] }]);
    expect(t.people.dad.events.some((e) => e.type === 'marriage')).toBe(false);
  });
});

describe('checking what Claude sends back', () => {
  it('keeps good findings and drops malformed ones', () => {
    const r = checkReading({
      original: ' Text ', english: 5, kind: 'spaceship', findings: [
        { person: 'Anna', type: 'named', relation: 'mother of Peter', sure: true },
        { person: 'Anna', type: 'abduction' }, { type: 'birth' }, null, 'x',
        { person: 'Peter', type: 'birth', date: '1900', place: '', sure: 'no' },
      ],
    });
    expect(r).toMatchObject({ original: 'Text', english: '', kind: 'other' });
    expect(r.findings.map((f) => [f.person, f.type, f.sure])).toEqual([['Anna', 'named', true], ['Peter', 'birth', true]]);
    expect(r.findings[1]).not.toHaveProperty('place');
    expect(() => checkReading({ original: '' })).toThrow('no writing');
    expect(() => checkReading('nonsense')).toThrow('garbled');
  });
});
