/**
 * Builds the offline place index in public/data/ from open data.
 *
 * The results are committed, so you only need this to refresh them:
 *
 *   mkdir -p /tmp/places && cd /tmp/places
 *   pip download geonamescache==3.0.2 --no-deps && unzip geonamescache-*.whl
 *   npm pack cities.json@1.1.50 && tar xzf cities.json-*.tgz
 *   cd - && node scripts/build-places.mjs /tmp/places/geonamescache/data /tmp/places/package
 *
 * Place data comes from GeoNames (geonames.org), CC BY 4.0. US post office towns come from the
 * `zipcodes` package (BSD). County, state and land shapes are US Census and Natural Earth, public domain.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { geoBounds, geoCentroid, geoContains } from 'd3-geo';
import { feature } from 'topojson-client';

const [geoDir, regionDir] = process.argv.slice(2);
if (!geoDir || !regionDir) {
  console.error('Usage: node scripts/build-places.mjs <geonamescache data folder> <cities.json folder>');
  process.exit(1);
}
const require = createRequire(import.meta.url);
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const OUT = new URL('../public/data/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const EXTRA = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ı: 'i' };
const fold = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[ßæœøđðþłı]/g, (c) => EXTRA[c]);
const key = (s) => fold(s).replace(/[^a-z0-9]+/g, ' ').trim();
const n2 = (x) => String(+x.toFixed(2));

const cities = Object.values(json(`${geoDir}/cities500.json`));
const countries = Object.values(json(`${geoDir}/countries.json`));
const admin1 = new Map(json(`${regionDir}/admin1.json`).map((r) => [r.code, r.name]));

// --- US counties, for "Town, County, State" -------------------------------------------------
const countiesTopo = json(require.resolve('us-atlas/counties-10m.json'));
const FIPS = Object.fromEntries(
  `01AL 02AK 04AZ 05AR 06CA 08CO 09CT 10DE 11DC 12FL 13GA 15HI 16ID 17IL 18IN 19IA 20KS 21KY 22LA 23ME 24MD 25MA 26MI 27MN 28MS 29MO 30MT 31NE 32NV 33NH 34NJ 35NM 36NY 37NC 38ND 39OH 40OK 41OR 42PA 44RI 45SC 46SD 47TN 48TX 49UT 50VT 51VA 53WA 54WV 55WI 56WY 72PR`
    .split(' ').map((x) => [x.slice(0, 2), x.slice(2)]),
);
const counties = feature(countiesTopo, countiesTopo.objects.counties).features
  .map((f) => ({ f, state: FIPS[String(f.id).slice(0, 2)], name: f.properties.name, box: geoBounds(f) }))
  .filter((c) => c.state);
const byState = Map.groupBy(counties, (c) => c.state);
function countyAt(state, lon, lat) {
  const list = byState.get(state) ?? [];
  const pad = 0.02;
  const near = list.filter(({ box: [[w, s], [e, n]] }) => lat >= s - pad && lat <= n + pad && (w > e || (lon >= w - pad && lon <= e + pad)));
  const hit = near.find((c) => geoContains(c.f, [lon, lat]));
  return (hit ?? near[0])?.name ?? '';
}

// --- US places: GeoNames plus every post office town ------------------------------------------
const us = new Map();
const addUs = (name, state, lat, lon, pop, county) => {
  const k = `${key(name)}|${state}|${county}`;
  const old = us.get(k);
  if (!old || pop > old.pop) us.set(k, { name, state, lat, lon, pop, county });
};
for (const c of cities) {
  if (c.countrycode === 'US') addUs(c.name, c.admin1code, c.latitude, c.longitude, c.population, countyAt(c.admin1code, c.longitude, c.latitude));
}
const known = new Set([...us.values()].map((p) => `${key(p.name)}|${p.state}`));
const { codes } = require('zipcodes/lib/codes.js');
const title = (s) => s.replace(/\bMc([a-z])/g, (_, c) => `Mc${c.toUpperCase()}`);
const towns = Map.groupBy(Object.values(codes).filter((z) => z.country === 'US' && byState.has(z.state)), (z) => `${key(z.city)}|${z.state}`);
for (const [k, zips] of towns) {
  if (known.has(k)) continue;
  const z = zips[0];
  addUs(title(z.city), z.state, z.latitude, z.longitude, 0, countyAt(z.state, z.longitude, z.latitude));
}
const countyRows = counties.map((c) => {
  const [lon, lat] = geoCentroid(c.f);
  return [c.name, c.state, n2(lat), n2(lon)].join('\t');
});
const usRows = [...us.values()]
  .sort((a, b) => b.pop - a.pop || a.name.localeCompare(b.name))
  .map((p) => [p.name, p.state, p.county, n2(p.lat), n2(p.lon), p.pop >= 1e4 ? Math.round(p.pop / 1e4) : ''].join('\t'));
writeFileSync(`${OUT}places-us.txt`, `${usRows.join('\n')}\n\n${countyRows.join('\n')}\n`);

// --- The rest of the world. Europe keeps old and foreign spellings, which is how records name places. ---
const EUROPE = new Set('AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK AX TR GE AM AZ'.split(' '));
const latin = /^[\p{Script=Latin}\p{M} .'’\-/()]+$/u;
// Names start with a capital. Lower-case ones are transliterations of other scripts, not spellings in records.
const romanJunk = /[ʹʺ`]|^[A-Z]{2,}$|^\p{Ll}/u;
function otherNames(c) {
  const main = key(c.name);
  const seen = new Set([main]);
  const out = [];
  for (const raw of c.alternatenames ?? []) {
    if (raw.length < 3 || raw.length > 28 || !latin.test(raw) || romanJunk.test(raw)) continue;
    const k = key(raw);
    if (!k || seen.has(k)) continue;
    // Skip spellings that only add a suffix to the main name ("Kreisfreie Stadt Ulm").
    if (k.includes(main) && k.length > main.length + 3) continue;
    seen.add(k);
    out.push(raw);
  }
  return out;
}
const groups = { europe: [], world: [] };
for (const c of cities) {
  if (c.countrycode === 'US') continue;
  const europe = EUROPE.has(c.countrycode);
  if (!europe && c.countrycode !== 'CA' && c.population < 3000) continue;
  groups[europe ? 'europe' : 'world'].push(c);
}
for (const [file, list] of Object.entries(groups)) {
  const rows = [];
  const byRegion = Map.groupBy(list, (c) => `${c.countrycode}.${c.admin1code}`);
  for (const [code, places] of [...byRegion].sort(([a], [b]) => a.localeCompare(b))) {
    rows.push(`#${code.split('.')[0]}\t${(admin1.get(code) ?? '').replace(/\t/g, ' ')}`);
    for (const c of places.sort((a, b) => b.population - a.population)) {
      const alt = file === 'europe' || c.population >= 1e5 ? otherNames(c).slice(0, file === 'europe' ? 12 : 6) : [];
      rows.push([c.name, n2(c.latitude), n2(c.longitude), c.population >= 1e4 ? Math.round(c.population / 1e4) : '', alt.join('|')].join('\t').trimEnd());
    }
  }
  writeFileSync(`${OUT}places-${file}.txt`, `${rows.join('\n')}\n`);
  console.log(file, list.length, 'places');
}
console.log('us', us.size, 'places');

// --- Countries, placed at their most central big city's region -----------------------------------
const world = json(require.resolve('world-atlas/countries-50m.json'));
const shapes = new Map(feature(world, world.objects.countries).features.map((f) => [+f.id, f]));
const countryRows = countries.map((c) => {
  const f = shapes.get(+c.isonumeric);
  const at = f ? geoCentroid(f) : (() => {
    const big = cities.filter((x) => x.countrycode === c.iso).sort((a, b) => b.population - a.population)[0];
    return big ? [big.longitude, big.latitude] : undefined;
  })();
  return at && [c.iso, c.name, n2(at[1]), n2(at[0])].join('\t');
}).filter(Boolean);
writeFileSync(`${OUT}countries.txt`, `${countryRows.join('\n')}\n`);

// --- Map shapes, quantized for size ---------------------------------------------------------------
const shrink = (topo, keep) => {
  const objects = Object.fromEntries(keep.map((k) => [k, {
    ...topo.objects[k],
    geometries: topo.objects[k].geometries.map(({ type, arcs, id, properties }) => ({
      type, arcs, ...(id !== undefined && { id }), ...(properties?.name && { properties: { name: properties.name } }),
    })),
  }]));
  return { ...topo, objects };
};
writeFileSync(`${OUT}world-110m.json`, JSON.stringify(shrink(json(require.resolve('world-atlas/countries-110m.json')), ['countries', 'land'])));
writeFileSync(`${OUT}world-50m.json`, JSON.stringify(shrink(world, ['countries', 'land'])));
writeFileSync(`${OUT}us-states.json`, JSON.stringify(shrink(json(require.resolve('us-atlas/states-10m.json')), ['states'])));
writeFileSync(`${OUT}us-counties.json`, JSON.stringify(shrink(countiesTopo, ['counties'])));
