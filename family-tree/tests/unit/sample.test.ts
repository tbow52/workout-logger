import { describe, expect, it } from 'vitest';
import { findIssues } from '../../src/model/checks';
import { ancestorDepths, childrenOf, indexOf, partnersOf, relationship } from '../../src/model/kinship';
import { displayName } from '../../src/model/names';
import { familyTree } from '../../src/sample/family';

describe('the sample family', () => {
  const tree = familyTree();
  it('is deep, wide, and the same every time', () => {
    const depth = ancestorDepths(tree, 'a1');
    expect(Math.max(...depth.values())).toBe(12);
    expect(Object.keys(tree.people).length).toBeGreaterThan(900);
    expect(Object.keys(tree.people).length).toBeLessThan(2500);
    expect(JSON.stringify(familyTree())).toBe(JSON.stringify(tree));
  });
  it('holds nothing impossible', () => {
    expect(findIssues(tree).map((i) => i.text)).toEqual([]);
  });
  it("puts nobody in a new country before they came", () => {
    const early: string[] = [];
    for (const p of Object.values(tree.people)) {
      const came = p.events.find((e) => e.type === 'immigration');
      if (!came?.date?.a || !came.placeId) continue;
      const all = [...p.events, ...partnersOf(tree, p.id).flatMap((x) => tree.families[x.familyId].events)];
      for (const e of all) if (e.placeId === came.placeId && e.date?.a && e.date.a.y < came.date.a.y) early.push(`${displayName(p)}, ${e.type} ${e.date.a.y}, came ${came.date.a.y}`);
      // Children born before the crossing were born in the old country.
      for (const c of childrenOf(tree, p.id)) {
        const born = tree.people[c].events.find((e) => e.type === 'birth');
        if (born?.placeId === came.placeId && born.date?.a && born.date.a.y < came.date.a.y) early.push(`${displayName(tree.people[c])} born ${born.date.a.y}, parent came ${came.date.a.y}`);
      }
    }
    expect(early).toEqual([]);
    const wed = tree.families.f28.events.find((e) => e.type === 'marriage')!;
    expect(wed.date!.a!.y).toBeLessThan(1867);
    expect(tree.places[wed.placeId!].name).toContain('Norway');
  });
  it('has complete people, places and citations', () => {
    for (const p of Object.values(tree.people)) {
      expect(displayName(p)).toMatch(/\S \S/);
      expect(new Set(p.events.map((e) => e.id)).size).toBe(p.events.length);
      for (const e of p.events) {
        if (e.placeId) expect(tree.places[e.placeId]).toBeDefined();
        for (const c of e.cites ?? []) expect(tree.docs[c.docId], `${p.id} cites ${c.docId}`).toBeDefined();
      }
    }
    for (const d of Object.values(tree.docs)) for (const p of d.people) expect(tree.people[p], `${d.id} names ${p}`).toBeDefined();
    for (const s of Object.values(tree.stories)) for (const p of s.people) expect(tree.people[p], `${s.id} names ${p}`).toBeDefined();
  });
  it('puts everyone on a line', () => {
    const { lineOf } = indexOf(tree);
    expect(Object.keys(tree.people).filter((id) => !lineOf.has(id))).toEqual([]);
    expect([lineOf.get('a32'), lineOf.get('a40'), lineOf.get('a384'), lineOf.get('a57')]).toEqual([0, 1, 2, 3]);
    expect(relationship(tree, 'a1', 'a384')).toBe('6th great-grandfather');
  });
});
