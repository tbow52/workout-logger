import { seeded } from '../../sample/seeded';
import {
  at, bare, between, box, cloud, disc, fill, folds, glow, grass, hill, land, leafy, mist, mix, pickOf, pine, pines, rolling, see, shine, stars, streaks, stroke, trace, wash, water, TAU,
  type Ctx, type Ground, type Layout, type Night, type Stage,
} from './kit';
import { canoe, car, derrick, engine, house, liftBridge, oreBoat, person, pole, poly, ship, shovel, sleigh, steamer, tent, wagon } from './things';

/** The pictures a story can use, by name. */
export interface Size {
  w: number;
  h: number;
  layout: Layout;
}

const HORIZON: Record<Layout, number> = { tall: 0.47, wide: 0.62, card: 0.66 };
/** How far past the edges each layer is painted. */
export const BLEED = 0.05;

export function stageFor(name: string, mood: string | undefined, { w, h, layout }: Size, layers: [Ctx, Ctx, Ctx]): Stage {
  const u = Math.min(layout === 'tall' ? w / 100 : w / 160, h / 110), hy = Math.round(h * HORIZON[layout]);
  let seed = 7;
  for (const ch of `${name}${mood ?? ''}`) seed = Math.imul(seed, 31) + ch.charCodeAt(0);
  const [back, mid, front] = layers;
  return {
    w, h, layout, u, cx: layout === 'wide' ? w * 0.66 : w * 0.5, hy, gy: hy + u * 5, fy: hy + u * (layout === 'tall' ? 19 : 25),
    x0: -w * BLEED, x1: w * (1 + BLEED), y0: -h * BLEED, y1: h * (1 + BLEED), back, mid, front, mood, rnd: seeded(seed), moving: [], points: {},
  };
}

/** Where the North Star stands in a picture's sky, with the Dipper below it. */
const northSky = (s: Stage, turn = -13, high = 0.2): Night => {
  const y = s.hy * high, room = s.hy - y;
  return { x: s.cx + s.u * 6, y, k: Math.min((room * 0.8) / 41, s.u * 1.55), turn };
};
const ground = (y: number): Ground => () => y;

/* ---- The night, harbors, farms and towns ---- */

function sky(s: Stage): void {
  const { back: b, mid: m, front: f, u, hy } = s;
  wash(s, b, s.y0, hy + 2, '#08131f', '#0d2434', '#17414f', '#2f6a6d', '#6f9a8a');
  stars(s, b, northSky(s), hy - u * 4);
  const far = rolling(s, hy - u * 2.4, u * 1.4, s.w * 0.9);
  land(s, b, far, '#1d4650', '#163842');
  pines(s, b, far, s.x0, s.x1, u * 3.4, u * 1.3, '#173a44');
  water(s, m, hy, '#3d7272', '#07121b', '#a8cbb8', 0.3);
  mist(s, m, hy, u * 5, '#8fb5a4', 0.34);
  const shore = rolling(s, hy + u * 9, u * 1, s.w * 0.6), left = (x: number) => shore(x) + Math.max(0, (x - s.cx + s.w * 0.2) / u) ** 1.2 * u * 0.16;
  land(s, m, left, '#0a1c24', '#060d13');
  pines(s, m, left, s.x0, s.cx - s.w * 0.14, u * 21, u * 4.6, '#0a1c24');
  const right: Ground = (x) => shore(x) + u * 7 + Math.max(0, (s.cx + s.w * 0.24 - x) / u) ** 1.2 * u * 0.2;
  land(s, f, right, '#060f16', '#04080c');
  pines(s, f, right, s.cx + s.w * 0.25, s.x1, u * 30, u * 6.5, '#060f16');
}

/* ---- Ships and water ---- */

function harbor(s: Stage): void {
  if (s.mood === 'steam') return winterHarbor(s);
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#7f9db0', '#a9bcc0', '#dccfb4', '#f0c995');
  glow(b, cx - u * 26, hy - u * 9, u * 46, '#ffe2ae', 0.75);
  disc(b, cx - u * 26, hy - u * 9, u * 3.6, '#fff3d4');
  streaks(s, b, hy - u * 46, u * 40, 9, s.w * 0.6, '#f6e3c6', 0.5);
  // Spires and gables across the water, pale with distance.
  const town = '#a79f97';
  b.fillStyle = town;
  for (let x = s.x0; x < s.x1; x += u * 5) {
    const w = u * between(s, 4.4, 6.4), h = u * between(s, 5, 9.5);
    b.beginPath();
    b.moveTo(x, hy);
    b.lineTo(x, hy - h);
    b.lineTo(x + w / 2, hy - h - u * between(s, 2, 4));
    b.lineTo(x + w, hy - h);
    b.lineTo(x + w, hy);
    b.fill();
  }
  const spire = (x: number, h: number, k: number) => at(b, x, hy, u * k, () => {
    box(b, town, -2.2, -h * 0.55, 4.4, h * 0.55);
    fill(b, town, `M-3 ${-h * 0.55} L-1.6 ${-h * 0.66} L-2 ${-h * 0.69} L0 ${-h} L2 ${-h * 0.69} L1.6 ${-h * 0.66} L3 ${-h * 0.55}Z`);
  });
  spire(cx - u * 41, 27, 1);
  spire(cx + u * 9, 33, 1);
  spire(cx + u * 27, 24, 1);
  spire(cx + u * 52, 30, 1);
  mist(s, b, hy - u * 2, u * 14, '#f3d9b4', 0.75);

  water(s, m, hy, '#d8bd97', '#31434e', '#fff0d2', 0.42);
  shine(s, m, cx - u * 26, hy, u * 24, u * 11, '#fff4d8', 0.85);
  // Another ship further out, then the one that is leaving.
  m.globalAlpha = 0.55;
  at(m, cx - u * 37, hy + u * 2, u * 0.3, () => ship(m, '#5d5f60', '#c9bca5', '#b3a792', '#6a665f', false));
  m.globalAlpha = 1;
  const y = hy + u * 11;
  m.globalAlpha = 0.35;
  at(m, cx + u * 6, y + u * 1, u * 0.78, () => { m.scale(1, -0.28); ship(m, '#26323a', '#3b464c', '#3b464c', '#2c3840', false); });
  m.globalAlpha = 1;
  at(m, cx + u * 6, y, u * 0.78, () => ship(m, '#232a30', '#e9dcc0', '#c8b797', '#3c332c', false));

  // The quay, and the people on it.
  const quay = s.fy;
  wash(s, f, quay, s.y1, '#4b4741', '#1b1e21', '#101215');
  box(f, '#7d7365', s.x0, quay, s.x1 - s.x0, u * 0.7);
  f.fillStyle = see('#1b1e21', 0.5);
  for (let i = 0; i < 26; i++) f.fillRect(s.x0 + ((i + between(s, 0, 0.5)) / 26) * (s.x1 - s.x0), quay + u * 0.7, u * 0.18, u * between(s, 2, 5));
  const dark = '#20272c', stand = (x: number, h: number, kind: 'man' | 'woman' | 'child', color: string, more = {}) => at(f, cx + x * u, quay + u * 0.9, (u * h) / 100, () => person(f, color, kind, more));
  stand(-36, 13.6, 'man', dark);
  stand(-31.4, 13, 'woman', '#3c3436', { pack: '#6e5a44' });
  stand(-27.6, 12.8, 'child', dark, { hat: false });
  at(f, cx - u * 21.6, quay + u * 0.9, u * 0.1, () => { box(f, '#6a5036', -34, -34, 46, 34); box(f, '#84664a', -34, -34, 46, 5); box(f, '#4c3a29', -12, -34, 3, 34); });
  stand(24, 13.4, 'man', '#2b2f35', { walk: true });
  stand(28.4, 13.8, 'man', dark, { pack: '#57493a', walk: true });
  stand(33.6, 12.8, 'woman', '#33383d');
  s.moving.push({ kind: 'gulls', x: cx - u * 10, y: hy - u * 34, n: 6, size: u * 1.5, color: '#f7f2e6' }, { kind: 'glints', x: cx - u * 26, y: hy + u * 2, w: u * 20, h: u * 14, color: '#fff6de', n: 14 });
}

function winterHarbor(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#6f7f92', '#96a0ab', '#c9b9b4', '#e7c9b6');
  glow(b, cx + u * 30, hy - u * 5, u * 44, '#ffdcc0', 0.6);
  streaks(s, b, hy - u * 50, u * 50, 10, s.w * 0.7, '#dcd6d6', 0.45);
  const isle = rolling(s, hy - u * 1.6, u * 1.3, s.w * 0.5);
  land(s, b, isle, '#8c93a0', '#8c93a0');
  pines(s, b, isle, s.x0, s.x1, u * 3.4, u * 1.7, '#7c8594');
  box(b, '#a9a6a8', cx - u * 34, hy - u * 13, u * 2.4, u * 12);
  glow(b, cx - u * 32.8, hy - u * 13.6, u * 7, '#fff0c2', 0.8);
  disc(b, cx - u * 32.8, hy - u * 13.6, u * 0.9, '#fff7de');
  water(s, m, hy, '#aeb0b6', '#2c3947', '#f6e5dc', 0.35);
  // Ice, broken up by the ships.
  m.fillStyle = '#e8ecf0';
  for (let i = 0; i < 40; i++) {
    const t = s.rnd(), y = hy + u * (1 + t * 24), w = u * (1.6 + t * 9) * between(s, 0.5, 1.3), x = between(s, s.x0, s.x1);
    m.globalAlpha = 0.75;
    m.beginPath();
    m.moveTo(x - w / 2, y);
    m.lineTo(x - w * 0.3, y - w * 0.07);
    m.lineTo(x + w * 0.25, y - w * 0.08);
    m.lineTo(x + w / 2, y);
    m.lineTo(x + w * 0.2, y + w * 0.06);
    m.lineTo(x - w * 0.3, y + w * 0.05);
    m.fill();
  }
  m.globalAlpha = 1;
  const y = hy + u * 9;
  at(m, cx - u * 2, y, u * 0.66, () => steamer(m, { hull: '#1f242b', low: '#7c3a33', house: '#e6e3dd', shade: '#b9b9ba', funnel: '#16191e', band: '#eceae4', mast: '#4a3c33', glass: '#ffe7ae' }));
  s.moving.push({ kind: 'smoke', x: cx - u * 2, y: y - u * 36, size: u * 3.4, color: '#4d525c', wind: -0.9, rise: 0.8 });
  const quay: Ground = ground(s.fy);
  land(s, f, quay, '#e4e7ea', '#3a4450', s.h * 0.24);
  box(f, '#5b5a5c', s.x0, s.fy + u * 2.6, s.x1 - s.x0, u * 0.8);
  f.fillStyle = see('#9aa6b4', 0.5);
  for (let i = 0; i < 14; i++) f.fillRect(s.x0 + (i / 14) * (s.x1 - s.x0), s.fy + u * 3.4, u * 1.1, u * 7);
  const stand = (x: number, h: number, kind: 'man' | 'woman' | 'child', color: string, more = {}) => at(f, cx + x * u, s.fy + u * 1.4, (u * h) / 100, () => person(f, color, kind, more));
  stand(-35, 13.4, 'man', '#232a33', { pack: '#5d4a3a', walk: true });
  stand(-29.6, 12.8, 'woman', '#3f3540');
  stand(17, 13.6, 'man', '#252b31', { pack: '#4c4038' });
  stand(22, 13.2, 'man', '#31363d', { walk: true });
  stand(29, 12.6, 'woman', '#2c3038', { pack: '#705b48' });
  stand(33, 12.6, 'child', '#232a33', { hat: false });
  s.moving.push({ kind: 'snow', n: 90, wind: 0.5 });
}

function sea(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + u * 3, '#3b4a56', '#66767f', '#9aa6a5', '#d3d2c2');
  streaks(s, b, hy - u * 60, u * 50, 14, s.w * 0.9, '#2f3c48', 0.35);
  streaks(s, b, hy - u * 26, u * 26, 10, s.w * 0.7, '#c9cfc8', 0.4);
  glow(b, cx + u * 20, hy - u * 2, u * 50, '#fbf3d6', 0.5);
  const swell = (c: Ctx, y: number, amp: number, size: number, top: string, low: string, crest: string) => {
    const l = rolling(s, y, amp, size, 3, 0.4);
    land(s, c, l, top, low, u * 22);
    c.strokeStyle = crest;
    c.lineWidth = u * 0.24;
    for (let i = 0; i < 9; i++) {
      const x = between(s, s.x0, s.x1), w = u * between(s, 4, 12);
      c.globalAlpha = between(s, 0.3, 0.9);
      c.beginPath();
      trace(c, (q) => l(q) + u * 0.25, x, x + w, 3);
      c.stroke();
    }
    c.globalAlpha = 1;
  };
  swell(b, hy + u * 0.4, u * 0.4, s.w * 0.4, '#8d9b9a', '#5f7478', '#dfe3d8');
  swell(b, hy + u * 3, u * 0.9, s.w * 0.5, '#66797d', '#46595f', '#cdd6cf');
  const y = hy + u * 7;
  m.save();
  at(m, cx + u * 2, y + u * 1.6, u * 0.62, () => { m.rotate(-0.055); ship(m, '#20282e', '#f1ead6', '#c3c0b1', '#3a332d', true); });
  m.restore();
  swell(m, hy + u * 8, u * 1.5, s.w * 0.62, '#4a5f66', '#2b3c44', '#dbe3dc');
  swell(f, hy + u * 17, u * 2.6, s.w * 0.85, '#33474f', '#15212a', '#c5d2cf');
  swell(f, hy + u * 29, u * 3, s.w * 1.1, '#22333c', '#0b131a', '#8ea3a5');
  s.moving.push({ kind: 'gulls', x: cx - u * 24, y: hy - u * 36, n: 3, size: u * 1.7, color: '#eef0ea' });
}

/* ---- The farm lands ---- */

function bluffs(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#6f9fb3', '#a9c4bd', '#f0dcae', '#fbd08a');
  glow(b, cx - u * 34, hy - u * 14, u * 52, '#fff0c0', 0.7);
  cloud(s, b, cx + u * 26, hy - u * 52, u * 44, '#d9dccb', '#fff6df');
  cloud(s, b, cx - u * 30, hy - u * 66, u * 32, '#cddad2', '#fff3da');
  const bluff = (c: Ctx, y: number, list: [number, number, number][], top: string, low: string, shade: string, wood: string, k: number) => {
    // Steep sides and a long flat back: what the river left standing.
    const l: Ground = (x) => y - Math.max(0, ...list.map(([bx, bw, bh]) => {
      const t = Math.abs(x - (cx + bx * u)) / (bw * u);
      return t > 1 ? 0 : bh * u * (1 - t ** 3.2) ** 0.9;
    })) + Math.sin(x / (u * 3.1)) * u * 0.35;
    land(s, c, l, top, low, u * 30);
    // The side away from the light, and the gullies that run down the front.
    for (const [bx, bw, bh] of list) {
      const x0 = cx + (bx + bw * 0.28) * u, x1 = cx + (bx + bw) * u;
      c.fillStyle = shade;
      c.beginPath();
      c.moveTo(x0, l(x0));
      trace(c, l, x0, x1, 3);
      c.quadraticCurveTo(x0 + bw * u * 0.42, y - bh * u * 0.2, x0 + bw * u * 0.3, y - bh * u * 0.42);
      c.quadraticCurveTo(x0 + bw * u * 0.02, y - bh * u * 0.6, x0, l(x0));
      c.fill();
      for (const t of [-0.62, -0.28, 0.04]) {
        const x = cx + (bx + bw * t) * u, top = l(x), d = bw * 0.09 * u;
        c.beginPath();
        c.moveTo(x, top);
        c.quadraticCurveTo(x + d * 1.5, top + bh * u * 0.3, x + d * 0.7, top + bh * u * 0.62);
        c.quadraticCurveTo(x - d * 0.2, top + bh * u * 0.34, x, top);
        c.fill();
      }
    }
    pines(s, c, (x) => l(x) + u * 0.4, s.x0, s.x1, u * 2.2 * k, u * 0.95 * k, wood, 0.5);
    return l;
  };
  bluff(b, hy, [[-44, 22, 17], [-4, 26, 21], [40, 24, 15]], '#b9bf9c', '#dccb9a', see('#8fa091', 0.55), '#a3ae94', 0.7);
  mist(s, b, hy - u * 2, u * 11, '#fbe3b4', 0.9);
  bluff(m, hy + u * 5, [[-58, 30, 29], [46, 31, 33]], '#8d9d63', '#b7a661', see('#5f7a55', 0.7), '#5b7650', 1);
  const river = m.createLinearGradient(0, hy + u * 3, 0, hy + u * 9);
  river.addColorStop(0, '#fbe2ae');
  river.addColorStop(1, '#a9bfae');
  m.fillStyle = river;
  m.beginPath();
  m.moveTo(cx - u * 30, hy + u * 4.6);
  m.bezierCurveTo(cx - u * 6, hy + u * 3.6, cx + u * 16, hy + u * 5.4, cx + u * 26, hy + u * 4);
  m.bezierCurveTo(cx + u * 20, hy + u * 7.4, cx - u * 8, hy + u * 6.2, cx - u * 20, hy + u * 8.6);
  m.closePath();
  m.fill();
  const field = rolling(s, hy + u * 9, u * 1.3, s.w * 0.9);
  land(s, m, field, '#c9a951', '#6d6a35', u * 26);
  m.strokeStyle = see('#8a7a36', 0.5);
  m.lineWidth = u * 0.35;
  for (let i = -12; i < 13; i++) {
    m.beginPath();
    m.moveTo(cx + i * u * 2.6, field(cx + i * u * 2.6) + u * 0.6);
    m.lineTo(cx + i * u * 9, hy + u * 34);
    m.stroke();
  }
  // Sheaves stood up to dry, and the cabin.
  for (const [x, y, k] of [[-22, 12, 0.8], [-9, 11.6, 0.8], [17, 13.5, 1], [-30, 17, 1.2], [5, 18, 1.25], [31, 19, 1.35]]) at(m, cx + x * u, hy + y * u, u * k, () => {
    fill(m, '#8f7430', 'M-2.6 0 L-0.9 -3.4 L0.9 -3.4 L2.6 0Z');
    fill(m, '#e2c267', 'M-2.6 0 L-0.9 -3.4 L0.1 -3.4 L-0.4 0Z', 'M-2 -4.6 L-0.7 -3.4 L0.7 -3.4 L2 -4.6 L0.4 -4.3 L0 -5.2 L-0.5 -4.3Z');
  });
  at(m, cx + u * 1, hy + u * 11.4, u * 0.34, () => house(m, { w: 26, d: 34, h: 17, r: 13, front: '#9a7448', side: '#6f5234', roof: '#57503f', glass: '#ffe7a6', door: '#4b3722', panes: 2, face: 1, chimney: '#8b6a58' }));
  s.moving.push({ kind: 'smoke', x: cx + u * 18, y: hy + u * 0.4, size: u * 1.2, color: '#f6ead0', wind: 0.5, rise: 0.5, fade: 0.5 });
  const near = rolling(s, s.fy + u * 3, u * 1.6, s.w * 0.8);
  land(s, f, near, '#5b5a2c', '#14160d', u * 34);
  grass(s, f, near, u * 6, u * 0.5, '#4c4d27');
  grass(s, f, (x) => near(x) + u * 3, u * 7, u * 0.7, '#2d3019');
}

function prairie(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#3f83ad', '#79b0c4', '#c6dcc9', '#f4e6b8');
  cloud(s, b, cx + u * 18, hy - u * 30, u * 62, '#c9d9d8', '#ffffff');
  cloud(s, b, cx - u * 38, hy - u * 52, u * 38, '#c1d6da', '#fbfdfb');
  cloud(s, b, cx - u * 30, hy - u * 14, u * 30, '#dbe3d6', '#fffdf2');
  const far = rolling(s, hy - u * 0.6, u * 0.5, s.w * 0.6);
  land(s, b, far, '#a9b57c', '#c2b568');
  for (let i = 0; i < 9; i++) pines(s, b, far, between(s, s.x0, s.x1), between(s, s.x0, s.x1), u * 2.2, u * 1.2, '#8ba578');
  const plain = rolling(s, hy + u * 2.4, u * 0.8, s.w * 0.8);
  land(s, m, plain, '#d8b95a', '#a98a35', u * 20);
  streaks(s, m, hy + u * 7, u * 8, 16, s.w * 0.3, '#efd684', 0.5);
  // The mission: a log church under a cross.
  const church = cx + u * 17, y = plain(church) + u * 1.4;
  at(m, church, y, u * 0.44, () => {
    house(m, { w: 22, d: 30, h: 17, r: 13, front: '#8f6f4b', side: '#67503a', roof: '#4d463c', glass: '#3a342c', door: '#3a2c20', panes: 2, face: 0, trim: '#4d3c2b' });
    box(m, '#8f6f4b', 6.6, -40, 8.8, 14);
    fill(m, '#4d463c', 'M5 -39 L11 -52 L17 -39Z');
    box(m, '#4d3c2b', 10.4, -61, 1.2, 10);
    box(m, '#4d3c2b', 7.8, -58, 6.4, 1.2);
  });
  leafy(s, m, church + u * 27, y + u * 0.4, u * 13, '#5d7f45', '#8aa557', '#4c3b2a');
  leafy(s, m, church + u * 20, y + u * 0.2, u * 9, '#52753f', '#7f9d50', '#4c3b2a');
  at(m, cx - u * 17, plain(cx - u * 17) + u * 3.4, u * 0.3, () => wagon(m, '#f5eedb', '#c8bfa6', '#4f3b28', '#6d4a30'));
  at(m, cx - u * 33, plain(cx - u * 33) + u * 3.8, u * 0.115, () => person(m, '#3a3f3a', 'man', { walk: true }));
  const near = rolling(s, s.fy - u * 2, u * 1.6, s.w * 0.9);
  land(s, f, near, '#9a7c2e', '#171508', u * 38);
  grass(s, f, near, u * 9, u * 0.42, '#b9953c');
  grass(s, f, (x) => near(x) + u * 3.5, u * 9, u * 0.5, '#76602a');
  grass(s, f, (x) => near(x) + u * 8, u * 9, u * 0.6, '#3b331a');
  s.moving.push({ kind: 'swarm', n: 420, cue: 'hoppers' });
}

function farmhouse(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#5c6f87', '#8e94a2', '#cfb3a8', '#f0cba0');
  streaks(s, b, hy - u * 42, u * 46, 12, s.w * 0.8, '#e6c9bb', 0.4);
  glow(b, cx - u * 40, hy - u * 4, u * 44, '#ffe0ae', 0.6);
  const far = rolling(s, hy - u * 1, u * 0.9, s.w * 0.7);
  land(s, b, far, '#8b8791', '#9a8a80');
  pines(s, b, far, s.x0, s.x1, u * 3, u * 1.5, '#7d7b88');
  const yard = rolling(s, hy + u * 3.4, u * 0.8, s.w * 0.9);
  land(s, m, yard, '#a08b63', '#4d4534', u * 26);
  // Last year's stubble, in rows.
  m.strokeStyle = see('#d0b67d', 0.55);
  m.lineWidth = u * 0.2;
  for (let i = 0; i < 60; i++) {
    const x = between(s, s.x0, s.x1), y = hy + u * between(s, 5, 20);
    m.beginPath();
    m.moveTo(x, y);
    m.lineTo(x + u * between(s, 2, 6), y);
    m.stroke();
  }
  const g = (x: number) => yard(cx + x * u) + u;
  // Silo, barn, windmill, house.
  at(m, cx + u * 36, g(36), u * 0.5, () => {
    box(m, '#a7a096', -8, -52, 16, 52);
    box(m, '#7f7a74', 1.5, -52, 6.5, 52);
    fill(m, '#8a5148', 'M-9 -52 Q0 -64 9 -52Z');
    for (let y = -48; y < 0; y += 6) box(m, see('#5b5753', 0.5), -8, y, 16, 0.6);
  });
  at(m, cx + u * 11, g(11), u * 0.52, () => house(m, { w: 29, d: 30, h: 20, r: 17, front: '#94473a', side: '#6c342d', roof: '#5b5a5c', glass: '#e9dcc4', door: '#5b2b25', panes: 3, face: 0, barn: true, trim: '#dccfb6' }));
  at(m, cx + u * 2.4, g(2), u * 0.5, () => {
    for (const d of [-5, 5]) stroke(m, '#5b5f66', 0.9, `M${d} 0 L0 -50`);
    for (const [y, w] of [[-10, 4], [-22, 2.8], [-34, 1.7]]) stroke(m, '#5b5f66', 0.6, `M${-w} ${y} L${w} ${y}`);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      poly(m, '#6b7078', 0, -52, Math.cos(a) * 9, -52 + Math.sin(a) * 9, Math.cos(a + 0.28) * 9, -52 + Math.sin(a + 0.28) * 9);
    }
    fill(m, '#5b5f66', 'M0 -52.6 L14 -54 L17 -57 L17 -48 L14 -51 L0 -51.4Z');
  });
  at(m, cx - u * 32, g(-32) + u * 1.6, u * 0.5, () => {
    house(m, { w: 26, d: 26, h: 23, r: 14, front: '#f3e9d6', side: '#b7b2b3', roof: '#5f5f68', glass: '#ffdf9a', door: '#6d5a4b', panes: 2, face: 2, chimney: '#8a5b4c' });
    poly(m, '#4f5058', -3, -11.6, 29, -11.6, 27, -14.4, -1, -14.4);
    for (const x of [-1, 8, 17, 26]) box(m, '#f7efdf', x, -12, 1, 12);
  });
  s.moving.push({ kind: 'smoke', x: cx - u * 11.6, y: g(-32) - u * 20, size: u * 1.3, color: '#e8dcd6', wind: 0.6, rise: 0.6, fade: 0.55 }, { kind: 'flicker', x: cx - u * 30, y: g(-32) - u * 6, r: u * 7, color: '#ffcf7a' });
  bare(s, m, cx - u * 43, g(-43) + u * 2, u * 25, '#4f4a4c');
  bare(s, m, cx + u * 48, g(48) + u * 2, u * 20, '#5a5456');
  at(m, cx - u * 7, g(-7) + u * 5.4, u * 0.2, () => car(m, '#2f353d', '#59616b', '#b9c3c8', '#15181c'));
  // The road in, and a fence.
  poly(m, '#85765a', cx - u * 11, hy + u * 9, cx - u * 2, hy + u * 9, cx + u * 20, s.y1, cx - u * 30, s.y1);
  const near = rolling(s, s.fy + u * 4, u * 1.2, s.w);
  land(s, f, near, '#473f30', '#0f0f0e', u * 30);
  f.strokeStyle = '#2a2621';
  f.lineWidth = u * 0.16;
  for (const d of [2.2, 4.2, 6]) {
    f.beginPath();
    trace(f, (x) => near(x) - d * u, s.x0, s.x1, 8);
    f.stroke();
  }
  for (let x = s.x0; x < s.x1; x += u * 11) box(f, '#2a2621', x, near(x) - u * 7.4, u * 0.9, u * 9);
  grass(s, f, near, u * 3.4, u * 0.7, '#5a4f39');
}

/* ---- The small town by the railroad ---- */

function shopfronts(c: Ctx, x0: number, y: number, k: number, lit: string, list: [w: number, h: number, wall: string, trim: string, awning?: string][]): void {
  let x = x0;
  for (const [w, h, wall, trim, awning] of list) {
    at(c, x, y, k, () => {
      box(c, wall, 0, -h, w, h);
      box(c, trim, -0.7, -h - 1.6, w + 1.4, 3);
      box(c, mix(wall, '#000000', 0.28), 0, -h + 1.4, w, 1);
      const n = Math.max(2, Math.round(w / 8));
      for (let i = 0; i < n; i++) {
        box(c, trim, (w / n) * (i + 0.5) - 2, -h * 0.84, 4, h * 0.26);
        box(c, mix('#33404a', lit, i % 3 ? 0.08 : 0.7), (w / n) * (i + 0.5) - 1.5, -h * 0.84 + 0.5, 3, h * 0.26 - 1);
      }
      box(c, trim, 1.4, -h * 0.44, w - 2.8, h * 0.44);
      box(c, lit, 2.4, -h * 0.4, w * 0.3, h * 0.33);
      box(c, lit, w * 0.64, -h * 0.4, w * 0.36 - 2.4, h * 0.33);
      box(c, mix(wall, '#000000', 0.5), w * 0.42, -h * 0.4, w * 0.17, h * 0.4);
      if (awning) {
        poly(c, awning, 0.6, -h * 0.46, w - 0.6, -h * 0.46, w + 0.6, -h * 0.34, -0.6, -h * 0.34);
        for (let i = 0; i < w / 4; i += 2) poly(c, mix(awning, '#ffffff', 0.6), 0.6 + i * 4, -h * 0.46, 4.6 + i * 4, -h * 0.46, 4.4 + i * 4.1, -h * 0.34, 0.2 + i * 4.1, -h * 0.34);
      }
    });
    x += w * k;
  }
}

function mainstreet(s: Stage): void {
  if (s.mood === 'barber') return barber(s);
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + u * 4, '#5f9dbf', '#9fc6cb', '#e9e2c0', '#fbdca0');
  cloud(s, b, cx - u * 24, hy - u * 46, u * 46, '#d4dfd9', '#fffdf4');
  cloud(s, b, cx + u * 36, hy - u * 62, u * 34, '#cbdcdc', '#ffffff');
  const far = rolling(s, hy + u * 1, u * 0.8, s.w * 0.7);
  land(s, b, far, '#8fa383', '#8fa383');
  pines(s, b, far, s.x0, s.x1, u * 4, u * 1.6, '#7f9a80');
  // The elevator beside the tracks, and the water tower.
  at(b, cx + u * 25, hy + u * 4, u * 0.6, () => {
    box(b, '#c5beb0', -11, -52, 22, 52);
    poly(b, '#8f8b86', 11, 0, 24, -1, 24, -53, 11, -52);
    poly(b, '#c5beb0', -6, -52, 6, -52, 6, -66, 0, -71, -6, -66);
    poly(b, '#8f8b86', 6, -52, 18, -53, 18, -67, 6, -66);
    poly(b, '#6f6a67', 0, -71, 12, -72, 18.8, -66, 6.6, -65);
    poly(b, '#6f6a67', -11, -52, -6, -56, -6, -52);
    poly(b, '#a7a197', -30, 0, -11, 0, -11, -16, -20, -23, -30, -16);
  });
  at(b, cx - u * 39, hy + u * 3, u * 0.5, () => {
    for (const d of [-9, -3, 3, 9]) stroke(b, '#6f8089', 1, `M${d} 0 L${d * 0.62} -52`);
    for (const y of [-16, -34]) stroke(b, '#6f8089', 0.6, `M-8 ${y} L8 ${y}`, `M-8 ${y} L7 ${y - 17}`, `M8 ${y} L-7 ${y - 17}`);
    fill(b, '#b6c3c6', 'M-10 -52 V-68 H10 V-52 Q0 -46 -10 -52Z');
    fill(b, '#8da0a6', 'M3 -50 V-68 H10 V-52 Q7 -50.4 3 -50Z', 'M-11 -68 L0 -77 L11 -68Z');
  });
  const y = hy + u * 7.6;
  wash(s, m, y, s.y1, '#b6a78c', '#6b6558', '#23242a', '#111216');
  shopfronts(m, cx - u * 50, y, u * 0.62, '#ffeab4', [[24, 30, '#a4523f', '#e6d6b8', '#3f6f63'], [20, 25, '#d8c49a', '#7d6a50'], [27, 34, '#8a4a3c', '#d9c8a8', '#b0493c'], [18, 24, '#7f93a0', '#eee5d2'], [24, 29, '#c09a62', '#5f4c38', '#2f5f78'], [22, 26, '#9a5a48', '#e6d6b8'], [26, 30, '#cfc3a6', '#6f6252']]);
  box(m, '#cdbd9d', s.x0, y, s.x1 - s.x0, u * 1);
  for (const x of [-28, 3, 34]) at(m, cx + x * u, y + u * 1.2, u * 0.47, () => pole(m, '#5a4a3c'));
  m.strokeStyle = see('#3d3a3a', 0.7);
  m.lineWidth = u * 0.13;
  for (const d of [26, 23]) for (const x of [-59, -28, 3, 34]) {
    m.beginPath();
    m.moveTo(cx + x * u, y - d * u);
    m.quadraticCurveTo(cx + (x + 15.5) * u, y - (d - 2.4) * u, cx + (x + 31) * u, y - d * u);
    m.stroke();
  }
  at(m, cx + u * 14, y + u * 7, u * 0.3, () => car(m, '#3f7d78', '#9fd0c4', '#dfeceb', '#1c1f23'));
  at(m, cx - u * 21, y + u * 5.2, u * 0.25, () => car(m, '#a34a3a', '#dd9a80', '#dfeceb', '#1c1f23'), true);
  at(m, cx - u * 5, y + u * 1.6, u * 0.105, () => person(m, '#39424c', 'man', { walk: true }));
  at(m, cx + u * 35, y + u * 1.6, u * 0.1, () => person(m, '#5a3f4a', 'woman'));
  // The rails at the viewer's feet.
  const rail = s.fy + u * 2;
  wash(s, f, rail, s.y1, '#57524a', '#16171a', '#0e0f12');
  for (let x = s.x0; x < s.x1; x += u * 3.4) poly(f, '#33291f', x, rail + u * 1.2, x + u * 1.5, rail + u * 1.2, x + u * 0.9, rail + u * 6, x - u * 0.9, rail + u * 6);
  box(f, '#b7b4ac', s.x0, rail + u * 1.7, s.x1 - s.x0, u * 0.42);
  box(f, '#9b9892', s.x0, rail + u * 4.8, s.x1 - s.x0, u * 0.62);
}

function barber(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + u * 14, '#101b2d', '#1d3048', '#35506a', '#5f7a8c');
  stars(s, b, { ...northSky(s, -13, 0.02), y: -s.h }, hy - u * 26, 120);
  const walk = hy + u * 12, k = u * 0.9;
  const X = (x: number) => cx + x * k, Y = (y: number) => walk - y * k;
  // The wall, its cornice and the shop window.
  box(m, '#5b3a34', s.x0, Y(74), s.x1 - s.x0, 74 * k);
  m.fillStyle = see('#3c2624', 0.5);
  for (let y = 0; y < 74; y += 3) for (let x = s.x0 - (y % 2) * k * 2; x < s.x1; x += k * 8) if (s.rnd() < 0.34) m.fillRect(x, Y(y + 2.6), k * 7, k * 2.2);
  box(m, '#2d2f36', s.x0, Y(80), s.x1 - s.x0, 7 * k);
  box(m, '#8d8168', s.x0, Y(80), s.x1 - s.x0, 1.2 * k);
  box(m, '#2a2c33', X(-40), Y(54), 80 * k, 54 * k);
  box(m, '#8d8168', X(-41.4), Y(55.4), 82.8 * k, 1.8 * k);
  const room = m.createLinearGradient(0, Y(48), 0, Y(9));
  room.addColorStop(0, '#ffe9b0');
  room.addColorStop(1, '#e2a95a');
  m.fillStyle = room;
  m.fillRect(X(-36), Y(49), 50 * k, 40 * k);
  // Inside: the mirror, the bottles, the chair, and the barber at work.
  box(m, '#fff6d8', X(-31), Y(43), 15 * k, 17 * k);
  box(m, '#b88445', X(-31), Y(25.4), 40 * k, 1.1 * k);
  for (let i = 0; i < 9; i++) box(m, pickOf(s, ['#7b9a8b', '#a85c42', '#4f6f86', '#efe2bd']), X(-13 + i * 2.4), Y(25 + between(s, 2.4, 4.6)), 1.2 * k, 5 * k);
  glow(m, X(-6), Y(47), 24 * k, '#fff6d4', 0.9);
  at(m, X(-7), Y(8.6), k, () => {
    fill(m, '#4a2f24', 'M-7 0 H7 V-2 H-7Z', 'M-1.6 -2 H1.6 V-8 H-1.6Z', 'M-7 -8 H6 V-12 H-7Z', 'M4 -9 L8.6 -24 L10.8 -23.6 L7 -8Z');
    // The customer under his cloth, and the barber in his white jacket.
    fill(m, '#f8f3e6', 'M-7 -11 C-7 -20 -3 -23 2 -23 C6 -23 7 -18 7 -11Z');
    disc(m, 3, -26, 3, '#c98e6a');
    fill(m, '#4d3526', 'M0.2 -26.6 C0.4 -30 5.8 -30 5.9 -26.4 L4.8 -27.4Z');
    fill(m, '#fdfaf0', 'M13 -32 Q18 -34.4 22 -31.6 L23 -12 L12.6 -12Z', 'M14 -31 L5.6 -27.6 L6 -25.8 L15 -27.6Z');
    fill(m, '#3b3a40', 'M13 -12 L13.4 0 L16.6 0 L17.6 -11 L18.8 0 L22 0 L22.6 -12Z');
    disc(m, 17.4, -36, 3.1, '#c98e6a');
    fill(m, '#6d4a33', 'M14.2 -36.6 C14.4 -41 20.6 -41 20.6 -36 L19.4 -37.6Z');
  });
  m.fillStyle = see('#2a2c33', 1);
  m.fillRect(X(-12), Y(49), 0.8 * k, 40 * k);
  box(m, '#3d4049', X(-36), Y(9), 50 * k, 9 * k);
  // The door, then the pole with its turning stripes.
  box(m, '#3b2a22', X(19), Y(48), 17 * k, 48 * k);
  box(m, '#f2bd68', X(21.4), Y(44), 12.2 * k, 26 * k);
  disc(m, X(32.6), Y(15), 0.8 * k, '#d9c48c');
  at(m, X(-45.6), Y(20), k, () => {
    m.save();
    m.beginPath();
    m.rect(-2.6, -22, 5.2, 22);
    m.clip();
    box(m, '#f6f1e4', -2.6, -22, 5.2, 22);
    for (let y = -30; y < 6; y += 7) {
      poly(m, '#b5392f', -2.6, y, 2.6, y - 5, 2.6, y - 2.8, -2.6, y + 2.2);
      poly(m, '#2c548c', -2.6, y + 3.6, 2.6, y - 1.4, 2.6, y + 0.4, -2.6, y + 5.4);
    }
    m.restore();
    box(m, see('#101b2d', 0.25), 1, -22, 1.6, 22);
    for (const y of [-25, 0]) fill(m, '#c9b27a', `M-3.6 ${y} h7.2 v3 h-7.2Z`);
    disc(m, 0, -27.4, 3, '#fff3cf');
  });
  glow(m, X(-45.6), Y(47.4), 16 * k, '#ffe9ae', 0.6);
  // Snow on the walk, with the window's light across it.
  land(s, f, ground(walk), '#8fa3b8', '#121a26', u * 40);
  const pool = f.createLinearGradient(0, walk, 0, walk + u * 26);
  pool.addColorStop(0, see('#ffd690', 0.85));
  pool.addColorStop(1, see('#ffd690', 0));
  f.fillStyle = pool;
  f.beginPath();
  f.moveTo(X(-36), walk);
  f.lineTo(X(36), walk);
  f.lineTo(X(58), walk + u * 26);
  f.lineTo(X(-62), walk + u * 26);
  f.fill();
  s.moving.push({ kind: 'snow', n: 80, wind: 0.15 }, { kind: 'flicker', x: X(-10), y: Y(30), r: 30 * k, color: '#ffe2a0' });
}

/* ---- A French village ---- */

/** A country church of New France: steep roof, one small belfry over the door. */
function frenchChurch(c: Ctx, o: { wall: string; side: string; roof: string; snow?: string; glass: string; door: string; tin: string }): void {
  house(c, { w: 30, d: 52, h: 24, r: 27, front: o.wall, side: o.side, roof: o.roof, glass: o.glass, door: undefined, panes: 3, face: 0, trim: o.tin });
  box(c, o.door, 11, -16, 8, 16);
  fill(c, o.door, 'M11 -16 Q15 -21.4 19 -16Z');
  disc(c, 15, -33, 2.9, o.tin);
  disc(c, 15, -33, 2.3, o.glass);
  for (const x of [4, 23]) { box(c, o.glass, x, -18, 3.2, 8); disc(c, x + 1.6, -18, 1.6, o.glass); }
  // The belfry, its little dome and its cross.
  box(c, o.wall, 9.6, -60, 10.8, 11);
  box(c, o.side, 16.4, -60, 4, 11);
  box(c, o.glass, 12.4, -58, 4, 7.4);
  fill(c, o.tin, 'M8 -60 H22 C20 -66 18 -67 17.4 -71 L15 -86 L12.6 -71 C12 -67 10 -66 8 -60Z');
  fill(c, mix(o.tin, '#000000', 0.25), 'M15 -86 L17.4 -71 C18 -67 20 -66 22 -60 H17 C17 -66 16 -70 15 -86Z');
  box(c, o.tin, 14.6, -94, 0.9, 9);
  box(c, o.tin, 12.6, -91.6, 4.9, 0.9);
}

function church(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s, winter = s.mood !== 'summer';
  if (winter) {
    wash(s, b, s.y0, hy + 2, '#5f7fa6', '#93a9c4', '#d6c6d0', '#f6d3c0');
    glow(b, cx - u * 36, hy - u * 7, u * 46, '#ffe6cf', 0.7);
    streaks(s, b, hy - u * 44, u * 44, 9, s.w * 0.7, '#e9dde2', 0.45);
    const far = rolling(s, hy - u * 3, u * 2.4, s.w * 0.9);
    land(s, b, far, '#aab4cb', '#c3c7d6');
    pines(s, b, far, s.x0, s.x1, u * 3.6, u * 1.3, '#8b9ab8');
    land(s, m, rolling(s, hy + u * 1, u * 0.5, s.w * 0.6), '#dfe6f0', '#c8d4e4', u * 18);
  } else {
    wash(s, b, s.y0, hy + 2, '#3b86bd', '#7cb6d2', '#c9e2d6', '#f3ebc4');
    cloud(s, b, cx - u * 26, hy - u * 40, u * 52, '#cfe0e2', '#ffffff');
    cloud(s, b, cx + u * 36, hy - u * 56, u * 36, '#c6dbe2', '#ffffff');
    const far = rolling(s, hy - u * 3, u * 2.6, s.w * 0.8);
    land(s, b, far, '#8fb49a', '#9fbf94');
    water(s, b, hy, '#a6cfd6', '#6fa5b2', '#ffffff', 0.5);
  }
  const yard = rolling(s, hy + u * 7, u * 0.7, s.w * 0.8);
  land(s, m, yard, winter ? '#f1f4f8' : '#86a94e', winter ? '#8fa2bd' : '#2c4522', u * 34);
  const g = hy + u * 9, k = u * 0.62;
  at(m, cx - u * 23, g, k, () => frenchChurch(m, winter
    ? { wall: '#b9ad9f', side: '#7f7d86', roof: '#e9eef5', glass: '#ffd991', door: '#4d3a33', tin: '#8893a4' }
    : { wall: '#d9ccb2', side: '#9b9382', roof: '#8f4f38', glass: '#4a5a62', door: '#5b3b2a', tin: '#b9c3c4' }));
  const bushes = (c: Ctx, list: [number, number, number][]) => list.forEach(([x, y, h]) => (winter ? bare(s, c, cx + x * u, hy + y * u, u * h, '#5d5a68') : leafy(s, c, cx + x * u, hy + y * u, u * h, '#3f7040', '#79a24f', '#5a4632')));
  bushes(m, [[-38, 10, 24], [36, 9, 21], [45, 11, 27]]);
  // Crosses in the yard, and who has come.
  const cross = winter ? '#6c6b78' : '#8a8676';
  for (const [x, y] of [[26, 11], [30.4, 10.6], [33.6, 12.4], [-32, 13]]) { box(m, cross, cx + x * u, hy + (y - 4) * u, u * 0.5, u * 4); box(m, cross, cx + (x - 0.9) * u, hy + (y - 3) * u, u * 2.3, u * 0.5); }
  const stand = (x: number, y: number, h: number, kind: 'man' | 'woman' | 'child', color: string, more = {}) => at(m, cx + x * u, hy + y * u, (u * h) / 100, () => person(m, color, kind, more));
  stand(-15.4, 11.6, 10, 'man', '#33363f');
  stand(-11.6, 11.8, 9.6, 'woman', winter ? '#5c3d46' : '#f0ead8', { skin: '#c99a7a' });
  stand(-4, 12.6, 10, 'man', '#3a3430');
  stand(-0.4, 12.8, 9.4, 'woman', '#414a58');
  stand(4.4, 13.2, 10.2, 'man', '#2c3038', { walk: true });
  if (winter) {
    at(f, cx + u * 20, s.fy, u * 0.44, () => sleigh(f, '#33292a', '#7d3a35', '#4a352b'), true);
    land(s, f, rolling(s, s.fy + u * 0.4, u * 0.9, s.w * 0.9), '#dfe7f1', '#1d2738', u * 40);
    f.strokeStyle = see('#9fb1cb', 0.8);
    f.lineWidth = u * 0.4;
    for (const d of [3, 4.6]) { f.beginPath(); f.moveTo(s.x0, s.fy + u * (d + 3)); f.quadraticCurveTo(cx, s.fy + u * (d - 2.6), s.x1, s.fy + u * (d + 1)); f.stroke(); }
    s.moving.push({ kind: 'snow', n: 110, wind: 0.25 });
  } else {
    const near = rolling(s, s.fy + u * 2, u * 1.4, s.w * 0.9);
    land(s, f, near, '#4d7a35', '#0d1a10', u * 36);
    grass(s, f, near, u * 5, u * 0.45, '#6e9a42');
    grass(s, f, (x) => near(x) + u * 3, u * 6, u * 0.6, '#2c4f29');
    for (let i = 0; i < 34; i++) { const x = between(s, s.x0, s.x1); disc(f, x, near(x) - u * between(s, -3, 2.6), u * between(s, 0.25, 0.5), pickOf(s, ['#fff7e0', '#f4cf5c', '#e7e9f4'])); }
    s.moving.push({ kind: 'gulls', x: cx + u * 24, y: hy - u * 30, n: 5, size: u * 1.2, color: '#ffffff' });
  }
}

function village(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#4a88b0', '#8fb9c6', '#e2dfc4', '#f9d9a2');
  cloud(s, b, cx + u * 26, hy - u * 48, u * 44, '#d5dedb', '#fffaf0');
  cloud(s, b, cx - u * 36, hy - u * 62, u * 30, '#cfdcdd', '#ffffff');
  const far = rolling(s, hy - u * 4, u * 3, s.w * 0.8);
  land(s, b, far, '#8ea59a', '#b8b58a');
  const maples = ['#c8552f', '#dd8436', '#e6ab45', '#a94432', '#8d9b4c'];
  for (let x = s.x0; x < s.x1; x += u * 1.7) disc(b, x, hy - u * between(s, 0.2, 2.2), u * between(s, 1, 1.9), mix(pickOf(s, maples), '#c9c0a0', 0.5));
  const street = rolling(s, hy + u * 4, u * 0.7, s.w * 0.8);
  land(s, m, street, '#a8a358', '#57582f', u * 30);
  at(m, cx + u * 5, hy + u * 5, u * 0.46, () => {
    frenchChurch(m, { wall: '#dcd0b6', side: '#a49a88', roof: '#737f86', glass: '#46545c', door: '#5b3b2a', tin: '#c8d2d4' });
  });
  const colors: [string, string, string][] = [['#f0e7d2', '#b9b09c', '#7a4a38'], ['#d9b98a', '#9a8260', '#5b5a58'], ['#efe9dc', '#b0ada6', '#8a5a3c'], ['#c9d2cf', '#8f9b9b', '#6a4b3c']];
  const home = (x: number, y: number, k: number, n: number) => at(m, cx + x * u, hy + y * u, u * k, () => {
    const [front, side, roof] = colors[n];
    house(m, { w: 22, d: 27, h: 14, r: 15, front, side, roof, glass: '#3c474d', door: '#7a4a35', panes: 3, face: 1, chimney: '#8c5f4c' });
  });
  home(-47, 7, 0.5, 2);
  home(33, 7.4, 0.5, 1);
  leafy(s, m, cx - u * 21, hy + u * 7.4, u * 20, '#c05a30', '#ec9a45', '#5d4634');
  leafy(s, m, cx + u * 30, hy + u * 7, u * 15, '#d08a35', '#f2c05b', '#5d4634');
  leafy(s, m, cx + u * 55, hy + u * 9, u * 22, '#a84632', '#d9743c', '#5d4634');
  // The forge, with its doors open.
  at(m, cx - u * 41, hy + u * 13, u * 0.6, () => {
    house(m, { w: 30, d: 24, h: 17, r: 15, front: '#7d6650', side: '#574838', roof: '#4d443b', glass: '#ffb257', door: undefined, panes: 1, face: 0, chimney: '#7f5547', trim: '#44382d' });
    box(m, '#2a1a14', 8, -14, 14, 14);
    glow(m, 15, -5, 12, '#ff9a3c', 0.95);
    fill(m, '#1d1512', 'M10 0 V-4 H13 L12 -6 H18 L17 -4 H19.4 V0Z');
  });
  s.moving.push({ kind: 'flicker', x: cx - u * 32, y: hy + u * 10, r: u * 9, color: '#ffa24a' }, { kind: 'smoke', x: cx - u * 21, y: hy - u * 9, size: u * 1.5, color: '#e9e0d2', wind: 0.6, rise: 0.7, fade: 0.55 });
  poly(m, '#cdb488', cx - u * 4, hy + u * 7.6, cx + u * 2, hy + u * 7.4, cx + u * 34, s.y1, cx - u * 32, s.y1);
  const stand = (x: number, y: number, h: number, kind: 'man' | 'woman' | 'child', color: string, more = {}) => at(m, cx + x * u, hy + y * u, (u * h) / 100, () => person(m, color, kind, more));
  stand(-7, 12.4, 9, 'man', '#31363e');
  stand(-3.8, 12.5, 8.6, 'woman', '#f3ecdb', { skin: '#c99a7a' });
  stand(5, 11.6, 8.2, 'woman', '#5a4350');
  stand(8.2, 11.8, 8.8, 'man', '#3a3a34');
  stand(15, 16.4, 12, 'child', '#3b4a63');
  stand(-15, 15.6, 11, 'man', '#4b3626');
  const near = rolling(s, s.fy + u * 3, u * 1.2, s.w * 0.9);
  land(s, f, near, '#5b5a30', '#12130d', u * 34);
  grass(s, f, near, u * 4, u * 0.5, '#77733a');
  for (let i = 0; i < 46; i++) { const x = between(s, s.x0, s.x1); f.fillStyle = pickOf(s, maples); f.beginPath(); f.ellipse(x, near(x) + u * between(s, 0.4, 7), u * 0.55, u * 0.28, between(s, 0, 3), 0, TAU); f.fill(); }
  s.moving.push({ kind: 'leaves', n: 16, colors: maples });
}

function depot(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#1f3556', '#41597c', '#8d8097', '#dc9f84');
  stars(s, b, { ...northSky(s, -13, 0.02), y: -s.h }, hy - u * 34, 90);
  glow(b, cx - u * 30, hy, u * 42, '#ffb98a', 0.5);
  const far = rolling(s, hy - u * 1, u * 1, s.w * 0.7);
  land(s, b, far, '#4f5f80', '#6c7694');
  pines(s, b, far, s.x0, s.x1, u * 9, u * 2.2, '#3d4d6d');
  const snow = rolling(s, hy + u * 4, u * 0.6, s.w * 0.7);
  land(s, m, snow, '#b9c3da', '#6f81a4', u * 26);
  pines(s, m, (x) => snow(x) - u * 0.4, s.x0, cx - u * 30, u * 17, u * 4, '#26364f');
  pines(s, m, (x) => snow(x) - u * 0.4, cx + u * 42, s.x1, u * 20, u * 4.4, '#26364f');
  const rail = hy + u * 12.4;
  at(m, cx + u * 14, hy + u * 7.6, u * 0.5, () => {
    house(m, { w: 24, d: 50, h: 17, r: 11, front: '#9a5440', side: '#6c3c34', roof: '#dbe3f0', glass: '#ffd588', door: '#4a2c26', panes: 4, face: 1, chimney: '#6b4438', trim: '#d9c4a0' });
    poly(m, '#c5cfe0', -6, -13, 24, -13, 28, -16, -2, -16);
  });
  // Cordwood, cut all winter and stacked along the line.
  for (const [x, w, rows] of [[-46, 9, 4], [-30, 7, 3], [40, 10, 4]]) for (let r = 0; r < rows; r++) for (let i = 0; i < w - (r % 2); i++) {
    const px = cx + (x + i * 1.9 + (r % 2) * 0.95) * u, py = hy + (10 - r * 1.62) * u;
    disc(m, px, py, u * 0.95, '#6b4a34');
    disc(m, px - u * 0.08, py - u * 0.08, u * 0.68, i % 3 ? '#c79a6a' : '#b4865a');
    if (r === rows - 1) { m.fillStyle = '#e6ecf6'; m.beginPath(); m.ellipse(px, py - u * 0.85, u * 1, u * 0.34, 0, 0, TAU); m.fill(); }
  }
  at(m, cx - u * 6, rail, u * 0.47, () => engine(m, '#1b2029', '#3d4859', '#b98b4a', '#ffbe66'));
  glow(m, cx - u * 24, rail - u * 13.4, u * 20, '#fff0c0', 0.7);
  const beam = m.createLinearGradient(cx - u * 24, 0, cx - u * 62, 0);
  beam.addColorStop(0, see('#fff2c8', 0.5));
  beam.addColorStop(1, see('#fff2c8', 0));
  m.fillStyle = beam;
  m.beginPath();
  m.moveTo(cx - u * 24, rail - u * 14);
  m.lineTo(cx - u * 62, rail - u * 20);
  m.lineTo(cx - u * 62, rail - u * 2);
  m.lineTo(cx - u * 24, rail - u * 12.6);
  m.fill();
  box(m, '#cfd8e8', s.x0, rail, s.x1 - s.x0, u * 0.5);
  s.moving.push(
    { kind: 'smoke', x: cx - u * 19, y: rail - u * 21, size: u * 3.6, color: '#cfc8d6', wind: 0.9, rise: 1 }, { kind: 'sparks', x: cx - u * 19, y: rail - u * 21, size: u * 0.28 },
    { kind: 'flicker', x: cx + u * 5, y: rail - u * 13, r: u * 9, color: '#ffbe66' },
  );
  land(s, f, rolling(s, s.fy + u * 1, u * 0.9, s.w * 0.8), '#9fadc9', '#111a2b', u * 34);
  for (const [x, h] of [[-37, 13.4], [-31, 13]] as const) at(f, cx + x * u, s.fy + u * 1.6, (u * h) / 100, () => person(f, '#1e2634', 'man'));
  at(f, cx + u * 31, s.fy + u * 1.6, u * 0.13, () => { person(f, '#232a38', 'man', { walk: true }); });
  s.moving.push({ kind: 'snow', n: 70, wind: 0.3 });
}

/* ---- The north woods, mines and lakes ---- */

function northfarm(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s, rain = s.mood === 'rain';
  if (rain) {
    wash(s, b, s.y0, hy + 2, '#3e474d', '#5d676a', '#828a86', '#a3a695');
    streaks(s, b, hy - u * 56, u * 60, 22, s.w * 0.9, '#39434a', 0.45);
    streaks(s, b, hy - u * 30, u * 40, 14, s.w * 0.8, '#98a09a', 0.3);
  } else {
    wash(s, b, s.y0, hy + 2, '#06121c', '#0b2230', '#154152', '#2f6c6c', '#7fa283');
    stars(s, b, northSky(s, -13, 0.16), hy - u * 6);
  }
  const shade = (night: string, day: string) => (rain ? day : night);
  const far = rolling(s, hy - u * 2, u * 1.6, s.w * 0.8);
  land(s, b, far, shade('#1b4149', '#747d78'), shade('#183a42', '#7d8579'));
  pines(s, b, far, s.x0, s.x1, u * 4.4, u * 1.2, shade('#17363e', '#68726e'));
  mist(s, b, hy - u * 1, u * 7, shade('#86ab92', '#b5b9aa'), 0.45);
  const wood = rolling(s, hy + u * 1.6, u * 1, s.w * 0.6);
  land(s, m, wood, shade('#10262c', '#5b6455'), shade('#0b1a1f', '#4e5546'));
  pines(s, m, wood, s.x0, cx - u * 24, u * 19, u * 3.1, shade('#0d2228', '#46504b'));
  pines(s, m, wood, cx + u * 27, s.x1, u * 22, u * 3.3, shade('#0d2228', '#46504b'));
  pines(s, m, wood, cx - u * 24, cx + u * 27, u * 9, u * 2.3, shade('#11292f', '#525c55'));
  const yard = rolling(s, hy + u * 7, u * 0.7, s.w * 0.9);
  land(s, m, yard, shade('#1d3a35', '#6f704f'), shade('#0a1615', '#2f332a'), u * 26);
  const logs = { front: shade('#3a3733', '#7e7466'), side: shade('#232625', '#5a554c'), roof: shade('#1c2526', '#4a4b47'), trim: shade('#15191a', '#3b3932') };
  at(m, cx - u * 15, hy + u * 9, u * 0.5, () => house(m, { ...logs, w: 24, d: 40, h: 15, r: 13, glass: '#ffcb6b', door: shade('#1b1512', '#3d2f26'), panes: 3, face: 1, chimney: shade('#3d3532', '#877a6c') }));
  at(m, cx - u * 36, hy + u * 10, u * 0.42, () => house(m, { ...logs, w: 20, d: 24, h: 12, r: 10, glass: shade('#101617', '#33332d'), panes: 0, face: 0, door: shade('#141312', '#3d2f26') }));
  at(m, cx + u * 25, hy + u * 10, u * 0.46, () => house(m, { ...logs, w: 24, d: 26, h: 15, r: 12, glass: shade('#101617', '#33332d'), panes: 0, face: 0, door: shade('#141312', '#3d2f26') }));
  s.moving.push({ kind: 'smoke', x: cx + u * 9, y: hy - u * 7, size: u * 1.5, color: shade('#8fa8a2', '#a9aca4'), wind: 0.35, rise: 0.8, fade: 0.5 }, { kind: 'flicker', x: cx - u * 11, y: hy + u * 4, r: u * 7, color: '#ffc766' });
  if (rain) {
    // Standing water, and a field that went black.
    for (let i = 0; i < 9; i++) { m.fillStyle = see('#b7bcb0', 0.6); m.beginPath(); m.ellipse(cx + between(s, -46, 46) * u, hy + between(s, 11, 20) * u, u * between(s, 3, 10), u * between(s, 0.3, 0.8), 0, 0, TAU); m.fill(); }
    s.moving.push({ kind: 'rain', n: 150 });
    at(m, cx - u * 4, hy + u * 15.6, u * 0.12, () => person(m, '#2c2f2d', 'man'));
    at(m, cx + u * 1, hy + u * 15.8, u * 0.115, () => person(m, '#3a3733', 'woman'));
    at(m, cx + u * 5, hy + u * 16, u * 0.12, () => person(m, '#2c2f2d', 'child', { hat: false }));
  }
  const near = rolling(s, s.fy + u * 2.6, u * 1, s.w * 0.9);
  land(s, f, near, shade('#0c1d1c', '#3c4033'), shade('#050b0c', '#0e110f'), u * 30);
  // A slanted pole fence, as they build it in the north.
  const post = shade('#16211f', '#2b2d26');
  f.strokeStyle = post;
  for (let x = s.x0; x < s.x1; x += u * 2.1) {
    const y = near(x);
    f.lineWidth = u * 0.34;
    f.beginPath();
    f.moveTo(x, y + u * 1.2);
    f.lineTo(x + u * 9, y - u * 5.4);
    f.stroke();
    if (Math.round((x - s.x0) / (u * 2.1)) % 4 === 0) box(f, post, x, y - u * 7.4, u * 0.5, u * 9.4);
  }
  grass(s, f, near, u * 3.6, u * 0.6, shade('#122724', '#4a4e3d'));
}

function snowroad(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#7f9fb8', '#b2c3cb', '#ece0c4', '#fce6b2');
  glow(b, cx + u * 22, hy - u * 15, u * 50, '#fff4cf', 0.9);
  disc(b, cx + u * 22, hy - u * 15, u * 4.4, '#fffbe8');
  streaks(s, b, hy - u * 46, u * 40, 8, s.w * 0.7, '#f3ecdd', 0.5);
  const far = rolling(s, hy - u * 1.4, u * 1, s.w * 0.7);
  land(s, b, far, '#c3ccd0', '#dfe0da');
  pines(s, b, far, s.x0, s.x1, u * 4, u * 1.2, '#a3b2ba');
  mist(s, b, hy, u * 8, '#fff1cf', 0.6);
  const field = rolling(s, hy + u * 2, u * 1, s.w * 0.9);
  land(s, m, field, '#f4f0e2', '#a9bccd', u * 34);
  folds(s, m, (x) => field(x) + u * 4, see('#c3d0da', 0.5), 5, u * 26, u * 6);
  // The road, and everyone on it: a long line that winds in from under the sun. `z` is how far off.
  const road = (z: number) => [cx + u * (22 + (-50 + 15 * Math.sin(z * 0.85 - 0.6)) / z), hy + u * (1.6 + 15 / z)] as const;
  m.fillStyle = '#cfd9e0';
  m.beginPath();
  for (let z = 0.62; z < 14; z *= 1.04) { const [x, y] = road(z); m.lineTo(x - (u * 5) / z, y); }
  for (let z = 14; z > 0.62; z /= 1.04) { const [x, y] = road(z); m.lineTo(x + (u * 5) / z, y); }
  m.fill();
  for (let i = 88; i >= 0; i--) {
    const z = 1 + i * 0.115, [x, y] = road(z), k = 0.118 / z, color = mix('#222832', '#aab4b6', Math.min(1, (z - 1) / 10));
    if (i % 17 === 11) at(m, x, y, u * k * 2.5, () => sleigh(m, color, mix(color, '#7d3a35', 0.6), mix(color, '#4a352b', 0.5)), true);
    else if (i % 17 !== 10 && i % 17 !== 12) at(m, x + (between(s, -3, 3) * u) / z, y, u * k, () => person(m, color, 'man', { walk: i % 2 === 0, skin: mix(color, '#d8a888', 0.4) }));
  }
  const snowy = (c: Ctx, x: number, y: number, h: number) => {
    c.fillStyle = '#4d6470';
    c.beginPath();
    pine(s, c, x, y, h);
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = '#f6f6ee';
    for (let i = 0; i < 15; i++) { const t = (i + 1) / 15, yy = y - h + h * 0.95 * t, w = h * 0.2 * t; c.beginPath(); c.ellipse(x + between(s, -0.7, 0.35) * w, yy - h * 0.02, w * 0.8, h * 0.019, -0.2, 0, TAU); c.fill(); }
    c.restore();
  };
  for (const [x, y, h] of [[-44, 9, 26], [-35, 7, 19], [46, 8, 24], [38, 6, 16]]) snowy(m, cx + x * u, hy + y * u, h * u);
  const near = rolling(s, s.fy + u * 2, u * 1.5, s.w * 0.9);
  land(s, f, near, '#e6e9e6', '#22303f', u * 38);
  snowy(f, s.w * 0.04, near(0) + u * 2, u * 40);
  snowy(f, s.w * 0.97, near(s.w) + u * 2, u * 35);
  s.moving.push({ kind: 'snow', n: 40, wind: 0.35 });
}

/* ---- The Iron Range ---- */

function mine(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#8fa7ad', '#c3bfa9', '#e9c08c', '#e6a672');
  streaks(s, b, hy - u * 44, u * 46, 10, s.w * 0.8, '#f2dbb8', 0.45);
  glow(b, cx - u * 34, hy - u * 18, u * 40, '#fff0c8', 0.55);
  const rim = rolling(s, hy - u * 13, u * 1.2, s.w * 0.6);
  land(s, b, rim, '#b98a6c', '#b98a6c');
  pines(s, b, rim, s.x0, s.x1, u * 3.6, u * 1.5, '#8a8474');
  for (const x of [26, 31, 36]) { box(b, '#8d7f76', cx + x * u, hy - u * 30, u * 1.5, u * 18); }
  s.moving.push({ kind: 'smoke', x: cx + u * 26.8, y: hy - u * 30, size: u * 2.6, color: '#8f8279', wind: 0.9, rise: 0.5, fade: 0.7 });
  // The pit goes down in steps, each with its own track.
  const steps: [number, string, string][] = [[-10, '#c2805a', '#a9684a'], [-4.4, '#b26a48', '#96523a'], [1.6, '#a05238', '#843f2d'], [8, '#8f4331', '#6f3125']];
  steps.forEach(([d, top, low], i) => {
    const c = i < 2 ? b : m, l = rolling(s, hy + d * u, u * 0.5, s.w * 0.7);
    land(s, c, l, top, low, u * 7);
    c.fillStyle = see(low, 0.75);
    for (let x = s.x0; x < s.x1; x += u * between(s, 3, 6.4)) poly(c, see(low, 0.55), x, l(x) + u * 1, x + u * 2.6, l(x) + u * 1, x + u * between(s, 2, 4), l(x) + u * 5.4, x + u * 0.6, l(x) + u * 5.4);
    box(c, see('#ffdcae', 0.5), s.x0, 0, 0, 0);
    c.strokeStyle = see('#f0b98a', 0.8);
    c.lineWidth = u * 0.3;
    c.beginPath();
    trace(c, l, s.x0, s.x1);
    c.stroke();
  });
  const cars = (c: Ctx, x: number, y: number, k: number, n: number, dark: string, ore: string) => {
    at(c, x, y, k, () => engine(c, dark, mix(dark, '#ffffff', 0.25), mix(dark, '#d9a060', 0.6), '#ffc672', false));
    for (let i = 0; i < n; i++) at(c, x + (48 + i * 31) * k, y, k, () => {
      fill(c, dark, 'M-14 -5 L-15 -19 H15 L14 -5Z');
      fill(c, ore, 'M-14 -19 Q-7 -25 0 -23 Q8 -26 14 -19Z');
      disc(c, -9, -3, 3, dark);
      disc(c, 9, -3, 3, dark);
    });
  };
  cars(b, cx - u * 30, hy - u * 4, u * 0.2, 9, '#5f4a48', '#a85a40');
  s.moving.push({ kind: 'smoke', x: cx - u * 35.4, y: hy - u * 13, size: u * 1.8, color: '#efe0cf', wind: 0.8, rise: 0.8, fade: 0.7 });
  const floor = hy + u * 14;
  at(m, cx + u * 2, floor, u * 0.62, () => shovel(m, '#2e2b2f', '#5c5258', '#241f22', '#ffb45e'));
  poly(m, '#7a3526', cx - u * 50, floor + u, cx - u * 47, floor - u * 9, cx - u * 41, floor - u * 12, cx - u * 36, floor - u * 7, cx - u * 30, floor - u * 1, cx - u * 28, floor + u);
  poly(m, '#a9543a', cx - u * 50, floor + u, cx - u * 47, floor - u * 9, cx - u * 41, floor - u * 12, cx - u * 42, floor - u * 3, cx - u * 46, floor + u);
  s.moving.push({ kind: 'smoke', x: cx + u * 27.8, y: floor - u * 33.4, size: u * 3.2, color: '#f4ead9', wind: 0.7, rise: 1 }, { kind: 'flicker', x: cx + u * 25, y: floor - u * 12, r: u * 7, color: '#ffae58' });
  for (const [x, h] of [[-25, 9.4], [-21, 9], [41, 9.6]] as const) at(m, cx + x * u, floor + u * 0.4, (u * h) / 100, () => person(m, '#33272a', 'man', { walk: x === -21 }));
  const near = rolling(s, s.fy, u * 1.4, s.w * 0.7);
  land(s, f, near, '#6a2e22', '#140b0b', u * 36);
  for (let i = 0; i < 46; i++) { const x = between(s, s.x0, s.x1), r = u * between(s, 0.5, 1.8), y = near(x) + u * between(s, 0, 8); poly(f, pickOf(s, ['#84402d', '#5a271e', '#9a4e36']), x - r, y, x - r * 0.4, y - r, x + r * 0.5, y - r * 0.9, x + r, y); }
}

function lake(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#060d1b', '#0b1c33', '#16385a', '#2c5f7c', '#6c93a0');
  stars(s, b, northSky(s, -13, 0.16), hy - u * 6, 340);
  const far = rolling(s, hy - u * 1.6, u * 1.2, s.w * 0.8);
  land(s, b, far, '#173248', '#173248');
  pines(s, b, far, s.x0, s.x1, u * 3.4, u * 1.1, '#142d41');
  water(s, m, hy, '#4b7c90', '#050b14', '#b9d6dc', 0.3);
  mist(s, m, hy + u, u * 4, '#a6c6cc', 0.35);
  const isle: Ground = (x) => hy + u * 1.4 - Math.max(0, 1 - ((x - (cx + u * 30)) / (u * 15)) ** 2) * u * 3;
  m.save();
  m.beginPath();
  m.rect(cx + u * 15, 0, u * 30, hy + u * 1.5);
  m.clip();
  land(s, m, isle, '#0d2032', '#0d2032');
  pines(s, m, isle, cx + u * 18, cx + u * 42, u * 12, u * 2.2, '#0d2032');
  m.restore();
  // The point they've camped on.
  const point: Ground = (x) => s.fy - u * 5 + Math.max(0, (x - (cx + u * 8)) / u) ** 1.35 * u * 0.34 + Math.sin(x / (u * 5)) * u * 0.5;
  land(s, f, point, '#15212b', '#05080d', u * 26);
  pines(s, f, point, s.x0, cx - u * 33, u * 34, u * 6, '#070f18');
  const fx = cx - u * 12, fy = point(cx - u * 12) + u * 1.4;
  glow(f, fx, fy - u * 2, u * 24, '#ff9a48', 0.55);
  f.fillStyle = see('#e98a44', 0.28);
  f.beginPath();
  f.ellipse(fx, fy + u * 1.2, u * 17, u * 2.4, 0, 0, TAU);
  f.fill();
  const sit = (x: number, color: string, lit: string, flip: boolean) => at(f, fx + x * u, fy + u * 0.8, u * 0.12, () => {
    fill(f, color, 'M-16 0 C-18 -22 -14 -44 -4 -50 C6 -50 10 -42 11 -30 L30 -24 L33 0 L25 0 L23 -15 L4 -14 L2 0Z');
    disc(f, 1, -59, 8.6, mix(lit, '#b0714c', 0.5));
    fill(f, color, 'M-10 -61 L11 -63 L10 -66 L6 -66 L4 -73 L-7 -72 L-8 -65Z');
    fill(f, see(lit, 0.75), 'M8 -42 C11 -36 11 -32 11 -30 L30 -24 L31 -20 L8 -26Z');
  }, flip);
  sit(-8, '#1b2029', '#e8965a', false);
  sit(8.4, '#1f2631', '#e8965a', true);
  at(f, fx, fy + u * 0.8, u * 0.1, () => { stroke(f, '#3a2418', 3.4, 'M-16 2 L14 -7', 'M15 2 L-13 -7'); fill(f, '#ff8a36', 'M-11 -4 C-14 -18 -4 -22 -5 -38 C4 -30 3 -22 7 -24 C14 -16 13 -6 10 -4Z'); fill(f, '#ffd983', 'M-6 -4 C-8 -14 -1 -16 -1 -25 C5 -18 7 -10 5 -4Z'); });
  at(f, cx + u * 21, s.fy + u * 1.6, u * 0.46, () => canoe(f, '#31444d', '#6e8a90'));
  s.moving.push({ kind: 'flicker', x: fx, y: fy - u * 1.6, r: u * 15, color: '#ff9a48' }, { kind: 'sparks', x: fx, y: fy - u * 3.4, size: u * 0.22 });
}

function duluth(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#5b9ac0', '#9cc7d3', '#dfe6d6', '#fbe3bd');
  cloud(s, b, cx + u * 30, hy - u * 62, u * 42, '#d6e2e2', '#ffffff');
  cloud(s, b, cx - u * 30, hy - u * 72, u * 30, '#cfdfe2', '#ffffff');
  // The city climbs its hill from the lake.
  const ridge: Ground = (x) => hy - u * 22 * Math.max(0, Math.min(1, (cx + u * 46 - x) / (u * 84))) ** 0.8 - Math.sin(x / (u * 9)) * u * 0.7;
  land(s, b, ridge, '#8fae97', '#b9c3a6', u * 24);
  for (let i = 0; i < 190; i++) {
    const x = between(s, s.x0, cx + u * 40), top = ridge(x), t = s.rnd(), y = top + (hy - top) * (0.16 + 0.84 * t), w = u * between(s, 1, 2), h = u * between(s, 0.9, 2.1);
    if (y > hy) continue;
    const wall = mix(pickOf(s, ['#f4ead2', '#e0c9a6', '#c98d70', '#dfe3de', '#b9a08a']), '#a9c0b8', 0.35);
    box(b, wall, x, y - h, w, h);
    poly(b, mix('#7f6a66', '#a9c0b8', 0.35), x - u * 0.2, y - h, x + w / 2, y - h - u * 0.9, x + w + u * 0.2, y - h);
  }
  for (const [x, h] of [[-26, 14], [-19, 18], [-13, 12], [-33, 11]]) { box(b, '#d3c5ad', cx + x * u, hy - h * u, u * 4, h * u); box(b, '#a9a295', cx + (x + 2.6) * u, hy - h * u, u * 1.4, h * u); for (let y = 2; y < h - 1; y += 2) box(b, '#8f9a9c', cx + (x + 0.5) * u, hy - (h - y) * u, u * 1.7, u * 0.7); }
  mist(s, b, hy - u, u * 7, '#f3ead2', 0.5);
  water(s, m, hy, '#a6cad0', '#23465a', '#ffffff', 0.5);
  const y = hy + u * 7;
  at(m, cx + u * 1, y + u * 3, u * 0.56, () => oreBoat(m, '#7d3b30', '#b5604a', '#f2ead9', '#3b4a53', '#3a3a3e'));
  s.moving.push({ kind: 'smoke', x: cx + u * 34.6, y: y - u * 13, size: u * 1.9, color: '#6f7377', wind: 0.9, rise: 0.5, fade: 0.6 });
  const k = Math.min(0.86, (y - s.h * 0.06) / (u * 100));
  at(m, cx, y, u * k, () => liftBridge(m, '#3f5560', '#71868d', 40));
  for (const dir of [-1, 1]) {
    const x = cx + dir * u * 44 * k;
    poly(m, '#c9c1ae', x - u * 9, y, x + u * 9, y, x + u * 10, y + u * 3.4, x - u * 10, y + u * 3.4);
    poly(m, '#8d8a80', x - u * 10, y + u * 2, x + u * 10, y + u * 2, x + u * 10, y + u * 3.6, x - u * 10, y + u * 3.6);
  }
  // The pier, and two people on it.
  const near = s.fy;
  wash(s, f, near, s.y1, '#aaa493', '#3c474e', '#131c23');
  box(f, '#d7cfba', s.x0, near, s.x1 - s.x0, u * 0.8);
  for (let x = s.x0; x < s.x1; x += u * 13) box(f, '#857f73', x, near + u * 0.8, u * 0.4, u * 9);
  at(f, cx - u * 18, near + u * 0.6, u * 0.13, () => person(f, '#2c3644', 'man'));
  at(f, cx - u * 14, near + u * 0.6, u * 0.125, () => person(f, '#f4ecd9', 'woman', { skin: '#c99a7a' }));
  s.moving.push({ kind: 'gulls', x: cx - u * 14, y: hy - u * 26, n: 7, size: u * 1.5, color: '#ffffff' }, { kind: 'glints', x: cx + u * 10, y: hy + u * 1, w: u * 70, h: u * 9, color: '#ffffff', n: 16 });
}

/* ---- Ohio, the war, West Virginia ---- */

function homestead(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s, night = s.mood === 'night';
  if (night) {
    wash(s, b, s.y0, hy + 2, '#0b1426', '#15243d', '#2b4160', '#56708c');
    stars(s, b, { ...northSky(s, -13, 0.02), y: -s.h }, hy - u * 16, 200);
  } else {
    wash(s, b, s.y0, hy + 2, '#8fa9bb', '#bcc4c2', '#ecd3b0', '#f8c998');
    streaks(s, b, hy - u * 48, u * 44, 10, s.w * 0.7, '#f4e0cc', 0.5);
    glow(b, cx - u * 38, hy - u * 8, u * 46, '#ffeac4', 0.7);
  }
  const c3 = (n: string, d: string) => (night ? n : d);
  for (const [d, amp, color] of [[-9, 4, c3('#33496a', '#b3aea7')], [-3, 3.4, c3('#26395a', '#9c9080')]] as const) {
    const l = rolling(s, hy + d * u, u * amp, s.w * 0.8);
    land(s, b, l, color, color);
    b.fillStyle = mix(color, c3('#0f1b30', '#6e6358'), 0.35);
    for (let x = s.x0; x < s.x1; x += u * 0.9) b.fillRect(x, l(x) - u * between(s, 0.8, 2.4), u * 0.22, u * 2.4);
  }
  const yard = hill(rolling(s, hy + u * 8, u * 0.8, s.w), cx + u * 4, u * 34, u * 3);
  land(s, m, yard, c3('#8ea4c4', '#b89f6c'), c3('#2c3d5c', '#4f4632'), u * 32);
  bare(s, m, cx - u * 34, yard(cx - u * 34) + u, u * 38, c3('#16213a', '#5d5049'));
  bare(s, m, cx + u * 42, yard(cx + u * 42) + u, u * 27, c3('#16213a', '#665850'));
  const hx = cx - u * 12, hg = yard(cx) + u * 2.4;
  at(m, hx, hg, u * 0.56, () => {
    house(m, { w: 27, d: 36, h: 19, r: 14, front: c3('#3d4250', '#a88a63'), side: c3('#272d3d', '#75603f'), roof: c3('#aebdd6', '#5f5548'), glass: c3('#ffcf75', '#4a4640'), door: c3('#2b2320', '#5b4531'), panes: 2, face: 1, chimney: c3('#544b50', '#8d6a57'), trim: c3('#1c2233', '#5b4a35') });
    m.strokeStyle = see(c3('#1c2233', '#5b4a35'), 0.45);
    m.lineWidth = 0.5;
    for (let y = -3; y > -19; y -= 3.2) { m.beginPath(); m.moveTo(0, y); m.lineTo(27, y); m.lineTo(63, y - 1.7); m.stroke(); }
  });
  if (night) {
    glow(m, hx + u * 5, hg - u * 7, u * 15, '#ffc768', 0.55);
    s.moving.push({ kind: 'flicker', x: hx + u * 5, y: hg - u * 8, r: u * 11, color: '#ffc768' });
  } else {
    // A carpenter's yard: a frame going up, and boards on trestles.
    at(m, cx + u * 26, yard(cx + u * 26) + u * 3, u * 0.5, () => {
      const wood = '#d3b07a', dark = '#8d6c43';
      for (const x of [12, 30]) for (const y of [-1, -2]) stroke(m, dark, 1.2, `M${x} ${y} V-24`);
      for (const x of [-4, 6, 16, 26]) { stroke(m, wood, 1.5, `M${x} 0 V-22`); stroke(m, wood, 1.2, `M${x} -22 L${x + 9} -33 L${x + 18} -22`); }
      stroke(m, wood, 1.5, 'M-4 -22 H44', 'M5 -33 H35', 'M-4 -11 H26');
    });
    at(m, cx + u * 12, yard(cx + u * 12) + u * 6.4, u * 0.3, () => {
      for (const x of [0, 30]) stroke(m, '#7c5f3e', 1.8, `M${x - 4} 0 L${x} -13 L${x + 4} 0`);
      for (const [y, c] of [[-14, '#e2c48d'], [-16.4, '#cba66b'], [-18.8, '#ead09d']] as const) box(m, c, -10, y, 52, 2.1);
    });
    at(m, cx + u * 8, yard(cx + u * 8) + u * 7, u * 0.125, () => person(m, '#34302f', 'man'));
  }
  s.moving.push({ kind: 'smoke', x: hx + u * 30.6, y: hg - u * 24, size: u * 1.6, color: c3('#8494ad', '#f1e6da'), wind: 0.5, rise: 0.8, fade: 0.5 });
  const near = rolling(s, s.fy + u * 3, u * 1.2, s.w * 0.9);
  land(s, f, near, c3('#5d7396', '#5c4f33'), c3('#070c17', '#100e0b'), u * 34);
  // A split-rail fence, laid in zigzags.
  const rail = c3('#121b2e', '#3a3126');
  f.strokeStyle = rail;
  f.lineWidth = u * 0.5;
  for (let x = s.x0, i = 0; x < s.x1; x += u * 10, i++) for (const d of [0.6, 2.4, 4.2]) { f.beginPath(); f.moveTo(x - u * 0.9, near(x) - u * (d + (i % 2 ? 0 : 1.2))); f.lineTo(x + u * 10.9, near(x + u * 10) - u * (d + (i % 2 ? 1.2 : 0))); f.stroke(); }
  if (night) s.moving.push({ kind: 'snow', n: 46, wind: 0.1 });
  else grass(s, f, near, u * 4, u * 0.55, '#7d6a42');
}

function camp(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#8aa0a8', '#c0b9ae', '#eec3a0', '#f7ab83');
  glow(b, cx + u * 20, hy - u * 9, u * 44, '#ffe3b6', 0.85);
  disc(b, cx + u * 20, hy - u * 9, u * 4, '#fff0cf');
  const trunks = (c: Ctx, y: number, n: number, color: string, w: number, h: number) => {
    for (let i = 0; i < n; i++) {
      const x = s.x0 + ((i + between(s, 0.1, 0.9)) / n) * (s.x1 - s.x0), t = u * w * between(s, 0.6, 1.3);
      poly(c, color, x - t, y, x - t * 0.6, y - h * u, x + t * 0.6, y - h * u, x + t, y);
      c.strokeStyle = color;
      for (let j = 0; j < 7; j++) { c.lineWidth = t * 0.45; const by = y - u * between(s, 30, 110), dir = s.rnd() < 0.5 ? -1 : 1; c.beginPath(); c.moveTo(x, by); c.quadraticCurveTo(x + dir * u * 3, by - u * 3, x + dir * u * between(s, 4, 9), by - u * between(s, 5, 10)); c.stroke(); }
    }
  };
  trunks(b, hy + u * 2, 30, '#c9aa98', 0.5, 150);
  mist(s, b, hy - u * 4, u * 22, '#fbd7b6', 0.75);
  trunks(b, hy + u * 4, 15, '#a58d85', 0.9, 150);
  mist(s, b, hy, u * 12, '#f7cfae', 0.8);
  const floor = rolling(s, hy + u * 4, u * 0.7, s.w * 0.8);
  land(s, m, floor, '#a99873', '#57553f', u * 30);
  // The log church the battle was named for.
  at(m, cx - u * 41, floor(cx - u * 41) + u * 1.6, u * 0.4, () => {
    house(m, { w: 25, d: 32, h: 16, r: 12, front: '#8a7462', side: '#5f5149', roof: '#6d6058', glass: '#3a322e', door: '#3a2c26', panes: 2, face: 0, trim: '#4c4038' });
  });
  const rows: [number, number, number][] = [[7.4, 0.24, 9], [10.4, 0.34, 6], [14.6, 0.48, 4]];
  rows.forEach(([d, k, n], r) => {
    for (let i = 0; i < n; i++) at(m, cx + u * (-16 + r * -5 + i * (38 * k + 3.4)), hy + d * u, u * k, () => tent(m, mix('#fbf1dc', '#e9c7a8', 0.5 - r * 0.25), mix('#b5a99c', '#d9b49a', 0.5 - r * 0.25), '#5a4c46'));
  });
  // Redbud and peach were out that week.
  for (const [x, y, h] of [[-27, 11, 17], [40, 9, 15], [-46, 15, 20]]) {
    const px = cx + x * u, py = hy + y * u;
    bare(s, m, px, py, h * u, '#5f4a4a');
    for (let i = 0; i < 150; i++) { const a = s.rnd() * TAU, r = Math.sqrt(s.rnd()) * h * u * 0.36; disc(m, px + Math.cos(a) * r * 1.15, py - h * u * 0.72 + Math.sin(a) * r * 0.86, u * between(s, 0.2, 0.46), pickOf(s, ['#e59aa6', '#f4c0c0', '#cf7390'])); }
  }
  const stand = (x: number, y: number, h: number, more = {}) => at(m, cx + x * u, hy + y * u, (u * h) / 100, () => person(m, '#2b3446', 'man', more));
  stand(-9, 13, 9.4);
  stand(-5.6, 13.2, 9.2, { walk: true });
  stand(24, 17, 12);
  stand(29, 17.2, 12, { walk: true });
  stand(12, 16.4, 11);
  s.moving.push({ kind: 'smoke', x: cx + u * 4, y: hy + u * 15, size: u * 1.5, color: '#f3dcc6', wind: 0.25, rise: 0.9, fade: 0.55 }, { kind: 'flicker', x: cx + u * 4, y: hy + u * 15.6, r: u * 5, color: '#ff9d4f' });
  trunks(f, s.fy + u * 8, 3, '#2f2826', 2, 130);
  const near = rolling(s, s.fy + u * 2, u * 1.2, s.w * 0.8);
  land(s, f, near, '#474330', '#0f0f0d', u * 34);
  grass(s, f, near, u * 3.4, u * 0.55, '#6b6646');
}

function prison(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#27344c', '#4a5570', '#857f96', '#bfa3a0');
  streaks(s, b, hy - u * 50, u * 56, 16, s.w * 0.9, '#2f3c55', 0.4);
  const bank = rolling(s, hy - u * 1, u * 1.6, s.w * 0.9);
  land(s, b, bank, '#77809a', '#8d93a8');
  // The river below, half frozen.
  const hillside: Ground = (x) => hy + u * 8 - u * 8 * Math.max(0, Math.min(1, (x - (cx - u * 44)) / (u * 40))) ** 1.2;
  water(s, m, hy + u * 1, '#a7a0ae', '#4d5670', '#e6e2ea', 0.5, hy + u * 16);
  land(s, m, hillside, '#c9cfde', '#68748f', u * 26);
  const wall = { x: cx - u * 20, y: hy + u * 3, k: u * 0.6 };
  at(m, wall.x, wall.y, wall.k, () => {
    // The cell house behind the wall.
    poly(m, '#6e6b78', 14, -20, 92, -24, 92, -62, 14, -58);
    poly(m, '#dfe4ee', 11, -58, 95, -62.4, 90, -70, 17, -66);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) box(m, i === 4 && r === 1 ? '#ffc76a' : '#31334a', 18.4 + i * 6, -53 + r * 10.4 - i * 0.3, 2, 5.6);
    // The wall itself, in courses of stone, with a watch box at its corner.
    poly(m, '#8b8790', 0, 0, 110, -3, 110, -29, 0, -26);
    poly(m, '#6a6876', 0, 0, -20, -5, -20, -29, 0, -26);
    poly(m, '#e9edf4', -1, -26, 110, -29, 110, -31, -1, -28.2);
    poly(m, '#dfe4ee', -1, -26, -20.6, -29, -20.6, -31, -1, -28.2);
    for (let y = -22; y < 0; y += 4.4) { stroke(m, see('#5a5764', 0.6), 0.45, `M0 ${y} L110 ${y - 2.6}`); for (let x = (Math.abs(y) % 3) * 2.4; x < 110; x += 9) stroke(m, see('#5a5764', 0.5), 0.45, `M${x} ${y - x * 0.024} v4.2`); }
    poly(m, '#5d5b69', -6, -28, 5, -28, 5, -41, -6, -41);
    poly(m, '#e9edf4', -8, -41, 7, -41, -0.5, -48);
    box(m, '#ffd58a', -3, -38, 5, 5);
    box(m, '#3a3947', 46, -18, 12, 17);
  });
  glow(m, wall.x - u * 0.3, wall.y - u * 21.4, u * 13, '#ffd58a', 0.6);
  s.moving.push({ kind: 'flicker', x: wall.x - u * 0.3, y: wall.y - u * 21.4, r: u * 10, color: '#ffd58a' });
  at(m, cx - u * 30, hillside(cx - u * 30) + u * 6, u * 0.13, () => { person(m, '#232a3d', 'man'); stroke(m, '#232a3d', 2.6, 'M17 2 L15 -112'); });
  at(m, cx + u * 12, hy + u * 11, u * 0.14, () => { person(m, '#232a3d', 'man', { walk: true }); stroke(m, '#232a3d', 2.6, 'M18 -38 L10 -118'); });
  const near = rolling(s, s.fy + u * 1, u * 1.3, s.w * 0.9);
  land(s, f, near, '#a9b2c8', '#0e1322', u * 36);
  bare(s, f, s.w * 0.05, near(0) + u * 2, u * 46, '#1b2032');
  s.moving.push({ kind: 'snow', n: 170, wind: 0.8 });
}

function derricks(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#5f7f8c', '#a9ab96', '#edc07e', '#f6a765');
  glow(b, cx - u * 24, hy - u * 12, u * 56, '#ffe9b4', 0.85);
  disc(b, cx - u * 24, hy - u * 12, u * 4.4, '#fff4d2');
  streaks(s, b, hy - u * 46, u * 44, 8, s.w * 0.7, '#f4d6a6', 0.5);
  const ranges: [number, number, string, string, number, number][] = [[-7, 4.6, '#bda27c', '#a98f70', 13, 0.1], [-1, 4.4, '#9a8565', '#7d6b53', 9, 0.17]];
  ranges.forEach(([d, amp, color, wood, n, k]) => {
    const l = rolling(s, hy + d * u, u * amp, s.w * 0.75);
    land(s, b, l, color, mix(color, '#f0b978', 0.3), u * 16);
    for (let i = 0; i < n; i++) { const x = s.x0 + ((i + between(s, 0.2, 0.8)) / n) * (s.x1 - s.x0); at(b, x, l(x) + u * 0.4, u * k, () => derrick(b, wood, wood, k > 0.12)); }
    mist(s, b, hy + (d + 5) * u, u * 9, '#f5c68c', 0.6);
  });
  const mids = hill(rolling(s, hy + u * 8, u * 2, s.w * 0.9), cx + u * 20, u * 34, u * 7);
  land(s, m, mids, '#6f6142', '#3a3324', u * 30);
  for (const [x, k] of [[-38, 0.27], [-25, 0.31], [43, 0.33]]) at(m, cx + x * u, mids(cx + x * u) + u * 0.8, u * k, () => derrick(m, '#4a3b2b', '#64523b'));
  const big = cx + u * 12, by = mids(big) + u * 2;
  at(m, big + u * 13, by + u * 0.6, u * 0.36, () => house(m, { w: 18, d: 28, h: 15, r: 7, front: '#8a6c48', side: '#57452f', roof: '#3f382f', glass: '#ffc776', door: '#3a2c1f', panes: 1, face: 0, trim: '#3f3224' }));
  at(m, big, by, u * 0.68, () => derrick(m, '#3a2d21', '#5d4a35'));
  // Two men on the rig, sixty feet up.
  at(m, big + u * 2.9, by - u * 41, u * 0.062, () => person(m, '#241d19', 'man'));
  at(m, big - u * 3.6, by - u * 32.7, u * 0.062, () => person(m, '#241d19', 'man', { walk: true }));
  at(m, big - u * 15, by + u * 2, u * 0.07, () => person(m, '#2b231d', 'man'));
  s.moving.push({ kind: 'smoke', x: big + u * 23, y: by - u * 8, size: u * 2, color: '#f6e2c2', wind: 0.7, rise: 0.7, fade: 0.7 });
  const near = rolling(s, s.fy + u * 3, u * 1.5, s.w * 0.8);
  land(s, f, near, '#2e281c', '#0b0a08', u * 32);
  for (let x = s.x0; x < s.x1; x += u * 4.6) leafy(s, f, x, near(x) + u * 2.6, u * between(s, 6, 11), '#2a2519', '#3d3523', '#1c1811');
}

function road(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#2c3558', '#66557c', '#c0708a', '#f6a27a');
  stars(s, b, { ...northSky(s, -13, 0.02), y: -s.h }, hy - u * 50, 60);
  glow(b, cx, hy - u * 2, u * 50, '#ffcb8e', 0.75);
  streaks(s, b, hy - u * 30, u * 34, 12, s.w * 0.7, '#f4a093', 0.45);
  const far = rolling(s, hy - u * 3, u * 2.4, s.w * 0.7);
  land(s, b, far, '#7b5c7c', '#8d6579');
  // Rubber works on the skyline.
  for (const [x, h] of [[-12, 17], [-8, 20], [-4, 15], [14, 13]]) { poly(b, '#5d4a6b', cx + (x - 0.7) * u, hy, cx + (x - 0.45) * u, hy - h * u, cx + (x + 0.45) * u, hy - h * u, cx + (x + 0.7) * u, hy); s.moving.push({ kind: 'smoke', x: cx + x * u, y: hy - h * u, size: u * 1.8, color: '#8a6a85', wind: 0.8, rise: 0.4, fade: 0.6 }); }
  for (let i = 0; i < 12; i++) { const x = cx + (-22 + i * 4) * u, h = u * between(s, 2.4, 6); box(b, '#5d4a6b', x, hy - h, u * 3.8, h); for (let j = 0; j < 3; j++) box(b, '#ffcf8a', x + u * (0.5 + j * 1.1), hy - h + u * 0.8, u * 0.5, u * 0.5); }
  const fields = rolling(s, hy + u * 0.6, u * 0.8, s.w * 0.9);
  land(s, m, fields, '#4b4462', '#1d1d30', u * 34);
  const edge = (t: number, side: number) => [cx + side * u * (0.5 + t ** 1.5 * 27) + u * 9 * Math.sin(t * 2.2) * (1 - t), hy + u * (1 + t ** 1.4 * 44)] as const;
  const strip = (a: number, z: number, color: string, from = 0, to = 1.3) => { m.fillStyle = color; m.beginPath(); for (let t = from; t <= to; t += 0.02) m.lineTo(...edge(t, a)); for (let t = to; t >= from; t -= 0.02) m.lineTo(...edge(t, z)); m.fill(); };
  strip(-1, 1, '#35334a');
  strip(-1, -0.95, '#b79aa6');
  strip(0.95, 1, '#b79aa6');
  for (let t = 0.1; t < 1.2; t += 0.1) strip(-0.02, 0.02, '#f0cf9a', t, t + 0.05);
  for (let i = 0; i < 6; i++) { const t = 0.1 + i * 0.15, [x, y] = edge(t, 1.34); at(m, x, y, u * (0.05 + t * 0.62), () => pole(m, '#2a2438')); }
  // The car, seen from behind, going home.
  const [x, y] = edge(0.45, 0.46);
  at(m, x, y, u * 0.2, () => {
    fill(m, '#232036', 'M-22 0 V-5 H-15 V0Z', 'M15 0 V-5 H22 V0Z');
    fill(m, '#3d5b72', 'M-26 -5 C-27 -14 -25 -19 -20 -20 L20 -20 C25 -19 27 -14 26 -5Z', 'M-17 -20 C-15 -29 -12 -31 0 -31 C12 -31 15 -29 17 -20Z');
    fill(m, '#8fb0bd', 'M-13 -20.6 C-11.6 -27 -9 -28.4 0 -28.4 C9 -28.4 11.6 -27 13 -20.6Z');
    fill(m, '#c9d3d8', 'M-27 -8 H27 V-4.6 H-27Z');
    for (const dx of [-21, 21]) disc(m, dx, -13, 2.8, '#ff5a46');
  });
  for (const dx of [-21, 21]) glow(m, x + dx * u * 0.2, y - u * 2.6, u * 5, '#ff5a46', 0.6);
  pines(s, m, fields, s.x0, cx - u * 30, u * 9, u * 2.6, '#2f2c48');
  const near = (q: number) => s.fy + u * 7 + ((q - cx) / s.w) ** 2 * -u * 24;
  land(s, f, near, '#1b1a2b', '#08080f', u * 24);
  grass(s, f, near, u * 6, u * 0.55, '#211f33');
}

/* ---- Cities and football ---- */

function city(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#0c1730', '#1b2b4d', '#3a4a70', '#7a7490');
  const block = (c: Ctx, x: number, w: number, h: number, wall: string, side: string, lit: string, share: number, top?: 'step' | 'mast') => {
    const X = cx + x * u, Y = hy + u * 4;
    box(c, wall, X, Y - h * u, w * u, h * u);
    box(c, side, X + w * u * 0.68, Y - h * u, w * u * 0.32, h * u);
    if (top) { box(c, wall, X + w * u * 0.2, Y - (h + 5) * u, w * u * 0.6, u * 5); box(c, side, X + w * u * 0.56, Y - (h + 5) * u, w * u * 0.24, u * 5); }
    if (top === 'mast') box(c, side, X + w * u * 0.48, Y - (h + 17) * u, u * 0.5, u * 12);
    for (let yy = 2; yy < h - 3; yy += 1.9) for (let xx = 0.8; xx < w - 1; xx += 1.35) if (s.rnd() < share) box(c, s.rnd() < 0.8 ? lit : '#fff6dc', X + xx * u, Y - (h - yy) * u, u * 0.62, u * 0.9);
  };
  const from = (s.x0 - cx) / u, to = (s.x1 - cx) / u;
  for (let x = from; x < to; x += 6.4) block(b, x + between(s, -1, 1), between(s, 6, 9), between(s, 16, 40), '#2b3b60', '#243354', '#8a90a4', 0.16);
  mist(s, b, hy - u * 2, u * 26, '#7a7ea0', 0.5);
  for (const [x, w, h, top] of [[-55, 11, 34], [-43, 10, 46, 'step'], [-31, 13, 30], [-17, 11, 55, 'mast'], [-4, 13, 38], [10, 12, 62, 'mast'], [24, 12, 42, 'step'], [37, 14, 33], [52, 12, 49, 'step'], [-69, 12, 42, 'step'], [-82, 11, 31], [-95, 12, 50, 'mast'], [-108, 13, 36]] as [number, number, number, ('step' | 'mast')?][]) if (x + w > from && x < to) block(m, x, w, h, pickOf(s, ['#1d2a49', '#22304f', '#1a2542']), '#131c35', '#ffcf7e', 0.4, top);
  // The hotel, every window lit, with its sign.
  const X = cx - u * 13, Y = hy + u * 7;
  box(m, '#5a4244', X, Y - u * 31, u * 27, u * 31);
  box(m, '#3d2e37', X + u * 20, Y - u * 31, u * 7, u * 31);
  box(m, '#8d7264', X - u * 0.8, Y - u * 32.4, u * 28.6, u * 1.8);
  for (let r = 0; r < 6; r++) for (let i = 0; i < 9; i++) box(m, (r * 7 + i * 5) % 11 < 8 ? '#ffdc96' : '#6a5458', X + u * (1.4 + i * 2.85), Y - u * (28.8 - r * 3.9), u * 1.5, u * 2.4);
  poly(m, '#b0493c', X + u * 7, Y - u * 5, X + u * 20, Y - u * 5, X + u * 21, Y - u * 2.6, X + u * 6, Y - u * 2.6);
  box(m, '#ffe7b0', X + u * 9, Y - u * 2.6, u * 9, u * 2.6);
  glow(m, X + u * 13.5, Y - u * 1, u * 16, '#ffd58a', 0.6);
  s.moving.push({ kind: 'flicker', x: X + u * 13.5, y: Y - u * 2, r: u * 11, color: '#ffd58a' });
  wash(s, f, Y, s.y1, '#4f5573', '#1b2138', '#090c18');
  f.globalAlpha = 0.5;
  for (let i = 0; i < 60; i++) { f.fillStyle = pickOf(s, ['#ffcf7e', '#ffe7b0', '#8a90a4']); f.beginPath(); f.ellipse(between(s, s.x0, s.x1), Y + u * between(s, 1, 20), u * between(s, 0.4, 1), u * between(s, 0.14, 0.3), 0, 0, TAU); f.fill(); }
  f.globalAlpha = 1;
  at(f, cx + u * 22, Y + u * 6, u * 0.34, () => car(f, '#1a2036', '#4b587c', '#7f8fb0', '#0b0e18'));
  at(f, cx - u * 27, Y + u * 8, u * 0.38, () => car(f, '#3b2530', '#7e5560', '#9aa3b8', '#0b0e18'), true);
  for (const [dx, y, r, c] of [[11.6, 2, 6, '#fff0c8'], [-37.6, 3.6, 6, '#ff5a46'], [-15, 3.6, 6, '#fff0c8']] as const) glow(f, cx + dx * u, Y + y * u, u * r, c, 0.6);
  for (const [dx, h] of [[-4, 9], [2, 8.6], [9, 9]] as const) at(f, cx + dx * u, Y + u * 2, (u * h) / 100, () => person(f, '#171b2c', dx === 2 ? 'woman' : 'man', { walk: dx === 9 }));
  s.moving.push({ kind: 'snow', n: 120, wind: 0.3 });
}

function stadium(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s, snow = s.mood === 'snow';
  const c3 = (w: string, d: string) => (snow ? w : d);
  if (snow) wash(s, b, s.y0, hy + 2, '#3d4a68', '#6c7690', '#a7a6b6', '#d8c7c4');
  else {
    wash(s, b, s.y0, hy + 2, '#2f79b5', '#6aadd4', '#b9dbe0', '#eaeed2');
    cloud(s, b, cx + u * 28, hy - u * 68, u * 40, '#d3e2e6', '#ffffff');
    cloud(s, b, cx - u * 36, hy - u * 60, u * 34, '#cfe0e6', '#ffffff');
  }
  // Lights on their towers, then the tiers of a stand that curves away.
  for (const [x, h] of [[-42, 52], [-14, 58], [18, 58], [45, 52]]) {
    for (const d of [-1.1, 1.1]) { b.strokeStyle = c3('#4a546c', '#8fa0a8'); b.lineWidth = u * 0.35; b.beginPath(); b.moveTo(cx + (x + d * 1.5) * u, hy); b.lineTo(cx + (x + d) * u, hy - h * u); b.stroke(); }
    for (let y = 6; y < h; y += 5) { b.lineWidth = u * 0.18; b.beginPath(); b.moveTo(cx + (x - 1.5) * u, hy - y * u); b.lineTo(cx + (x + 1.5) * u, hy - (y + 5) * u); b.stroke(); }
    box(b, c3('#4a546c', '#8fa0a8'), cx + (x - 5) * u, hy - (h + 5) * u, u * 10, u * 6);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) disc(b, cx + (x - 4 + i * 1.6) * u, hy - (h + 3.9 - r * 1.8) * u, u * 0.56, c3('#fff6da', '#eef6f6'));
    if (snow) glow(b, cx + x * u, hy - (h + 2) * u, u * 22, '#fff2cf', 0.55);
  }
  const tier = (c: Ctx, y: number, h: number, sag: number, wall: string, crowd: string[], n: number) => {
    const top: Ground = (x) => hy - (y + h) * u + ((x - cx) / (u * 50)) ** 2 * sag * u, low: Ground = (x) => top(x) + h * u;
    c.fillStyle = wall;
    c.beginPath();
    trace(c, top, s.x0, s.x1, 8);
    for (let x = s.x1; x > s.x0; x -= 8) c.lineTo(x, low(x));
    c.closePath();
    c.fill();
    for (let i = 0; i < n; i++) { const x = between(s, s.x0, s.x1), t = between(s, 0.1, 0.86); disc(c, x, top(x) + t * h * u, u * between(s, 0.3, 0.46), pickOf(s, crowd)); }
    c.strokeStyle = c3('#e8ecf2', '#f3f0e4');
    c.lineWidth = u * 0.7;
    c.beginPath();
    trace(c, low, s.x0, s.x1, 8);
    c.stroke();
  };
  const fans = snow ? ['#d9dde6', '#8f98b0', '#3f4a66', '#7d5a78', '#c8a45a'] : ['#f2ead6', '#c95f46', '#e7b84e', '#6b4c8f', '#37506e', '#ffffff', '#8a6f5c'];
  land(s, b, (x) => hy - 36 * u - ((x - cx) / (u * 50)) ** 2 * 5 * u, c3('#3f4861', '#8fa9ad'), c3('#39425a', '#7c969b'), u * 40);
  tier(b, 24, 13, -5, c3('#58627a', '#6f8087'), fans, 900);
  tier(b, 9, 12, -4, c3('#4f5971', '#647681'), fans, 900);
  tier(m, -3, 9, -3, c3('#465069', '#57697a'), fans, 760);
  for (let x = -60; x < 62; x += 15) box(b, c3('#3c465d', '#4e606c'), cx + x * u, hy - u * 24, u * 0.8, u * 24);
  // The field, in perspective.
  const y0 = hy + u * 3.6;
  land(s, m, ground(y0), c3('#cdd6df', '#5f9a45'), c3('#8d9db4', '#1f4a25'), u * 40);
  const at0 = (x: number, z: number) => [cx + x * u * (0.36 + z * 1.5), y0 + u * (0.6 + z ** 1.35 * 40)] as const;
  for (let i = -5; i <= 5; i++) {
    const [xa, ya] = at0(i * 12, 0), [xb, yb] = at0(i * 12, 1.1);
    if (!snow && i % 2) poly(m, see('#77b054', 0.4), xa, ya, at0((i + 1) * 12, 0)[0], ya, at0((i + 1) * 12, 1.1)[0], yb, xb, yb);
    m.strokeStyle = see('#ffffff', snow ? 0.35 : 0.8);
    m.lineWidth = u * 0.3;
    m.beginPath();
    m.moveTo(xa, ya);
    m.lineTo(xb, yb);
    m.stroke();
  }
  // Two lines of men, about to meet.
  const player = (x: number, y: number, k: number, shirt: string, hat: string, flip: boolean) => at(m, x, y, k, () => {
    fill(m, '#efe5cd', 'M-6 -30 L-22 -14 L-20 0 L-13 0 L-12 -12 L0 -22 L4 -10 L1 0 L8 0 L12 -14 L6 -32Z');
    fill(m, shirt, 'M-8 -30 L14 -52 C20 -56 26 -50 23 -43 L8 -28Z', 'M15 -46 L20 -20 L24 -20 L24 -46Z');
    fill(m, '#c99370', 'M19.6 -21 L20.4 -2 L24 -2 L24 -21Z');
    fill(m, see('#000000', 0.16), 'M-8 -30 L8 -28 L23 -43 L20 -36 L9 -24Z');
    disc(m, 26, -54, 7.6, hat);
    stroke(m, '#e6e6e6', 1.6, 'M31 -54 L35.6 -50 L31 -47');
  }, flip);
  if (!snow) for (let i = 0; i < 4; i++) {
    const y = y0 + u * (3.6 + i * 3.1), k = u * (0.1 + i * 0.022), gap = u * (5.4 + i * 1.5);
    player(cx - gap - i * u * 1.4, y, k, '#5b3a86', '#4a2c72', false);
    player(cx + gap + i * u * 1.4, y, k, '#f3ecdc', '#c8452f', true);
  }
  if (snow) {
    at(m, cx, y0 + u * 9, u * 0.5, () => { stroke(m, '#e9c765', 1.1, 'M0 0 V-14', 'M-12 -14 H12', 'M-12 -14 V-44', 'M12 -14 V-44'); });
    s.moving.push({ kind: 'snow', n: 190, wind: 0.5 });
  }
  const near = s.fy + u * 2, dark = f.createLinearGradient(0, near, 0, near + u * 22);
  dark.addColorStop(0, see(c3('#0c1120', '#081409'), 0));
  dark.addColorStop(1, c3('#0c1120', '#081409'));
  f.fillStyle = dark;
  f.fillRect(s.x0, near, s.x1 - s.x0, s.y1 - near);
}

/** A field from above, for showing how a play went. */
function field(s: Stage): void {
  const { back: b, mid: m, front: f, w, h } = s, tall = s.layout === 'tall', card = s.layout === 'card';
  wash(s, b, s.y0, s.y1, '#1d4f2c', '#256a38', '#174024');
  // 120 yards long with the end zones, and 53 wide.
  const long = tall ? Math.min(w * 0.94, h * 0.62) : w * (card ? 0.9 : 0.56), k = long / 120, wide = 53.3 * k, x = tall || card ? (w - long) / 2 : w * 0.4, y = tall ? s.hy * 0.64 - wide / 2 : h * (card ? 0.5 : 0.44) - wide / 2;
  const X = (yd: number) => x + (yd + 10) * k, Y = (v: number) => y + v * k;
  glow(b, x + long / 2, y + wide / 2, long * 0.9, '#9bd07c', 0.28);
  for (let i = 0; i < 10; i++) box(m, i % 2 ? '#3f8a48' : '#398143', X(i * 10), y, 10 * k, wide);
  box(m, '#8c2f2a', X(-10), y, 10 * k, wide);
  box(m, '#5b3a86', X(100), y, 10 * k, wide);
  const white = see('#ffffff', 0.85);
  for (let i = 0; i <= 20; i++) box(m, see('#ffffff', i % 2 ? 0.4 : 0.85), X(i * 5) - k * 0.12, y, k * 0.3, wide);
  for (let yd = 1; yd < 100; yd++) for (const v of [0.6, 23, 30, 52]) box(m, see('#ffffff', 0.45), X(yd), Y(v), Math.max(0.5, k * 0.14), k * 0.8);
  m.fillStyle = white;
  m.textAlign = 'center';
  m.textBaseline = 'middle';
  m.font = `700 ${Math.max(8, k * 4.4)}px "Instrument Sans Variable", sans-serif`;
  for (let i = 1; i < 10; i++) {
    const n = String(10 * Math.min(i, 10 - i));
    m.fillText(n, X(i * 10), Y(44.6));
    m.save();
    m.translate(X(i * 10), Y(8.8));
    m.rotate(Math.PI);
    m.fillText(n, 0, 0);
    m.restore();
  }
  m.strokeStyle = '#ffffff';
  m.lineWidth = Math.max(1.5, k * 0.5);
  m.strokeRect(X(-10), y, 120 * k, wide);
  // From one 34-yard line to the far end zone: 66 yards, all of them the wrong way.
  s.points.run = [[X(34), Y(25)], [X(38), Y(19)], [X(48), Y(13)], [X(62), Y(11)], [X(78), Y(14)], [X(92), Y(20)], [X(104), Y(24)]];
  s.points.size = [[k, k]];
  const g = f.createLinearGradient(0, y + wide, 0, s.y1);
  g.addColorStop(0, see('#0b1f12', 0));
  g.addColorStop(0.4, see('#0b1f12', 0.75));
  g.addColorStop(1, '#07120b');
  f.fillStyle = g;
  if (!card) f.fillRect(s.x0, y + wide, s.x1 - s.x0, s.y1 - y - wide);
}

function october(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, hy + 2, '#3f88b6', '#86b8cb', '#dfe0c6', '#fadca6');
  cloud(s, b, cx - u * 30, hy - u * 56, u * 46, '#d3dfde', '#ffffff');
  cloud(s, b, cx + u * 36, hy - u * 42, u * 34, '#d9e0d8', '#fffdf4');
  const reds = ['#c5502c', '#dd7d32', '#e9ad42', '#a83e2e', '#cf6531', '#8f9a48'];
  const far = rolling(s, hy - u * 3, u * 1.6, s.w * 0.8);
  land(s, b, far, '#a3a487', '#b9a87c');
  for (let x = s.x0; x < s.x1; x += u * 1.4) disc(b, x, far(x) + u * between(s, -1, 1.4), u * between(s, 1.1, 2.1), mix(pickOf(s, reds), '#c9c2a4', 0.45));
  water(s, b, hy, '#a9c9cc', '#4f8299', '#fff3d6', 0.6, hy + u * 9);
  for (let i = 0; i < 60; i++) { b.fillStyle = see(pickOf(s, reds), 0.3); b.beginPath(); b.ellipse(between(s, s.x0, s.x1), hy + u * between(s, 0.4, 4), u * between(s, 1, 3), u * 0.3, 0, 0, TAU); b.fill(); }
  const bank = rolling(s, hy + u * 8, u * 0.9, s.w * 0.8);
  land(s, m, bank, '#a9a04c', '#4d4f27', u * 30);
  // A lane between the maples.
  poly(m, '#dcc291', cx - u * 1.4, hy + u * 7.6, cx + u * 1.4, hy + u * 7.6, cx + u * 26, hy + u * 44, cx - u * 30, hy + u * 44);
  const big = (c: Ctx, x: number, y: number, h: number, a: string, z: string) => leafy(s, c, cx + x * u, hy + y * u, h * u, a, z, '#54402f');
  big(m, -14, 10, 24, '#c8642e', '#f0a548');
  big(m, 13, 9.6, 21, '#d98c35', '#f6c763');
  big(m, 25, 12, 30, '#a83e2e', '#dd6f3b');
  big(m, -28, 13, 34, '#c5502c', '#ee8d42');
  big(m, 42, 16, 40, '#cf7a30', '#f2b552');
  big(f, -48, 20, 52, '#9a382a', '#d0622f');
  for (let i = 0; i < 130; i++) { const y = between(s, 11, 30); m.fillStyle = pickOf(s, reds); m.beginPath(); m.ellipse(cx + between(s, -52, 52) * u, hy + y * u, u * 0.3 * (0.6 + y / 22), u * 0.17 * (0.6 + y / 22), between(s, 0, 3), 0, TAU); m.fill(); }
  // Geese going south.
  b.strokeStyle = '#40525c';
  b.lineWidth = u * 0.3;
  for (let i = -5; i <= 5; i++) { const x = cx + u * (4 + Math.abs(i) * 2.7), y = hy - u * (34 - i * 1.25 - Math.abs(i) * 0.5); b.beginPath(); b.moveTo(x - u * 1, y - u * 0.5); b.quadraticCurveTo(x - u * 0.3, y - u * 0.3, x, y); b.quadraticCurveTo(x + u * 0.3, y - u * 0.3, x + u * 1, y - u * 0.5); b.stroke(); }
  const near = rolling(s, s.fy + u * 8, u * 1.4, s.w * 0.9);
  land(s, f, near, '#4a4622', '#100f0a', u * 28);
  grass(s, f, near, u * 5, u * 0.5, '#6f6a33');
  s.moving.push({ kind: 'leaves', n: 26, colors: reds });
}

/** Only the dark shore, for laying over a map at night. */
function shore(s: Stage): void {
  const { front: f, u, cx, hy } = s;
  const line = rolling(s, hy + u * 3, u * 1.3, s.w * 0.6), near: Ground = (x) => line(x) - Math.min(1, Math.abs(x - cx) / (s.w * 0.55)) ** 1.6 * u * 6;
  land(s, f, near, '#0a1a22', '#060c12', u * 30);
  pines(s, f, near, s.x0, s.x1, u * 7, u * 1.9, '#0a1a22');
  pines(s, f, near, s.x0, cx - s.w * 0.27, u * 20, u * 4.4, '#07131a');
  pines(s, f, near, cx + s.w * 0.3, s.x1, u * 23, u * 4.8, '#07131a');
}

/** A desk by lamplight, for a page to lie on. */
function page(s: Stage): void {
  const { back: b, mid: m, front: f, u, cx, hy } = s;
  wash(s, b, s.y0, s.y1, '#3b2a20', '#2c1f18', '#120d0b');
  for (let y = s.y0; y < s.y1; y += u * 17) {
    box(b, see('#150e0b', 0.7), s.x0, y, s.x1 - s.x0, u * 0.4);
    for (let i = 0; i < 20; i++) { b.fillStyle = see(pickOf(s, ['#5a4030', '#20160f']), 0.3); b.beginPath(); b.ellipse(between(s, s.x0, s.x1), y + u * between(s, 2, 15), u * between(s, 12, 46), u * between(s, 0.1, 0.35), 0, 0, TAU); b.fill(); }
  }
  glow(b, cx - u * 10, hy * 0.5, u * 90, '#ffcf8c', 0.42);
  void m;
  void f;
}

export const SCENES: Record<string, (s: Stage) => void> = {
  sky, harbor, sea, bluffs, prairie, farmhouse, mainstreet, church, village, depot, northfarm, snowroad, mine, lake, duluth, homestead, camp, prison, derricks, road, city, stadium, field, october, page, shore,
};
