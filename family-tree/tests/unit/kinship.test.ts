import { describe, expect, it } from 'vitest';
import { ancestorDepths, briefPlace, childrenOf, eventsOf, indexOf, lifespan, livingState, parentsOf, relationLabel, relationship, siblingsOf, startDepths, startPair } from '../../src/model/kinship';
import { anglesOf, buildFan, findSlot, fitFan, heightFor, MAX_GENERATIONS, pathDown, placeAt, sidesOf, slotAt } from '../../src/fan/layout';
import { emptyTree } from '../../src/model/types';
import { firstName, fold, givenNamesMatch, parseName } from '../../src/model/names';
import { parseDate } from '../../src/model/dates';
import { family, person, threeGenerations } from './helpers';

describe('relationships', () => {
  const t = threeGenerations();
  person(t, 'gg', 'Olof/Hale', 'M');
  person(t, 'ggg', 'Nils/Hale', 'M');
  person(t, 'gggg', 'Sven/Hale', 'M');
  person(t, 'uncle', 'Tom/Hale', 'M');
  person(t, 'aunt', 'Rita/Hale', 'F');
  person(t, 'cousin', 'Mia/Hale', 'F');
  person(t, 'cousinKid', 'Leo/Hale', 'M');
  person(t, 'greatAunt', 'Ida/Hale', 'F');
  person(t, 'second', 'Kai/Berg', 'M');
  person(t, 'half', 'Eva/Hale', 'F');
  person(t, 'dadsEx', 'Una/Hale', 'F');
  person(t, 'kid', 'Bo/Hale', 'M');
  person(t, 'grandkid', 'Pia/Hale', 'F');
  person(t, 'stranger', 'Xi/Other');
  family(t, 'f4', ['gg'], ['ff', 'greatAunt']);
  family(t, 'f5', ['ggg'], ['gg']);
  family(t, 'f6', ['gggg'], ['ggg']);
  t.families.f2.children.push({ id: 'uncle' });
  family(t, 'f7', ['uncle', 'aunt'], ['cousin']);
  family(t, 'f8', ['cousin'], ['cousinKid']);
  family(t, 'f9', ['greatAunt'], ['secondParent']);
  person(t, 'secondParent', 'Jo/Berg', 'F');
  family(t, 'f10', ['secondParent'], ['second']);
  family(t, 'f11', ['dad', 'dadsEx'], ['half']);
  family(t, 'f12', ['me'], ['kid']);
  family(t, 'f13', ['kid'], ['grandkid']);

  it.each([
    ['me', 'you'], ['dad', 'father'], ['mm', 'grandmother'], ['gg', 'great-grandfather'],
    ['ggg', '2nd great-grandfather'], ['gggg', '3rd great-grandfather'], ['uncle', 'uncle'],
    ['aunt', 'wife of your uncle'], ['cousin', '1st cousin'], ['cousinKid', '1st cousin once removed'],
    ['greatAunt', 'great-aunt'], ['secondParent', '1st cousin once removed'], ['second', '2nd cousin'],
    ['half', 'half-sister'], ['kid', 'son'], ['grandkid', 'granddaughter'], ['dadsEx', 'wife of your father'],
    ['stranger', undefined],
  ])('%s', (id, label) => expect(relationship(t, 'me', id)).toBe(label));

  it('says so when someone is not connected', () => expect(relationLabel(t, 'stranger')).toBe('not linked to you yet'));
  it('says maybe when a relation rests on a link nobody has confirmed', () => {
    const x = threeGenerations();
    person(x, 'mff', 'Otto/Moss', 'M');
    person(x, 'aunt', 'Greta/Moss', 'F');
    person(x, 'bro', 'Kim/Hale', 'M');
    family(x, 'f4', ['mff'], ['mf']);
    x.families.f3.children.push({ id: 'aunt' });
    x.families.f1.children.push({ id: 'bro', unsure: ['dad'] });
    expect(['mm', 'mf', 'mff', 'aunt', 'bro', 'dad', 'me'].map((id) => relationLabel(x, id))).toEqual([
      'your grandmother', 'maybe your grandfather', 'maybe your great-grandfather', 'your aunt', 'your brother', 'your father', 'you',
    ]);
    x.families.f3.children[0].unsure = undefined;
    expect(relationLabel({ ...x }, 'mff')).toBe('your great-grandfather');
  });
  it('marks half siblings', () => expect(siblingsOf(t, 'me')).toEqual([{ id: 'half', half: true }]));

  it('gives each relative the colour of their grandparent line', () => {
    const { lineOf } = indexOf(t);
    expect(lineOf.get('me')).toBe('self');
    expect(lineOf.get('dad')).toBe('f');
    expect([lineOf.get('ff'), lineOf.get('gggg'), lineOf.get('second')]).toEqual([0, 0, 0]);
    expect(lineOf.get('fm')).toBe(1);
    expect([lineOf.get('mf'), lineOf.get('mm')]).toEqual([2, 3]);
    expect([lineOf.get('uncle'), lineOf.get('cousin')]).toEqual(['f', 'f']);
    expect(lineOf.get('stranger')).toBeUndefined();
  });
});

describe('parents', () => {
  it('puts parents by sex, whatever order they were entered in, and keeps doubt', () => {
    const p = parentsOf(threeGenerations(), 'mom');
    expect(p.father).toMatchObject({ id: 'mf', unsure: true });
    expect(p.mother).toMatchObject({ id: 'mm', unsure: false });
  });

  it('follows birth parents before adoptive ones', () => {
    const t = threeGenerations();
    person(t, 'a1', 'Ada/Pike', 'F');
    t.families = { fa: { id: 'fa', partners: ['a1'], children: [{ id: 'me', kinds: { a1: 'adopted' } }], events: [] }, ...t.families };
    expect(parentsOf({ ...t }, 'me').father?.id).toBe('dad');
    expect(relationship({ ...t }, 'me', 'a1')).toBe('adoptive mother');
  });

  it('survives someone recorded as their own ancestor', () => {
    const t = threeGenerations();
    family(t, 'loop', ['me'], ['ff']);
    expect(ancestorDepths({ ...t }, 'me').get('ff')).toBe(2);
    expect(relationship({ ...t }, 'me', 'gone')).toBeUndefined();
  });
});

describe('lives', () => {
  it('never assumes a death without evidence', () => {
    const t = threeGenerations();
    expect(livingState(t.people.dad)).toBe('unknown');
    expect(livingState(t.people.ff)).toBe('no');
    expect(livingState(person(t, 'old', 'Old/One', 'U', { birth: '1840' }))).toBe('no');
    expect(lifespan(t.people.ff)).toBe('1920–1990');
    expect(lifespan(t.people.dad)).toBe('born 1950');
    expect(lifespan(t.people.mf)).toBe('');
  });

  it('orders a life sensibly when dates are vague or missing', () => {
    const t = threeGenerations();
    const p = person(t, 'x', 'X/Y');
    p.events = [
      { id: '1', type: 'death', date: parseDate('1900') },
      { id: '2', type: 'burial', date: parseDate('3 MAR 1900') },
      { id: '3', type: 'occupation' },
      { id: '4', type: 'birth' },
      { id: '5', type: 'baptism', date: parseDate('1850') },
    ];
    t.families.fx = { id: 'fx', partners: ['x', 'mm'], children: [], events: [{ id: '6', type: 'marriage', date: parseDate('1875') }] };
    expect(eventsOf({ ...t }, 'x').map((e) => e.event.type)).toEqual(['birth', 'baptism', 'marriage', 'death', 'burial', 'occupation']);
  });

  it('lists children by birth, undated ones in the order entered', () => {
    const t = threeGenerations();
    person(t, 'c1', 'C1/H', 'U', { birth: '1980' });
    person(t, 'c2', 'C2/H', 'U', { birth: '1975' });
    person(t, 'c3', 'C3/H');
    person(t, 'c4', 'C4/H');
    family(t, 'fk', ['me'], ['c3', 'c1', 'c4', 'c2']);
    expect(childrenOf({ ...t }, 'me')).toEqual(['c2', 'c1', 'c3', 'c4']);
  });
});

it('shortens a place to its town and state or country', () => {
  expect(['Omaha, Douglas County, Nebraska', 'Omaha, Douglas, Nebraska, USA', 'Lund, Sweden', 'Omaha, USA', 'Sweden', ''].map(briefPlace))
    .toEqual(['Omaha, Nebraska', 'Omaha, Nebraska', 'Lund, Sweden', 'Omaha, USA', 'Sweden', '']);
});

describe('names', () => {
  it('compares names across accents, nicknames and languages', () => {
    expect(fold('Dvořák Łódź Müßig')).toBe('dvorak lodz mussig');
    expect(givenNamesMatch('larry', 'lawrence')).toBe(true);
    expect(givenNamesMatch('frantisek', 'frank')).toBe(true);
    expect(givenNamesMatch('j', 'john')).toBe(true);
    expect(givenNamesMatch('karen', 'karl')).toBe(false);
  });
  it('splits typed names', () => {
    expect(parseName('Anna Maria van der Berg')).toEqual({ given: 'Anna Maria', surname: 'van der Berg' });
    expect(parseName('John /Smith/ Jr.')).toEqual({ given: 'John', surname: 'Smith', suffix: 'Jr.' });
    expect(parseName('John Smith III')).toEqual({ given: 'John', surname: 'Smith', suffix: 'III' });
    expect(parseName('Karin')).toEqual({ given: 'Karin' });
  });
});

describe('a tree that starts from a couple', () => {
  const t = threeGenerations();
  person(t, 'uncle', 'Tom/Hale', 'M');
  person(t, 'aunt', 'Rita/Hale', 'F');
  person(t, 'sis', 'Eva/Hale', 'F');
  person(t, 'kid', 'Bo/Hale', 'M');
  person(t, 'stranger', 'Xi/Other');
  t.families.f2.children.push({ id: 'uncle' });
  Object.values(t.families).find((f) => f.children.some((c) => c.id === 'me'))!.children.push({ id: 'sis' });
  family(t, 'f7', ['uncle', 'aunt'], []);
  family(t, 'f12', ['me'], ['kid']);
  t.meta.tree.start = 'parents';
  const [dad, mom] = ['dad', 'mom'].map((id) => firstName(t.people[id]));

  it('words every relation from the couple, never from their child', () => {
    expect(startPair(t)).toEqual(['dad', 'mom']);
    expect(relationLabel(t, 'dad')).toBe(`${mom}'s husband`);
    expect(relationLabel(t, 'mom')).toBe(`${dad}'s wife`);
    expect(relationLabel(t, 'ff')).toBe(`${dad}'s father`);
    expect(relationLabel(t, 'mm')).toBe(`${mom}'s mother`);
    expect(relationLabel(t, 'sis')).toBe(`${dad} and ${mom}'s daughter`);
    expect(relationLabel(t, 'aunt')).toBe(`wife of ${dad}'s brother`);
    expect(relationLabel(t, 'stranger')).toBe('not linked to them yet');
    for (const id of Object.keys(t.people)) expect(relationLabel(t, id)).not.toMatch(/\byour?\b/);
  });

  it('counts generations from the couple and leaves their children out', () => {
    const depth = startDepths(t);
    expect(depth.get('dad')).toBe(0);
    expect(depth.get('mm')).toBe(1);
    expect(depth.has('me')).toBe(false);
  });

  it('gives the couple the middle of the chart', () => {
    const fan = buildFan(t, 'me', 3, true);
    expect(findSlot(fan, 'me')).toBeUndefined();
    expect(findSlot(fan, 'dad')).toMatchObject({ g: 1, i: 0 });
    const geo = fitFan(800, 500, 3, 14, true);
    expect(geo.r[0]).toBe(0);
    expect(placeAt(geo, -20, -20)).toEqual({ g: 1, i: 0 });
    expect(placeAt(geo, 20, -20)).toEqual({ g: 1, i: 1 });
  });

  it('keeps everyone above the middle and on the same side as their child', () => {
    const middleOf = (g: number, i: number) => anglesOf(g, i).reduce((x, y) => x + y) / 2;
    for (let g = 1; g <= MAX_GENERATIONS; g++) for (let i = 0; i < 2 ** g; i++) {
      const a = middleOf(g, i);
      expect(Math.sin(a)).toBeLessThan(0);
      for (const p of pathDown(g, i)) if (p.g) expect(Math.cos(middleOf(p.g, p.i)) < 0).toBe(Math.cos(a) < 0);
    }
  });

  it('carries the doubt about a link to everyone beyond it, and no one else', () => {
    const shaky = threeGenerations();
    person(shaky, 'gg', 'Olof/Hale', 'M');
    person(shaky, 'ggg', 'Nils/Hale', 'M');
    family(shaky, 'fa', ['gg'], ['ff']);
    family(shaky, 'fb', ['ggg'], ['gg']);
    const at = (t: typeof shaky, id: string) => findSlot(buildFan(t, 'me', 4, true), id)!;
    expect(at(shaky, 'ggg').doubt).toBeUndefined();
    shaky.families.fa.children[0].unsure = ['gg'];
    expect(at(shaky, 'gg')).toMatchObject({ unsure: true, doubt: true });
    expect(at(shaky, 'ggg').doubt).toBe(true);
    expect(at(shaky, 'ggg').unsure).toBeUndefined();
    for (const id of ['dad', 'mom', 'ff', 'mm']) expect(at(shaky, id).doubt).toBeUndefined();
  });

  describe('when relatives married', () => {
    // Two brothers married two sisters, and a grandchild of each couple is a parent here.
    const cousins = () => {
      const t = emptyTree('Test');
      for (const [id, sex] of Object.entries({ me: 'U', dad: 'M', mom: 'F', ann: 'F', bea: 'F', jon: 'M', kit: 'F', leo: 'M', lou: 'F', gus: 'M', ida: 'F', hal: 'M', eve: 'F', old: 'M' } as const)) person(t, id, `${id}/Hale`, sex);
      family(t, 'f1', ['dad', 'mom'], ['me']);
      family(t, 'f2', ['jon', 'ann'], ['dad']);
      family(t, 'f3', ['leo', 'bea'], ['mom']);
      family(t, 'f4', ['gus', 'ida'], ['jon', 'leo']);
      family(t, 'f5', ['hal', 'eve'], ['ann', 'bea']);
      family(t, 'f6', ['old'], ['eve']);
      t.meta.tree.rootId = 'me';
      return t;
    };

    it('draws their shared family once and puts one block in the other place', () => {
      const fan = buildFan(cousins(), 'me', 6);
      const shown = fan.rows.flatMap((row) => [...row.values()].flatMap((s) => s.id ?? []));
      expect(new Set(shown).size).toBe(shown.length);
      expect(findSlot(fan, 'gus')).toMatchObject({ g: 3, i: 0 });
      const block = fan.rows[3].get(4)!;
      expect(block.again).toEqual({ ids: ['gus', 'ida', 'hal', 'eve'], to: 4, at: { g: 3, i: 0 }, side: 'dad' });
      expect(block.id).toBeUndefined();
      expect([...fan.rows[3].keys()]).toEqual([0, 1, 2, 3, 4]);
      expect([...fan.rows[4].keys()].every((i) => i < 8)).toBe(true);
      expect(fan.filled.slice(0, 5)).toEqual([1, 2, 4, 8, 2]);
      expect(sidesOf(block)).toEqual([anglesOf(3, 4)[0], anglesOf(3, 7)[1]]);
    });

    it('finds the block anywhere it covers, and nothing past it', () => {
      const fan = buildFan(cousins(), 'me', 6);
      const block = fan.rows[3].get(4);
      for (const at of [{ g: 3, i: 4 }, { g: 3, i: 7 }, { g: 4, i: 15 }]) expect(slotAt(fan, at)).toBe(block);
      expect(slotAt(fan, { g: 5, i: 20 })).toBeUndefined();
      expect(slotAt(fan, { g: 4, i: 2 })?.as).toBe('father');
    });

    it('keeps apart what is not drawn side by side, and names whose family it is', () => {
      const t = cousins();
      t.families.f5.children = [{ id: 'ann' }];
      const fan = buildFan(t, 'me', 6);
      expect(fan.rows[3].get(4)!.again).toMatchObject({ ids: ['gus', 'ida'], to: 3, side: 'jon' });
      expect(fan.rows[3].get(6)).toMatchObject({ as: 'father', child: 'bea' });
    });

    it('keeps the place that rests on no doubtful link', () => {
      const t = cousins();
      t.families.f2.children = [{ id: 'dad', unsure: ['jon', 'ann'] }];
      const fan = buildFan(t, 'me', 6);
      expect(findSlot(fan, 'gus')).toMatchObject({ g: 3, i: 4 });
      expect(fan.rows[3].get(0)!.again).toMatchObject({ at: { g: 3, i: 4 }, side: 'mom' });
    });
  });

  it('finds people along the flat edge and nobody below it', () => {
    const geo = fitFan(800, 500, 3, 14, true);
    expect(placeAt(geo, -300, 0)).toMatchObject({ i: 0 });
    expect(placeAt(geo, -300, -0)).toMatchObject({ i: 0 });
    const right = placeAt(geo, 300, 0)!;
    expect(right.i).toBe(2 ** right.g - 1);
    expect(placeAt(geo, 20, 20)).toBeUndefined();
    const one = fitFan(800, 500, 3);
    expect(placeAt(one, 0, 20)).toEqual({ g: 0, i: 0 });
  });

  it('fits the box it is given, and fills a picture sized for it', () => {
    for (const pair of [true, false]) {
      for (const [w, h] of [[402, 480], [1200, 500], [300, 900]]) {
        const geo = fitFan(w, h, 9, 14, pair), R = geo.r.at(-1)!;
        expect(geo.cx - R).toBeGreaterThanOrEqual(13.99);
        expect(geo.cy - R).toBeGreaterThanOrEqual(13.99);
        expect(geo.cy + geo.r[0]).toBeLessThanOrEqual(h - 13.99);
      }
      expect(fitFan(1000, heightFor(1000, 9, 30, pair), 9, 30, pair).r.at(-1)).toBeCloseTo(470);
    }
  });

  it('falls back to the one person when a parent is missing', () => {
    const alone = structuredClone(t);
    alone.meta.tree.rootId = 'ff';
    expect(startPair(alone)).toBeUndefined();
    expect(relationLabel(alone, 'dad')).toBe('your son');
  });
});
