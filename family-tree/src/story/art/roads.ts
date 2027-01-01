import type { RoadStop } from '../../model/types';
import { toMap, worldNow, type Shape } from '../../map/world';
import { TINTS } from '../../theme';
import { glow, see, TAU, type Ctx, type Layout } from './kit';

/**
 * The story's own map: a night one, where the only colour is the road a family took. The camera
 * travels along with them, pulling back for an ocean and coming close again where they stopped.
 */
export interface Way {
  line?: number | undefined;
  stops: RoadStop[];
}
/** What the picture shows: a point in map units, and how many of them fit across the room there is. */
export type Look = [x: number, y: number, span: number];
export interface Room {
  /** Its middle. */
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Frame {
  w: number;
  h: number;
  layout: Layout;
  /** Where the roads go, if that isn't up to the layout. */
  room?: Room | undefined;
}

const SEA = '#0b1b26', DEEP = '#07121b', LAND = '#1c3640', RIM = '#35606b', HOME = '#274b56';
const FONT = '"Instrument Sans Variable", system-ui, sans-serif';

/** A family's colour on dark ground. */
export const bright = (line: number | undefined): string => (line === undefined ? '#f3efe4' : TINTS.light[line]?.[1] ?? '#f3efe4');

/** Where the middle of the map goes, and the room around it that words don't cover. */
export function roomFor({ w, h, layout, room }: Frame): Room {
  if (room) return room;
  if (layout === 'card') return { x: w / 2, y: h / 2, w: w * 0.86, h: h * 0.72 };
  if (layout === 'tall') return { x: w / 2, y: h * 0.31, w: w * 0.84, h: h * 0.34 };
  return { x: w * 0.66, y: h * 0.45, w: w * 0.58, h: h * 0.62 };
}

const pointOf = (s: RoadStop): [number, number] => toMap(s.lat, s.lon);
const far = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** The look that holds every stop. */
export function lookAtAll(ways: Way[], f: Frame): Look {
  const all = ways.flatMap((w) => w.stops.map(pointOf));
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), room = roomFor(f);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return [(x0 + x1) / 2, (y0 + y1) / 2, Math.max(22, (x1 - x0) * 1.12, ((y1 - y0) * 1.16 * room.w) / room.h)];
}

/**
 * A flight from one look to another that feels even all the way: up, across and down again. After
 * van Wijk and Nuij, "Smooth and efficient zooming and panning".
 */
function flight([x0, y0, w0]: Look, [x1, y1, w1]: Look, rho = 1.15): (t: number) => Look {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy), r2 = rho * rho;
  if (d < 1e-6) return (t) => [x0, y0, w0 * (w1 / w0) ** t];
  const bend = (w: number, sign: number) => {
    const b = (w1 * w1 - w0 * w0 + sign * r2 * r2 * d * d) / (2 * w * r2 * d);
    return Math.log(Math.sqrt(b * b + 1) - b);
  };
  const r0 = bend(w0, 1), long = (bend(w1, -1) - r0) / rho, cosh = Math.cosh(r0);
  return (t) => {
    const s = rho * t * long + r0, u = (w0 / (r2 * d)) * (cosh * Math.tanh(s) - Math.sinh(r0));
    return [x0 + u * dx, y0 + u * dy, (w0 * cosh) / Math.cosh(s)];
  };
}

/** Takes the camera from stop to stop. Returns where it looks and how far along the road the family is. */
export function travel(stops: RoadStop[], f: Frame): (t: number) => { look: Look; head: number } {
  const points = stops.map(pointOf), room = roomFor(f), tall = Math.max(1, (room.w / room.h) * 0.8);
  const spans = points.map((p, i) => {
    const near = [i && far(points[i - 1], p), i < points.length - 1 && far(p, points[i + 1])].filter((d): d is number => !!d);
    // Close in on where they stayed.
    return clamp(Math.min(...near, 200) * 1.7, 24, i === points.length - 1 ? 30 : 74) * tall;
  });
  const legs = points.slice(1).map((p, i) => {
    const zoom = flight([...points[i], spans[i]], [...p, spans[i + 1]]);
    return { zoom, weight: 0.55 + Math.log2(1 + far(points[i], p) / 8) };
  });
  const total = legs.reduce((n, l) => n + l.weight, 0), rest = 0.16;
  return (t) => {
    // A breath at the start and the end, and the road in between.
    let left = clamp((t - 0.06) / 0.78, 0, 1) * total;
    for (let i = 0; i < legs.length; i++) {
      if (left <= legs[i].weight || i === legs.length - 1) {
        const k = clamp(left / legs[i].weight, 0, 1), go = ease(clamp(k / (1 - rest), 0, 1));
        return { look: legs[i].zoom(go), head: i + go };
      }
      left -= legs[i].weight;
    }
    return { look: [...points[0], spans[0]], head: 0 };
  };
}

/** A road bends a little, as a route on a globe does. */
function bow(a: [number, number], b: [number, number]): (t: number) => [number, number] {
  const d = far(a, b) || 1, bend = Math.min(d * 0.17, 26);
  // Always towards the north, the way ships went.
  const side = b[0] < a[0] ? 1 : -1, cx = (a[0] + b[0]) / 2 + (-(b[1] - a[1]) / d) * bend * side * -1, cy = (a[1] + b[1]) / 2 + ((b[0] - a[0]) / d) * bend * side;
  return (t) => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * cx + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * cy + t * t * b[1]];
}

const homes = new WeakMap<Shape[], Map<string, Shape | undefined>>();
/** The state or country a place is in. */
function homeOf(c: Ctx, shapes: Shape[], [x, y]: [number, number]): Shape | undefined {
  const known = homes.get(shapes) ?? homes.set(shapes, new Map()).get(shapes)!, key = `${x.toFixed(2)} ${y.toFixed(2)}`;
  if (!known.has(key)) {
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    known.set(key, shapes.find((s) => x > s.box[0] && x < s.box[2] && y > s.box[1] && y < s.box[3] && c.isPointInPath(s.path, x, y)));
    c.restore();
  }
  return known.get(key);
}

export interface Roads extends Frame {
  dpr: number;
  look: Look;
  ways: Way[];
  /** How many legs of each way have been travelled, with a part of the present one. */
  heads: number[];
  /** `starts` names only the places where the roads set out, for when there's no room for more. */
  names?: 'all' | 'starts' | 'none';
}

export function paintRoads(c: Ctx, o: Roads): void {
  const { w, h, dpr, look, ways, heads } = o, room = roomFor(o), k = room.w / look[2];
  const X = (x: number) => (x - look[0]) * k + room.x, Y = (y: number) => (y - look[1]) * k + room.y;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sea = c.createRadialGradient(room.x, room.y, 0, room.x, room.y, Math.max(w, h) * 0.75);
  sea.addColorStop(0, SEA);
  sea.addColorStop(1, DEEP);
  c.fillStyle = sea;
  c.fillRect(0, 0, w, h);
  const world = worldNow();
  let state: { text: string; x: number; y: number; step: number; size: number } | undefined;
  if (world) {
    c.setTransform(dpr * k, 0, 0, dpr * k, dpr * (room.x - look[0] * k), dpr * (room.y - look[1] * k));
    c.lineJoin = 'round';
    const seen = (s: Shape) => X(s.box[2]) > -8 && X(s.box[0]) < w + 8 && Y(s.box[3]) > -8 && Y(s.box[1]) < h + 8;
    const fine = k > 2.2 && !!world.near, land = (fine ? [...world.near!, ...world.states!] : world.far).filter(seen);
    // A pale rim shows the coast. Borders inside the land are painted over, since most are younger than the road.
    c.strokeStyle = RIM;
    c.lineWidth = 2.6 / k;
    for (const s of land) c.stroke(s.path);
    c.fillStyle = c.strokeStyle = LAND;
    c.lineWidth = 0.9 / k;
    for (const s of land) {
      c.fill(s.path);
      c.stroke(s.path);
    }
    const last = ways[0]?.stops.at(-1);
    const home = fine && last && homeOf(c, world.states!, pointOf(last));
    if (home) {
      c.fillStyle = HOME;
      c.fill(home.path);
    }
    if (world.lakes && k > 1.3) {
      c.fillStyle = SEA;
      for (const s of world.lakes) if (seen(s) && (s.box[2] - s.box[0]) * k > 3) c.fill(s.path);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (home && home.room * k > 90) state = { text: home.name, x: X(home.at[0]), y: Y(home.at[1]), step: home.room * k * 0.16, size: clamp(home.room * k * 0.1, 13, 17) };
  }

  const labels: Label[] = [], taken: Box[] = [];
  ways.forEach((way, n) => {
    const points = way.stops.map(pointOf), head = heads[n] ?? 0, color = bright(way.line);
    if (head < 0) return;
    const road = new Path2D();
    let tip: [number, number] = [X(points[0][0]), Y(points[0][1])];
    road.moveTo(...tip);
    for (let i = 0; i < points.length - 1 && head > i; i++) {
      const at = bow(points[i], points[i + 1]), until = Math.min(1, head - i), steps = Math.max(8, Math.ceil(44 * until));
      for (let j = 1; j <= steps; j++) {
        const p = at((j / steps) * until);
        tip = [X(p[0]), Y(p[1])];
        road.lineTo(...tip);
        taken.push([tip[0] - 2, tip[1] - 2, 4, 4]);
      }
    }
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = see(color, 0.2);
    c.lineWidth = 9;
    c.stroke(road);
    c.strokeStyle = color;
    c.lineWidth = 2.8;
    c.stroke(road);
    points.forEach((p, i) => {
      if (head < i - 0.02) return;
      const x = X(p[0]), y = Y(p[1]), grown = clamp((head - i) * 6 + 0.35, 0, 1), end = i === 0 || i === points.length - 1;
      const r = (end ? 4.8 : 3.6) * grown;
      c.fillStyle = DEEP;
      c.beginPath();
      c.arc(x, y, r + 2, 0, TAU);
      c.fill();
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
      taken.push([x - 7, y - 7, 14, 14]);
      // A name goes on the far side from where the road comes in or goes out.
      const next = points[i ? i - 1 : 1];
      if (way.stops[i].name && o.names !== 'none' && (!i || o.names !== 'starts') && x > 0 && x < w && y > 0 && y < h) labels.push({ text: way.stops[i].name!, x, y, right: !next || X(next[0]) <= x });
    });
    if (head < points.length - 1 && head > 0) {
      glow(c, tip[0], tip[1], 20, color, 0.8);
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(tip[0], tip[1], 2.8, 0, TAU);
      c.fill();
    }
  });
  write(c, labels, taken, w, h);
  if (!state) return;
  // The state's own name goes wherever the road left room for it.
  const { text, x, y, step, size } = state;
  c.font = `560 ${size}px ${FONT}`;
  c.textAlign = 'center';
  const wide = c.measureText(text).width;
  if (x - wide / 2 < 8 || x + wide / 2 > w - 8) return;
  const spot = [-1, 0, 1, 2, -2].map((n) => y + n * step).find((at) => at > 56 && !taken.some((b) => x - wide / 2 < b[0] + b[2] && b[0] < x + wide / 2 && at - size < b[1] + b[3] && b[1] < at + size));
  if (spot === undefined) return;
  c.strokeStyle = HOME;
  c.lineWidth = 5;
  c.strokeText(text, x, spot);
  c.fillStyle = '#a3c0c5';
  c.fillText(text, x, spot);
}

type Box = [x: number, y: number, w: number, h: number];
interface Label {
  text: string;
  x: number;
  y: number;
  /** Which side it would rather be on. */
  right: boolean;
}
/** Writes each name beside its dot, wherever it covers neither a road nor another name. */
function write(c: Ctx, labels: Label[], taken: Box[], w: number, h: number): void {
  const size = clamp(Math.min(w, h) / 27, 14, 17);
  c.font = `600 ${size}px ${FONT}`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  // The newest stop has the first choice of a side.
  for (const l of [...labels].reverse()) {
    const wide = c.measureText(l.text).width, high = size * 1.25;
    const right = l.x + 11, left = l.x - 11 - wide, over = clamp(l.x - wide / 2, 8, Math.max(8, w - 8 - wide));
    const beside = l.right ? [right, left] : [left, right];
    const spots: [number, number][] = [[beside[0], l.y], [beside[0], l.y - 11], [beside[0], l.y + 11], [over, l.y - 18], [over, l.y + 19], [beside[1], l.y], [beside[1], l.y - 11], [beside[1], l.y + 11]];
    const spot = spots.find(([x, y]) => x > 5 && x + wide < w - 5 && !taken.some((b) => x < b[0] + b[2] && b[0] < x + wide && y - high / 2 < b[1] + b[3] && b[1] < y + high / 2));
    if (!spot) continue;
    taken.push([spot[0] - 3, spot[1] - high / 2, wide + 6, high]);
    c.strokeStyle = DEEP;
    c.lineWidth = 4;
    c.strokeText(l.text, ...spot);
    c.fillStyle = '#ffffff';
    c.fillText(l.text, ...spot);
  }
}
