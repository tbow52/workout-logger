import { seeded } from '../../sample/seeded';
import { TAU, type Ctx, type Moving } from './kit';

/**
 * Weather, smoke and birds, drawn over a picture on a canvas of their own. Lights and stars aren't
 * here: those only fade, which the browser can do without drawing anything.
 */
export interface Air {
  /** Draws one moment. `on` is how far along each cue is, from 0 to 1. */
  draw(seconds: number, on: (cue: string) => number): void;
  /** False when there is nothing to draw, so the canvas can be left out. */
  busy: boolean;
}

interface Size {
  w: number;
  h: number;
  dpr: number;
}

type Painter = (c: Ctx, t: number, on: (cue: string) => number) => void;

const wrap = (v: number, size: number) => ((v % size) + size) % size;

/** A soft round puff, drawn once and then stamped. */
function puff(color: string): HTMLCanvasElement {
  const size = 96, el = document.createElement('canvas');
  el.width = el.height = size;
  const c = el.getContext('2d')!, g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, `${color}ff`);
  g.addColorStop(0.45, `${color}9c`);
  g.addColorStop(1, `${color}00`);
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  return el;
}

function painter(m: Moving, { w, h }: Size, rnd: () => number): Painter | undefined {
  const some = (a: number, b: number) => a + (b - a) * rnd();
  const scale = Math.min(w, h) / 400;
  switch (m.kind) {
    case 'snow': {
      const wind = m.wind ?? 0.2, flakes = Array.from({ length: m.n }, (_, i) => ({ x: rnd() * w * 1.1, y: rnd() * h, r: some(0.7, 2.1) * Math.max(0.8, scale), v: some(0.55, 1.25), p: rnd() * TAU, near: i % 3 }));
      return (c, t) => {
        c.fillStyle = '#ffffff';
        for (let near = 0; near < 3; near++) {
          c.globalAlpha = 0.45 + near * 0.2;
          c.beginPath();
          for (const f of flakes) {
            if (f.near !== near) continue;
            const fall = (26 + near * 16) * f.v * Math.max(1, scale * 0.8);
            const x = wrap(f.x + t * fall * wind + Math.sin(t * 0.7 * f.v + f.p) * 9, w * 1.1) - w * 0.05, y = wrap(f.y + t * fall, h + 20) - 10, r = f.r * (0.7 + near * 0.35);
            c.moveTo(x + r, y);
            c.arc(x, y, r, 0, TAU);
          }
          c.fill();
        }
      };
    }
    case 'rain': {
      const drops = Array.from({ length: m.n }, () => ({ x: rnd() * w * 1.15, y: rnd() * h, v: some(0.8, 1.25), l: some(9, 20) * Math.max(0.9, scale) }));
      return (c, t) => {
        c.strokeStyle = '#dfe6e2';
        c.globalAlpha = 0.34;
        c.lineWidth = Math.max(0.8, scale * 0.9);
        c.beginPath();
        for (const d of drops) {
          const y = wrap(d.y + t * 620 * d.v, h + 40) - 20, x = wrap(d.x - t * 95 * d.v, w * 1.15) - w * 0.07;
          c.moveTo(x, y);
          c.lineTo(x - d.l * 0.16, y + d.l);
        }
        c.stroke();
      };
    }
    case 'smoke': {
      const stamp = puff(m.color), n = 15, rise = m.rise ?? 1, fade = m.fade ?? 0.8, life = 8.5;
      const puffs = Array.from({ length: n }, (_, i) => ({ at: i / n, p: rnd() * TAU, k: some(0.8, 1.25) }));
      return (c, t) => {
        for (const p of puffs) {
          const a = wrap(t / life + p.at, 1), s = m.size * p.k * (0.9 + a * 5.2);
          const x = m.x + m.wind * m.size * 7.5 * a ** 1.25 + Math.sin(t * 0.5 + p.p + a * 4) * m.size * 0.5 * a, y = m.y - m.size * 11 * rise * a ** 0.82;
          c.globalAlpha = fade * Math.min(1, a * 9) * (1 - a) ** 1.25;
          c.drawImage(stamp, x - s, y - s, s * 2, s * 2);
        }
      };
    }
    case 'sparks': {
      const list = Array.from({ length: 13 }, () => ({ at: rnd(), p: rnd() * TAU, v: some(0.7, 1.4), x: some(-1, 1) }));
      return (c, t) => {
        c.fillStyle = '#ffc067';
        for (const s of list) {
          const a = wrap(t * 0.26 * s.v + s.at, 1);
          c.globalAlpha = (1 - a) ** 1.3;
          c.beginPath();
          c.arc(m.x + s.x * m.size * 7 + Math.sin(a * 7 + s.p) * m.size * 9 * a, m.y - a * m.size * 75, m.size * (1.1 - a * 0.5), 0, TAU);
          c.fill();
        }
      };
    }
    case 'leaves': {
      const list = Array.from({ length: m.n }, (_, i) => ({ x: rnd() * w, y: rnd() * h, v: some(0.7, 1.4), p: rnd() * TAU, r: some(2.4, 4.6) * Math.max(0.8, scale), color: m.colors[i % m.colors.length] }));
      return (c, t) => {
        c.globalAlpha = 0.95;
        for (const l of list) {
          const y = wrap(l.y + t * 24 * l.v, h * 0.86), x = wrap(l.x + t * 13 * l.v + Math.sin(t * 1.1 * l.v + l.p) * 20, w + 40) - 20;
          c.save();
          c.translate(x, y);
          c.rotate(Math.sin(t * 1.4 * l.v + l.p) * 1.1 + l.p);
          c.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(t * 1.9 * l.v + l.p)));
          c.fillStyle = l.color;
          c.beginPath();
          c.moveTo(-l.r, 0);
          c.quadraticCurveTo(0, -l.r * 0.95, l.r * 1.15, 0);
          c.quadraticCurveTo(0, l.r * 0.95, -l.r, 0);
          c.fill();
          c.restore();
        }
      };
    }
    case 'gulls': {
      const list = Array.from({ length: m.n }, () => ({ rx: some(8, 22), ry: some(2, 6), v: some(0.14, 0.26) * (rnd() < 0.5 ? -1 : 1), p: rnd() * TAU, flap: some(4.5, 6.5), k: some(0.7, 1.2), x: some(-14, 14), y: some(-8, 8) }));
      return (c, t) => {
        c.strokeStyle = m.color;
        c.lineCap = 'round';
        c.globalAlpha = 0.95;
        for (const g of list) {
          const a = t * g.v + g.p, s = m.size * g.k, x = m.x + (g.x + Math.cos(a) * g.rx) * m.size, y = m.y + (g.y + Math.sin(a * 1.4) * g.ry) * m.size;
          // They glide for a while between beats of the wings.
          const beat = Math.sin(t * 0.55 + g.p) > 0.2 ? Math.sin(t * g.flap + g.p) * 0.5 : 0.12;
          c.lineWidth = Math.max(1, s * 0.26);
          c.beginPath();
          c.moveTo(x - s * 1.7, y - s * (0.45 + beat));
          c.quadraticCurveTo(x - s * 0.7, y - s * (0.75 + beat * 0.6), x, y);
          c.quadraticCurveTo(x + s * 0.7, y - s * (0.75 + beat * 0.6), x + s * 1.7, y - s * (0.45 + beat));
          c.stroke();
        }
      };
    }
    case 'glints': {
      const list = Array.from({ length: m.n }, () => { const d = rnd(); return { x: m.x + some(-0.5, 0.5) * m.w * (0.5 + d * 0.5), y: m.y + d * m.h, l: some(3, 9) * (0.5 + d), p: rnd() * TAU, v: some(0.8, 1.9) }; });
      return (c, t) => {
        c.fillStyle = m.color;
        for (const g of list) {
          c.globalAlpha = Math.max(0, Math.sin(t * g.v + g.p)) ** 2 * 0.85;
          c.beginPath();
          c.ellipse(g.x, g.y, g.l, Math.max(0.6, g.l * 0.09), 0, 0, TAU);
          c.fill();
        }
      };
    }
    case 'swarm': {
      const list = Array.from({ length: m.n }, () => ({ x: rnd(), y: rnd() ** 0.8, v: some(0.7, 1.5), p: rnd() * TAU, s: some(1.6, 4.4) * Math.max(0.8, scale), at: rnd() }));
      return (c, t, on) => {
        const here = on(m.cue);
        if (here <= 0) return;
        c.strokeStyle = '#3a3518';
        c.lineCap = 'round';
        // A brown haze first, and then the insects themselves.
        const haze = c.createLinearGradient(0, 0, 0, h * 0.7);
        haze.addColorStop(0, '#4a431f00');
        haze.addColorStop(0.5, '#4a431f');
        haze.addColorStop(1, '#4a431f00');
        c.globalAlpha = here * 0.34;
        c.fillStyle = haze;
        c.fillRect(-w * 0.06, 0, w * 1.12, h * 0.7);
        for (let size = 0; size < 3; size++) {
          c.globalAlpha = 0.5 + size * 0.2;
          c.lineWidth = (0.9 + size * 0.5) * Math.max(0.8, scale);
          c.beginPath();
          for (const g of list) {
            if (g.at > here || Math.floor(g.p) % 3 !== size) continue;
            const x = wrap(g.x * w + t * 70 * g.v * (0.6 + size * 0.35), w * 1.1) - w * 0.05, y = h * (0.04 + g.y * 0.56) + Math.sin(t * 3.1 * g.v + g.p) * 8 + Math.sin(t * 0.8 + g.p) * 16;
            const tilt = Math.sin(t * 7 * g.v + g.p) * 0.5, l = g.s * (0.8 + size * 0.5);
            c.moveTo(x - l, y + l * tilt);
            c.lineTo(x + l, y - l * tilt);
          }
          c.stroke();
        }
      };
    }
    default: return undefined;
  }
}

/** Gets a picture's weather ready on its own canvas. */
export function air(canvas: HTMLCanvasElement, moving: Moving[], size: Size, origin: { x: number; y: number }): Air {
  const rnd = seeded(moving.length * 97 + 13);
  const painters = moving.map((m) => painter(m, size, rnd)).filter((p) => !!p);
  if (!painters.length) return { busy: false, draw: () => undefined };
  const c = canvas.getContext('2d')!;
  return {
    busy: true,
    draw(t, on) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.setTransform(size.dpr, 0, 0, size.dpr, origin.x * size.dpr, origin.y * size.dpr);
      for (const p of painters) p(c, t, on);
      c.globalAlpha = 1;
    },
  };
}
