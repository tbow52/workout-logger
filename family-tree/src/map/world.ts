import { feature } from 'topojson-client';
import type { MultiPolygon, Polygon } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';

/** The whole world is this wide in map units. Outlines are worked out once, then moved and scaled. */
export const SIZE = 1000;
const R = SIZE / (2 * Math.PI), RAD = Math.PI / 180;

/** Mercator, the projection of most web maps. */
export const toMap = (lat: number, lon: number): [number, number] =>
  [((lon + 180) / 360) * SIZE, SIZE / 2 - R * Math.log(Math.tan(Math.PI / 4 + (Math.max(-84, Math.min(84, lat)) * RAD) / 2))];
export const toEarth = (x: number, y: number): { lat: number; lon: number } => ({
  lat: +((2 * Math.atan(Math.exp((SIZE / 2 - y) / R)) - Math.PI / 2) / RAD).toFixed(4), lon: +((x / SIZE) * 360 - 180).toFixed(4),
});

export type Box = [x0: number, y0: number, x1: number, y1: number];
export interface Shape {
  id: string;
  path: Path2D;
  box: Box;
  name: string;
  /** Where the name goes, and how much width it has there. */
  at: [number, number];
  room: number;
}
export interface World {
  /** Rough countries for the whole-world view. */
  far: Shape[];
  /** Finer countries, without the United States, which is drawn state by state. */
  near?: Shape[];
  states?: Shape[];
  lakes?: Shape[];
  counties?: Shape[];
}

/** One ring in map units, kept in one piece where it crosses the 180° line, as Russia and Fiji do. */
export function flatten(ring: number[][]): [number, number][] {
  let turn = 0, last = ring[0][0];
  return ring.map(([lon, lat]) => {
    if (Math.abs(lon - last) > 180) turn += lon < last ? 360 : -360;
    last = lon;
    return toMap(lat, lon + turn);
  });
}

/** Turns rings of longitude and latitude into an outline, with everything needed to place its name. */
function shape(id: string, name: string, polygons: number[][][][]): Shape {
  const path = new Path2D();
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  let most = -1, at: [number, number] = [0, 0], room = 0;
  for (const rings of polygons) {
    rings.forEach((earth, r) => {
      const ring = flatten(earth);
      let [area, cx, cy, left, right] = [0, 0, 0, Infinity, -Infinity];
      let [px, py] = ring[ring.length - 1];
      for (const [x, y] of ring) {
        const cross = px * y - x * py;
        area += cross;
        cx += (px + x) * cross;
        cy += (py + y) * cross;
        [left, right, px, py] = [Math.min(left, x), Math.max(right, x), x, y];
        [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
      }
      ring.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
      path.closePath();
      // The name goes on the largest piece, so "Norway" isn't pulled out to sea by its islands.
      if (!r && Math.abs(area) > most) [most, at, room] = [Math.abs(area), [cx / (3 * area || 1), cy / (3 * area || 1)], right - left];
    });
  }
  return { id, name, path, box, at, room };
}

const read = async (name: string): Promise<unknown> => {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`);
  if (!res.ok) throw new Error(`Couldn't load ${name}`);
  return res.json();
};
async function layer(name: string, object: string): Promise<Shape[]> {
  const topo = (await read(name)) as Topology;
  return feature(topo, topo.objects[object] as GeometryCollection<{ name?: string }>).features.map((f) => {
    const g = f.geometry as Polygon | MultiPolygon;
    return shape(String(f.id ?? ''), f.properties?.name ?? '', g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
  });
}

const US = '840', ANTARCTICA = '010';
let world: World | undefined;
const loading = new Map<string, Promise<void>>();
const once = (key: string, load: () => Promise<void>): Promise<void> => {
  let p = loading.get(key);
  if (!p) loading.set(key, (p = load().catch((e) => { loading.delete(key); throw e; })));
  return p;
};

export const worldNow = (): World | undefined => world;
export const loadWorld = (): Promise<void> => once('far', async () => {
  world = { ...world, far: (await layer('world-110m', 'countries')).filter((s) => s.id !== ANTARCTICA) };
});
export const loadDetail = (): Promise<void> => once('near', async () => {
  const [countries, states, rings] = await Promise.all([layer('world-50m', 'countries'), layer('us-states', 'states'), read('lakes') as Promise<number[][][]>]);
  await loadWorld();
  world = {
    ...world!,
    near: countries.filter((s) => s.id !== US && s.id !== ANTARCTICA),
    // Territories are already among the countries.
    states: states.filter((s) => Number(s.id) <= 56),
    lakes: rings.map((ring) => shape('', '', [[ring]])),
  };
});
export const loadCounties = (): Promise<void> => once('counties', async () => {
  const counties = await layer('us-counties', 'counties');
  await loadWorld();
  world = { ...world!, counties };
});
