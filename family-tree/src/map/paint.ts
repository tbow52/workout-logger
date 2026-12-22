import type { ZoomTransform } from 'd3-zoom';
import { INK, partColors } from '../theme';
import type { Flow, Mark, Stop } from './marks';
import type { Box, Shape, World } from './world';

const LAND = { light: '#e6e6e1', dark: '#2b2e35' };
const FONT = '"Instrument Sans Variable", system-ui, sans-serif';

export interface View {
  t: ZoomTransform;
  w: number;
  h: number;
  dpr: number;
  dark: boolean;
}

const inView = ({ t, w, h }: View, [x0, y0, x1, y1]: Box): boolean =>
  t.applyX(x1) > 0 && t.applyX(x0) < w && t.applyY(y1) > 0 && t.applyY(y0) < h;

/** Land, borders and lakes. */
export function paintLand(ctx: CanvasRenderingContext2D, world: World | undefined, v: View): void {
  const mode = v.dark ? 'dark' : 'light';
  const { t, dpr } = v;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!world) return;
  ctx.setTransform(dpr * t.k, 0, 0, dpr * t.k, dpr * t.x, dpr * t.y);
  ctx.lineJoin = 'round';
  const draw = (shapes: Shape[], fill: string | undefined, line: number) => {
    ctx.lineWidth = line / t.k;
    for (const s of shapes) {
      if (!inView(v, s.box)) continue;
      if (fill) ctx.fill(s.path);
      if (line) ctx.stroke(s.path);
    }
  };
  ctx.fillStyle = LAND[mode];
  ctx.strokeStyle = INK[mode].bg;
  if (t.k < 1.7 || !world.near) {
    draw(world.far, 'land', 0.8);
    return;
  }
  draw(world.near, 'land', 1.3);
  ctx.fillStyle = INK[mode].bg;
  draw(world.lakes!.filter((s) => (s.box[2] - s.box[0]) * t.k > 2), 'water', 0);
  ctx.fillStyle = LAND[mode];
  draw(world.states!, 'land', t.k < 4 ? 0.7 : 1.3);
  if (t.k >= 14 && world.counties) {
    ctx.globalAlpha = 0.75;
    draw(world.counties, undefined, 0.6);
    ctx.globalAlpha = 1;
  }
}

export interface Trip {
  stops: Stop[];
  /** Index into the colours by line. */
  part: number;
  /** Beside each stop: the place, and the years it comes up in their life. */
  names: { name: string; years: string }[];
}
export interface Scene extends View {
  world?: World;
  marks: Mark[];
  flows: Flow[];
  /** What to write beside each mark. */
  label: (m: Mark) => string;
  hover?: Mark;
  /** Places whose mark is ringed. */
  chosen?: Set<string>;
  /** One person's life, drawn over everything else. */
  trip?: Trip;
}

type Rect = [x: number, y: number, w: number, h: number];
const clash = (a: Rect, b: Rect) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

export function paintMarks(ctx: CanvasRenderingContext2D, s: Scene): void {
  const mode = s.dark ? 'dark' : 'light';
  const ink = INK[mode], colors = partColors(mode);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  ctx.lineJoin = 'round';
  ctx.textBaseline = 'middle';
  const at = (p: { x: number; y: number }): [number, number] => s.t.apply([p.x, p.y]);
  // The zoom buttons sit in the top right corner.
  const taken: Rect[] = [[s.w - 62, 0, 62, 140]];
  const free = (r: Rect) => r[0] > 2 && r[0] + r[2] < s.w - 2 && r[1] > 2 && r[1] + r[3] < s.h - 2 && !taken.some((x) => clash(r, x));

  /** Writes a name beside a dot, on whichever side has room. */
  const names: (() => void)[] = [];
  const name = (text: string, x: number, y: number, r: number, small?: string): boolean => {
    ctx.font = `620 14px ${FONT}`;
    let w = ctx.measureText(text).width;
    if (small) {
      ctx.font = `450 13px ${FONT}`;
      w = Math.max(w, ctx.measureText(small).width);
    }
    const h = small ? 34 : 18;
    const spots: [number, number][] = [[x + r + 6, y - h / 2], [x - r - 6 - w, y - h / 2], [x - w / 2, y + r + 4], [x - w / 2, y - r - 4 - h]];
    const spot = spots.find(([a, b]) => free([a - 2, b, w + 4, h]));
    if (!spot) return false;
    taken.push([spot[0] - 2, spot[1], w + 4, h]);
    names.push(() => {
      ctx.textAlign = 'left';
      ctx.strokeStyle = ink.bg;
      ctx.lineWidth = 4;
      const write = (what: string, dy: number, font: string, color: string) => {
        ctx.font = font;
        ctx.fillStyle = color;
        ctx.strokeText(what, spot[0], spot[1] + dy);
        ctx.fillText(what, spot[0], spot[1] + dy);
      };
      write(text, 9, `620 14px ${FONT}`, ink.ink);
      if (small) write(small, 26, `450 13px ${FONT}`, ink.quiet);
    });
    return true;
  };

  const marks = s.marks.map((m) => ({ m, p: at(m) })).filter(({ m, p }) => p[0] > -m.r && p[0] < s.w + m.r && p[1] > -m.r && p[1] < s.h + m.r);
  if (s.trip) {
    const stops = s.trip.stops.map((x) => at(x));
    for (const [x, y] of stops) taken.push([x - 9, y - 9, 18, 18]);
    // The same place can come up twice in a life, and gets one name.
    const seen = new Set<string>();
    s.trip.stops.forEach((stop, i) => {
      if (seen.has(stop.place)) return;
      seen.add(stop.place);
      const n = s.trip!.names[i];
      name(n.name, ...stops[i], 9, n.years);
    });
  } else {
    for (const { m, p: [x, y] } of marks) taken.push([x - m.r, y - m.r, m.r * 2, m.r * 2]);
    const order = [...marks].sort((a, b) => Number(b.m === s.hover) - Number(a.m === s.hover) || b.m.people.size - a.m.people.size);
    let left = Math.max(12, Math.round((s.w * s.h) / 16000));
    for (const { m, p: [x, y] } of order) if (left > 0 && name(s.label(m), x, y, m.r)) left--;
  }
  landNames(ctx, s, free, taken, ink.quiet);

  ctx.globalAlpha = s.trip ? 0 : 0.62;
  if (!s.trip) for (const f of s.flows) comet(ctx, at(f.a), at(f.b), Math.min(11, 1.6 + 1.05 * Math.sqrt(f.n)), colors[f.part], f.a.r, f.b.r);
  ctx.globalAlpha = 1;

  if (s.trip) {
    ctx.globalAlpha = 0.22;
    for (const { m, p } of marks) dot(ctx, p, m, colors, ink, false);
    ctx.globalAlpha = 1;
    const stops = s.trip.stops.map((x) => at(x));
    for (let i = 1; i < stops.length; i++) comet(ctx, stops[i - 1], stops[i], 6, colors[s.trip.part], 8, 8);
    for (const [x, y] of stops) {
      disc(ctx, x, y, 9.5, ink.bg);
      disc(ctx, x, y, 7.5, colors[s.trip.part]);
    }
  } else {
    for (const { m, p } of [...marks].reverse()) {
      dot(ctx, p, m, colors, ink, true);
      if (m === s.hover || m.spots.some((x) => s.chosen?.has(x.id))) {
        ctx.beginPath();
        ctx.arc(...p, m.r + 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = ink.ink;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }
  names.forEach((write) => write());
}

function landNames(ctx: CanvasRenderingContext2D, s: Scene, free: (r: Rect) => boolean, taken: Rect[], color: string): void {
  if (!s.world) return;
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  const write = (shapes: Shape[], font: string, alpha: number) => {
    ctx.font = font;
    ctx.globalAlpha = alpha;
    for (const x of shapes) {
      const wide = x.room * s.t.k;
      if (wide < 34 || !inView(s, x.box)) continue;
      const w = ctx.measureText(x.name).width;
      const [px, py] = s.t.apply(x.at);
      const r: Rect = [px - w / 2 - 3, py - 9, w + 6, 18];
      if (w > wide * 0.9 || !free(r)) continue;
      taken.push(r);
      ctx.fillText(x.name, px, py);
    }
    ctx.globalAlpha = 1;
  };
  const states = s.world.states ?? [];
  if (s.t.k > 60 && s.world.counties) write(s.world.counties, `450 13px ${FONT}`, 0.9);
  if (s.t.k > 3.4) write(states, `540 13px ${FONT}`, 1);
  write(s.t.k > 3.4 && states.length ? s.world.near ?? s.world.far : s.world.far, `540 13px ${FONT}`, 1);
}

const disc = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
};

/** One person is a plain dot. More people make a ring split by line, with the number inside. */
function dot(ctx: CanvasRenderingContext2D, [x, y]: [number, number], m: Mark, colors: string[], ink: (typeof INK)['light'], count: boolean): void {
  const n = m.people.size;
  disc(ctx, x, y, m.r + 1.5, ink.bg);
  const total = m.parts.reduce((a, b) => a + b, 0) || 1;
  const some = m.parts.filter((p) => p > 0).length;
  const thick = n < 2 ? m.r : Math.max(3.5, m.r * 0.24);
  const gap = some > 1 ? 1.6 / m.r : 0;
  let a = -Math.PI / 2;
  m.parts.forEach((p, i) => {
    if (!p) return;
    const b = a + (p / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(x, y, m.r - thick / 2, a + gap / 2, Math.max(a + gap / 2 + 0.02, b - gap / 2));
    ctx.strokeStyle = colors[i];
    ctx.lineWidth = thick;
    ctx.stroke();
    a = b;
  });
  if (n < 2 || !count) return;
  ctx.textAlign = 'center';
  ctx.fillStyle = ink.ink;
  ctx.font = `620 ${m.r > 24 ? 15 : 13}px ${FONT}`;
  ctx.fillText(String(n), x, y + 0.5);
}

/** A curve that widens toward where people arrived. */
function comet(ctx: CanvasRenderingContext2D, [x0, y0]: [number, number], [x1, y1]: [number, number], width: number, color: string, ra: number, rb: number): void {
  const d = Math.hypot(x1 - x0, y1 - y0);
  if (d < ra + rb + 4 || d > 30000) return;
  const [nx, ny] = [-(y1 - y0) / d, (x1 - x0) / d];
  const bend = Math.min(d * 0.16, 170);
  const [cx, cy] = [(x0 + x1) / 2 + nx * -bend, (y0 + y1) / 2 + ny * -bend];
  const steps = Math.min(48, Math.max(10, Math.round(d / 14)));
  const left: [number, number][] = [], right: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const [x, y] = [u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1];
    const [dx, dy] = [2 * u * (cx - x0) + 2 * t * (x1 - cx), 2 * u * (cy - y0) + 2 * t * (y1 - cy)];
    const len = Math.hypot(dx, dy) || 1;
    const half = 0.35 + (width / 2 - 0.35) * t;
    left.push([x - (dy / len) * half, y + (dx / len) * half]);
    right.push([x + (dy / len) * half, y - (dx / len) * half]);
  }
  ctx.beginPath();
  left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  right.reverse().forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}
