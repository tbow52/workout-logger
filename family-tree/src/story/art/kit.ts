import { mix } from '../../theme';

/**
 * The drawing tools behind the story's pictures. Each picture is a handful of flat shapes in three
 * layers, lit from the left, with the far ones paler. Nothing is loaded: it's all drawn here.
 */
export type Ctx = CanvasRenderingContext2D;
/** Height of the ground at each point across. */
export type Ground = (x: number) => number;
export type Point = [x: number, y: number];

/** Something that moves over a picture, from `moving.ts`. */
export type Moving =
  | { kind: 'snow'; n: number; wind?: number }
  | { kind: 'rain'; n: number }
  | { kind: 'smoke'; x: number; y: number; size: number; color: string; wind: number; rise?: number; fade?: number }
  | { kind: 'stars'; list: [x: number, y: number, r: number][] }
  | { kind: 'sparks'; x: number; y: number; size: number }
  | { kind: 'leaves'; n: number; colors: string[] }
  | { kind: 'gulls'; x: number; y: number; n: number; size: number; color: string }
  | { kind: 'glints'; x: number; y: number; w: number; h: number; color: string; n: number }
  | { kind: 'swarm'; n: number; cue: string }
  | { kind: 'flicker'; x: number; y: number; r: number; color: string };

/** `tall` leaves the lower half for words, `wide` the lower left corner, and `card` stands on a page by itself. */
export type Layout = 'tall' | 'wide' | 'card';

export interface Stage {
  w: number;
  h: number;
  layout: Layout;
  /** A hundredth of the picture's working size. A small house is about 20 of these across. */
  u: number;
  /** Where the subject stands across the picture. */
  cx: number;
  /** The horizon, the ground the subject stands on, and the ground nearest the viewer. */
  hy: number;
  gy: number;
  fy: number;
  /** The edges to paint to. They lie outside the picture, so that layers can move. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  back: Ctx;
  mid: Ctx;
  front: Ctx;
  mood?: string;
  rnd: () => number;
  moving: Moving[];
  /** Points that a cue draws on, by name. */
  points: Record<string, Point[]>;
}

export const TAU = Math.PI * 2;
export { mix };

export const see = (hex: string, a: number): string => hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
export const between = (s: Stage, a: number, b: number): number => a + (b - a) * s.rnd();
export const pickOf = <T>(s: Stage, list: T[]): T => list[Math.floor(s.rnd() * list.length)];

/** Fills the whole width with colours that run into each other from top to bottom. */
export function wash(s: Stage, c: Ctx, y0: number, y1: number, ...colors: (string | [at: number, color: string])[]): void {
  const g = c.createLinearGradient(0, y0, 0, y1);
  colors.forEach((v, i) => (typeof v === 'string' ? g.addColorStop(i / Math.max(1, colors.length - 1), v) : g.addColorStop(v[0], v[1])));
  c.fillStyle = g;
  c.fillRect(s.x0, y0, s.x1 - s.x0, y1 - y0 + 1);
}

/** Light around something bright. */
export function glow(c: Ctx, x: number, y: number, r: number, color: string, a = 0.6): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, see(color, a));
  g.addColorStop(0.35, see(color, a * 0.42));
  g.addColorStop(0.7, see(color, a * 0.1));
  g.addColorStop(1, see(color, 0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
export function disc(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

/** A rolling line across the picture. `size` is the width of its largest swell. */
export function rolling(s: Stage, y: number, amp: number, size: number, detail = 4, gain = 0.45): Ground {
  const waves = Array.from({ length: detail }, (_, i) => ({ k: TAU / (size / 2.1 ** i), p: s.rnd() * TAU, a: amp * gain ** i }));
  return (x) => y + waves.reduce((n, v) => n + Math.sin(x * v.k + v.p) * v.a, 0);
}
/** Lifts a line into a hill centred on `x`. */
export const hill = (line: Ground, x: number, w: number, h: number): Ground => (at) => line(at) - h * Math.exp(-(((at - x) / w) ** 2));

export function trace(c: Ctx, line: Ground, x0: number, x1: number, step = 4): void {
  for (let x = x0; x < x1; x += step) c.lineTo(x, line(x));
  c.lineTo(x1, line(x1));
}
/** Everything below a line. */
export function land(s: Stage, c: Ctx, line: Ground, top: string, bottom = top, depth = s.h * 0.35, edge?: string): void {
  let high = Infinity;
  for (let x = s.x0; x <= s.x1; x += 12) high = Math.min(high, line(x));
  const g = c.createLinearGradient(0, high, 0, high + depth);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(s.x0, s.y1);
  trace(c, line, s.x0, s.x1);
  c.lineTo(s.x1, s.y1);
  c.closePath();
  c.fill();
  if (!edge) return;
  c.strokeStyle = edge;
  c.lineWidth = Math.max(1, s.u * 0.28);
  c.beginPath();
  trace(c, line, s.x0, s.x1);
  c.stroke();
}
/** Shaded folds that run down a hillside, away from the light. */
export function folds(s: Stage, c: Ctx, line: Ground, color: string, n: number, w: number, h: number): void {
  c.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const x = s.x0 + ((i + between(s, 0.15, 0.85)) / n) * (s.x1 - s.x0), y = line(x), k = between(s, 0.6, 1.2);
    c.beginPath();
    c.moveTo(x, y + 0.5);
    for (let t = 0; t <= w * k; t += 4) c.lineTo(x + t, line(x + t) + 0.5);
    c.quadraticCurveTo(x + w * k * 0.7, y + h * k * 0.5, x + w * k * 0.9, y + h * k);
    c.quadraticCurveTo(x + w * k * 0.15, y + h * k * 0.45, x, y + 0.5);
    c.fill();
  }
}
/** Mist lying along a height. */
export function mist(s: Stage, c: Ctx, y: number, h: number, color: string, a = 0.7): void {
  const g = c.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  g.addColorStop(0, see(color, 0));
  g.addColorStop(0.5, see(color, a));
  g.addColorStop(1, see(color, 0));
  c.fillStyle = g;
  c.fillRect(s.x0, y - h / 2, s.x1 - s.x0, h);
}

/** Long flat clouds. */
export function streaks(s: Stage, c: Ctx, y: number, h: number, n: number, w: number, color: string, a = 0.5): void {
  for (let i = 0; i < n; i++) {
    const cw = w * between(s, 0.45, 1.3), ch = cw * between(s, 0.018, 0.04), x = between(s, s.x0, s.x1), cy = y + between(s, -h / 2, h / 2);
    c.fillStyle = see(color, a * between(s, 0.5, 1));
    c.beginPath();
    c.ellipse(x, cy, cw / 2, ch, 0, 0, TAU);
    c.ellipse(x + cw * between(s, -0.2, 0.2), cy - ch * 0.9, cw * 0.28, ch * 0.9, 0, 0, TAU);
    c.fill();
  }
}
/** A heaped cloud with a flat base and its lit side to the left. */
export function cloud(s: Stage, c: Ctx, x: number, y: number, w: number, color: string, lit: string): void {
  const n = 7;
  const puffs = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1), r = w * (0.07 + 0.12 * Math.sin(Math.PI * (0.08 + t * 0.84))) * between(s, 0.8, 1.25);
    return [x - w / 2 + t * w, y - r * 0.55, r] as const;
  });
  const heap = (dx: number, dy: number) => {
    c.beginPath();
    for (const [px, py, r] of puffs) {
      c.moveTo(px + dx + r, py + dy);
      c.arc(px + dx, py + dy, r, 0, TAU);
    }
  };
  c.save();
  c.beginPath();
  c.rect(x - w, y - w, w * 2, w);
  c.clip();
  heap(0, 0);
  c.fillStyle = lit;
  c.fill();
  c.clip();
  heap(w * 0.018, w * 0.03);
  c.fillStyle = color;
  c.fill();
  c.restore();
}

/** Adds a conifer to the path being drawn. */
export function pine(s: Stage, c: Ctx, x: number, y: number, h: number, slim = 1): void {
  const n = Math.max(4, Math.min(11, Math.round(h / (s.u * 1.7)))), half = h * 0.19 * slim;
  const side = (dir: 1 | -1) => Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n;
    return [x + dir * half * (0.1 + 0.9 * t ** 0.9) * between(s, 0.82, 1.14), y - h + h * 0.93 * t] as const;
  });
  const right = side(1), left = side(-1), lift = (h / n) * 0.32;
  c.moveTo(x, y - h);
  for (const [px, py] of right) {
    c.quadraticCurveTo(x + (px - x) * 0.35, py - lift * 1.3, px, py);
    c.lineTo(x + (px - x) * 0.4, py - lift * 0.7);
  }
  c.lineTo(x + h * 0.014, y - h * 0.08);
  c.lineTo(x + h * 0.014, y);
  c.lineTo(x - h * 0.014, y);
  c.lineTo(x - h * 0.014, y - h * 0.08);
  for (const [px, py] of left.reverse()) {
    c.lineTo(x + (px - x) * 0.4, py - lift * 0.7);
    c.lineTo(px, py);
    c.quadraticCurveTo(x + (px - x) * 0.35, py - lift * 1.3, x + (px - x) * 0.18, py - lift * 2.4);
  }
  c.closePath();
}
/** A stand of conifers along the ground. */
export function pines(s: Stage, c: Ctx, line: Ground, x0: number, x1: number, h: number, gap: number, color: string, vary = 0.35): void {
  c.fillStyle = color;
  c.beginPath();
  for (let x = x0; x < x1; x += gap * between(s, 0.55, 1.45)) pine(s, c, x, line(x) + h * 0.04, h * between(s, 1 - vary, 1 + vary), between(s, 0.85, 1.2));
  c.fill();
}

/** A round-headed tree with its lit side to the left. */
export function leafy(s: Stage, c: Ctx, x: number, y: number, h: number, color: string, lit: string, trunk: string): void {
  c.fillStyle = trunk;
  c.beginPath();
  c.moveTo(x - h * 0.03, y);
  c.lineTo(x - h * 0.014, y - h * 0.5);
  c.lineTo(x + h * 0.014, y - h * 0.5);
  c.lineTo(x + h * 0.034, y);
  c.fill();
  const r = h * 0.3;
  const puffs = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * TAU, d = i % 3 ? 0.62 : 0.3;
    return [x + Math.cos(a) * r * d * 1.12, y - h * 0.64 + Math.sin(a) * r * d * 0.95, r * between(s, 0.44, 0.66)] as const;
  });
  const heap = (dx: number, dy: number, k = 1) => {
    c.beginPath();
    for (const [px, py, pr] of puffs) {
      c.moveTo(px + dx + pr * k, py + dy);
      c.arc(px + dx, py + dy, pr * k, 0, TAU);
    }
  };
  c.save();
  heap(0, 0);
  c.fillStyle = color;
  c.fill();
  c.clip();
  heap(-r * 0.24, -r * 0.3, 0.82);
  c.fillStyle = lit;
  c.fill();
  c.restore();
}
/** A tree without its leaves. */
export function bare(s: Stage, c: Ctx, x: number, y: number, h: number, color: string): void {
  c.strokeStyle = color;
  c.lineCap = 'round';
  const grow = (x0: number, y0: number, len: number, a: number, w: number, left: number) => {
    const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
    c.lineWidth = Math.max(0.5, w);
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo((x0 + x1) / 2 + len * between(s, -0.08, 0.08), (y0 + y1) / 2, x1, y1);
    c.stroke();
    if (!left) return;
    const n = left > 3 ? 2 : 3;
    for (let i = 0; i < n; i++) grow(x1, y1, len * between(s, 0.62, 0.82), a + (i - (n - 1) / 2) * between(s, 0.42, 0.72) + between(s, -0.12, 0.12), w * 0.62, left - 1);
  };
  grow(x, y, h * 0.3, -Math.PI / 2 + between(s, -0.06, 0.06), h * 0.045, 4);
}
/** Blades along the nearest ground. */
export function grass(s: Stage, c: Ctx, line: Ground, h: number, gap: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  for (let x = s.x0; x < s.x1; x += gap * between(s, 0.5, 1.5)) {
    const y = line(x) + h * 0.12, top = h * between(s, 0.5, 1.25), lean = top * between(s, -0.25, 0.5), w = Math.max(0.6, h * 0.05);
    c.moveTo(x - w, y);
    c.quadraticCurveTo(x, y - top * 0.55, x + lean, y - top);
    c.quadraticCurveTo(x + w * 1.6, y - top * 0.5, x + w, y);
  }
  c.fill();
}

/** Water from a height down, with light lying on it. */
export function water(s: Stage, c: Ctx, y: number, top: string, bottom: string, light: string, a = 0.35, to = s.y1): void {
  wash(s, c, y, to, top, bottom);
  c.fillStyle = light;
  for (let i = 0; i < 90; i++) {
    const t = s.rnd() ** 1.8, yy = y + 2 + t * (to - y) * 0.8, w = (s.w * 0.02 + t * s.w * 0.14) * between(s, 0.4, 1.4);
    c.globalAlpha = a * between(s, 0.15, 0.7) * (1 - t * 0.6);
    c.beginPath();
    c.ellipse(between(s, s.x0, s.x1), yy, w / 2, Math.max(0.5, (0.4 + t * 2.2) * s.u * 0.16), 0, 0, TAU);
    c.fill();
  }
  c.globalAlpha = 1;
}
/** The path of light under a sun, moon or lamp. */
export function shine(s: Stage, c: Ctx, x: number, y: number, h: number, w: number, color: string, a = 0.7): void {
  c.fillStyle = color;
  for (let i = 0; i < 46; i++) {
    const t = i / 46, yy = y + 1 + t ** 1.3 * h, half = w * (0.25 + t * 0.9) * between(s, 0.35, 1) * 0.5;
    c.globalAlpha = a * (1 - t) ** 0.8 * between(s, 0.5, 1);
    c.beginPath();
    c.ellipse(x + between(s, -0.3, 0.3) * w * (0.3 + t), yy, half, Math.max(0.5, s.u * (0.12 + t * 0.3)), 0, 0, TAU);
    c.fill();
  }
  c.globalAlpha = 1;
}

/** Draws in a thing's own units: `k` pixels each, standing at x, y. */
export function at(c: Ctx, x: number, y: number, k: number, draw: () => void, flip = false): void {
  c.save();
  c.translate(x, y);
  c.scale(flip ? -k : k, k);
  draw();
  c.restore();
}
const paths = new Map<string, Path2D>();
const pathOf = (d: string) => paths.get(d) ?? paths.set(d, new Path2D(d)).get(d)!;
export const fill = (c: Ctx, color: string | CanvasGradient, ...shapes: string[]): void => {
  c.fillStyle = color;
  for (const d of shapes) c.fill(pathOf(d));
};
export const stroke = (c: Ctx, color: string, w: number, ...shapes: string[]): void => {
  c.strokeStyle = color;
  c.lineWidth = w;
  for (const d of shapes) c.stroke(pathOf(d));
};
export const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number): void => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};

/* ---- The night sky, as it really is around the North Star ---- */

/** Right ascension in hours and declination in degrees. */
const DIPPER: [number, number][] = [[13.792, 49.31], [13.399, 54.93], [12.9, 55.96], [12.257, 57.03], [11.897, 53.69], [11.031, 56.38], [11.062, 61.75]];
const LITTLE: [number, number][] = [[2.53, 89.26], [17.537, 86.59], [16.766, 82.04], [15.734, 77.79], [14.845, 74.16], [15.345, 71.83], [16.292, 75.76]];
const QUEEN: [number, number][] = [[0.153, 59.15], [0.675, 56.54], [0.945, 60.72], [1.43, 60.24], [1.907, 63.67]];

export interface Night {
  /** Where the North Star stands, and how many pixels a degree of sky takes. */
  x: number;
  y: number;
  k: number;
  /** How far the sky has turned, in hours. */
  turn: number;
}
const inSky = ({ x, y, k, turn }: Night, [ra, dec]: [number, number]): Point => {
  const a = ((ra + turn) / 24) * TAU, r = k * (360 / Math.PI) * Math.tan(((90 - dec) * Math.PI) / 360);
  // Facing north, hours run clockwise. At `turn` -13 the Dipper hangs below the North Star, as on an autumn evening.
  return [x - Math.sin(a) * r, y + Math.cos(a) * r];
};
/** Stars, with the Big Dipper and the North Star in their true places. */
export function stars(s: Stage, c: Ctx, night: Night, low: number, n = 260, color = '#f4f7ff'): void {
  const twinkling: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const y = s.y0 + (low - s.y0) * s.rnd() ** 0.9, x = between(s, s.x0, s.x1), r = s.u * 0.1 * (0.6 + 1.3 * s.rnd() ** 5) + 0.25;
    c.globalAlpha = between(s, 0.25, 0.85) * Math.min(1, ((low - y) / (low - s.y0)) * 2.4);
    disc(c, x, y, r, color);
    if (i % 9 === 0) twinkling.push([x, y, r]);
  }
  c.globalAlpha = 1;
  const bright = (list: [number, number][], r: number, a = 1) => list.map((star) => {
    const p = inSky(night, star);
    c.globalAlpha = a;
    glow(c, p[0], p[1], r * 5, color, 0.35);
    disc(c, p[0], p[1], r, color);
    c.globalAlpha = 1;
    return p;
  });
  s.points.dipper = bright(DIPPER, s.u * 0.36);
  s.points.north = [bright(LITTLE, s.u * 0.17, 0.75)[0]];
  bright(QUEEN, s.u * 0.2, 0.8);
  const [north] = s.points.north;
  glow(c, ...north, s.u * 3, color, 0.5);
  disc(c, ...north, s.u * 0.44, '#ffffff');
  s.moving.push({ kind: 'stars', list: [...twinkling, ...s.points.dipper.map((p): [number, number, number] => [...p, s.u * 0.36])] });
}
