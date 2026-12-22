import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Gazetteer } from '../../src/places/gazetteer';

let g: Gazetteer;
let ms = 0;
beforeAll(() => {
  const read = (n: string) => readFileSync(new URL(`../../public/data/${n}.txt`, import.meta.url), 'utf8');
  const files = { us: read('places-us'), europe: read('places-europe'), world: read('places-world'), countries: read('countries') };
  const t = performance.now();
  g = new Gazetteer(files);
  ms = performance.now() - t;
});

describe('finding where a recorded place is today', () => {
  it.each([
    ['Howells, Colfax, Nebraska, USA', 'Howells, Colfax County, Nebraska'],
    ['St. John Cemetery, Howells, Colfax, Nebraska, USA', 'Howells, Colfax County, Nebraska'],
    ['Clarkson, Neb.', 'Clarkson, Colfax County, Nebraska'],
    ['Colfax County, Nebraska', 'Colfax County, Nebraska'],
    ['Colfax, Nebraska', 'Colfax County, Nebraska'],
    ['St. Paul, Ramsey, Minnesota', 'Saint Paul, Ramsey County, Minnesota'],
    ['Strakonitz, Böhmen', 'Strakonice, Jihočeský kraj, Czechia'],
    ['Strakonice, Bohemia, Austria', 'Strakonice, Jihočeský kraj, Czechia'],
    ['Breslau, Schlesien, Preußen', 'Wrocław, Lower Silesia, Poland'],
    ['Danzig, West Prussia', 'Gdańsk, Pomerania, Poland'],
    ['Bohemia', 'Bohemia'],
    ['Nebraska', 'Nebraska'],
    ['Nebraska Territory', 'Nebraska'],
    ['Germany', 'Germany'],
    ['Unknown village, Moravia', 'Moravia'],
    ['Cork, Ireland', 'Cork, Munster, Ireland'],
    ['Edinburgh, Midlothian, Scotland', 'Edinburgh, Scotland, United Kingdom'],
    ['Vaasa, Finland', 'Vaasa, Ostrobothnia, Finland'],
  ])('%s', (text, label) => expect(g.locate(text)?.label).toBe(label));

  it('marks regions as approximate and shared names as a guess', () => {
    expect(g.locate('Unknown village, Moravia')?.via).toBe('region');
    expect(g.locate('Springfield, USA')).toMatchObject({ via: 'index', guess: true });
    expect(g.locate('Howells, Nebraska')?.guess).toBeUndefined();
  });

  it('gives up rather than inventing a spot', () => {
    expect(g.locate('at home')).toBeUndefined();
    expect(g.locate('')).toBeUndefined();
    expect(g.locate('Farm near the old mill')).toBeUndefined();
  });

  it('puts a county in the right state', () => {
    expect(g.locate('Washington County, Iowa')).toMatchObject({ label: 'Washington County, Iowa', via: 'region' });
    expect(g.locate('Orleans Parish, Louisiana')?.label).toBe('Orleans Parish, Louisiana');
  });
});

describe('suggestions', () => {
  it.each([
    ['clark, neb', 'Clarkson, Colfax County, Nebraska'],
    ['omaha', 'Omaha, Douglas County, Nebraska'],
    ['prag', 'Prague, Czechia'],
    ['strakon', 'Strakonice, Jihočeský kraj, Czechia'],
  ])('%s', (q, label) => expect(g.search(q).map((h) => h.label)).toContain(label));
  it('loads fast enough and answers quickly', () => {
    const t = performance.now();
    for (const q of ['sa', 'new', 'st', 'w', 'ma', 'spr']) g.search(q);
    console.log(`index built in ${ms.toFixed(0)} ms, six searches in ${(performance.now() - t).toFixed(0)} ms`);
    expect(performance.now() - t).toBeLessThan(400);
  });
});
