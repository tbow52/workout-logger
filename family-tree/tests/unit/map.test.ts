import { describe, expect, it } from 'vitest';
import { flows, gather, journeys, radius, spotsIn, spotsOf, stopsOf } from '../../src/map/marks';
import { flatten, SIZE, toEarth, toMap } from '../../src/map/world';
import { displayName } from '../../src/model/names';
import { familyTree } from '../../src/sample/family';
import type { Tree } from '../../src/model/types';
import { threeGenerations } from './helpers';

const everyone = () => true;

/** Three people: one stays, one emigrates, one is recorded only in a place nobody has located. */
function small(): Tree {
  const t = threeGenerations();
  Object.assign(t.places, {
    a: { id: 'a', name: 'Seljord, Telemark, Norway', lat: 59.48, lon: 8.63 },
    b: { id: 'b', name: 'Decorah, Iowa', lat: 43.3, lon: -91.79 },
    c: { id: 'c', name: 'Decorah Township, Iowa', lat: 43.31, lon: -91.8 },
    d: { id: 'd', name: 'Somewhere' },
  });
  const [x, y, z] = Object.values(t.people);
  x.events = [{ id: 'e1', type: 'birth', date: { a: { y: 1850 } }, placeId: 'a' }, { id: 'e2', type: 'death', date: { a: { y: 1920 } }, placeId: 'b' }, { id: 'e3', type: 'census', date: { a: { y: 1880 } }, placeId: 'b' }];
  y.events = [{ id: 'e4', type: 'birth', date: { a: { y: 1860 } }, placeId: 'a' }, { id: 'e5', type: 'death', date: { a: { y: 1870 } }, placeId: 'a' }];
  z.events = [{ id: 'e6', type: 'birth', date: { a: { y: 1870 } }, placeId: 'd' }, { id: 'e7', type: 'residence', date: { a: { y: 1900 } }, placeId: 'c' }];
  return { ...t };
}

describe('map', () => {
  it('turns positions into map units and back', () => {
    const at = toEarth(...toMap(48.4, 14.2));
    expect(at.lat).toBeCloseTo(48.4, 3);
    expect(at.lon).toBeCloseTo(14.2, 3);
    expect(toMap(90, 0)[1]).toBeGreaterThan(-Infinity);
  });

  it('follows a life in order of date and skips places without a position', () => {
    const t = small();
    const [x, , z] = Object.values(t.people);
    expect(stopsOf(t, x.id).map((s) => [s.place, s.year])).toEqual([['a', 1850], ['b', 1880]]);
    expect(stopsOf(t, z.id).map((s) => s.place)).toEqual(['c']);
  });

  it('shows where everyone alive in a year was', () => {
    const t = small();
    const all = journeys(t);
    const at = (year: number) => Object.fromEntries(spotsIn(t, all, year, everyone).map((s) => [s.id, s.people.size]));
    expect(at(1840)).toEqual({});
    expect(at(1865)).toEqual({ a: 2 });
    expect(at(1875)).toEqual({ a: 1 });
    expect(at(1900)).toEqual({ b: 1, c: 1 });
    // Nothing says the third person lived past 1900.
    expect(at(1905)).toEqual({ b: 1 });
    expect(at(1930)).toEqual({});
  });

  it('joins places that would overlap, and counts nobody twice', () => {
    const t = small();
    const spots = spotsOf(t, everyone);
    const far = gather(t, spots, 1);
    expect(far.map((m) => m.people.size).sort()).toEqual([2, 2]);
    expect(gather(t, spots, 20000)).toHaveLength(3);
    const moves = flows(journeys(t), far, everyone);
    expect(moves).toHaveLength(1);
    expect(moves[0].a.spots[0].id).toBe('a');
    expect(flows(journeys(t), far, everyone, [1890, 1899])).toHaveLength(0);
  });

  it('keeps marks apart on the sample family at every zoom', () => {
    const t = familyTree();
    const spots = spotsOf(t, everyone);
    const people = new Set(spots.flatMap((s) => [...s.people])).size;
    for (const k of [0.4, 1, 3, 12, 80]) {
      const marks = gather(t, spots, k);
      expect(new Set(marks.flatMap((m) => [...m.people])).size).toBe(people);
      expect(marks.flatMap((m) => m.spots)).toHaveLength(spots.length);
      for (const [i, a] of marks.entries()) {
        expect(a.r).toBe(radius(a.people.size));
        for (const b of marks.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y) * k).toBeGreaterThanOrEqual((a.r + b.r) * 0.85);
      }
    }
  });

  it('has nobody in the sample family moving back across the ocean by accident', () => {
    const t = familyTree();
    const back = journeys(t).filter((j) => j.stops.some((s, i) => i > 0 && j.stops[i - 1].x < 340 && s.x > 440));
    expect(back.map((j) => `${displayName(t.people[j.id])}: ${j.stops.map((s) => `${s.type} ${s.year} ${t.places[s.place].name}`).join(' > ')}`)).toEqual([]);
  });

  it('keeps an outline that crosses the 180° line in one piece', () => {
    const xs = (ring: number[][]) => flatten(ring).map(([x]) => Math.round(x));
    const ten = Math.round((10 / 360) * SIZE);
    expect(xs([[170, 60], [-170, 60], [-170, 70], [170, 70], [170, 60]])).toEqual([SIZE - ten, SIZE + ten, SIZE + ten, SIZE - ten, SIZE - ten]);
    expect(xs([[-170, 60], [170, 60], [170, 70], [-170, 70], [-170, 60]])).toEqual([ten, -ten, -ten, ten, ten]);
    expect(xs([[-90, 0], [90, 0], [90, 10], [-90, 10], [-90, 0]])).toEqual([250, 750, 750, 250, 250]);
  });
});
