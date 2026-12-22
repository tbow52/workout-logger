/**
 * Builds the map outlines in public/data/. The results are committed, so this only needs to run to
 * change them: node scripts/build-shapes.mjs
 *
 * Countries and lakes are Natural Earth, states and counties are US Census. Both are public domain.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';

const require = createRequire(import.meta.url);
const json = (name) => JSON.parse(readFileSync(require.resolve(name), 'utf8'));
const save = (name, data) => {
  const text = JSON.stringify(data);
  writeFileSync(new URL(`../public/data/${name}`, import.meta.url), text);
  console.log(name, `${Math.round(text.length / 1024)} KB`);
};

/** One layer with nothing but shapes, ids and names. */
const only = (topo, layer) => ({
  ...topo,
  objects: {
    [layer]: {
      type: 'GeometryCollection',
      geometries: topo.objects[layer].geometries.map(({ type, arcs, id, properties }) => ({ type, arcs, id, ...(properties?.name && { properties: { name: properties.name } }) })),
    },
  },
});
save('world-110m.json', only(json('world-atlas/countries-110m.json'), 'countries'));
save('world-50m.json', only(json('world-atlas/countries-50m.json'), 'countries'));
save('us-states.json', only(json('us-atlas/states-10m.json'), 'states'));
save('us-counties.json', only(json('us-atlas/counties-10m.json'), 'counties'));

// Country shapes include their lakes, so the big ones are drawn over them.
const lakes = json('sane-topojson/dist/world_50m.json');
const round = (ring) => ring.map(([lon, lat]) => [+lon.toFixed(2), +lat.toFixed(2)]);
save('lakes.json', feature(lakes, lakes.objects.lakes).features.flatMap(({ geometry: g }) =>
  (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((rings) => round(rings[0]))));
