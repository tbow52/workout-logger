import { box, disc, fill, mix, see, stroke, TAU, type Ctx } from './kit';

/** What stands in the pictures. Each is drawn in its own units, on the ground at 0, 0 (see `at`). */

export const poly = (c: Ctx, color: string, ...p: number[]): void => {
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.fill();
};
const line = (c: Ctx, color: string, w: number, ...p: number[]): void => {
  c.strokeStyle = color;
  c.lineWidth = w;
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.stroke();
};

export interface House {
  /** Front, depth, wall height and roof height. */
  w: number;
  d: number;
  h: number;
  r: number;
  front: string;
  side: string;
  roof: string;
  trim?: string;
  glass?: string;
  door?: string;
  /** Windows along the side and on the front. */
  panes?: number;
  face?: number;
  chimney?: string;
  /** A barn's roof, with two slopes. */
  barn?: boolean;
}
/** A building seen from its front left corner, with the light on its front. */
export function house(c: Ctx, o: House): void {
  const { w, d, h, r } = o, e = w * 0.06, rise = d * 0.05, drop = (e * r) / (w / 2);
  const trim = o.trim ?? mix(o.roof, '#000000', 0.25);
  poly(c, o.side, w, 0, w + d, -rise, w + d, -h - rise, w, -h);
  if (o.barn) poly(c, o.front, 0, 0, w, 0, w, -h, w * 0.84, -h - r * 0.62, w / 2, -h - r, w * 0.16, -h - r * 0.62, 0, -h);
  else poly(c, o.front, 0, 0, w, 0, w, -h, w / 2, -h - r, 0, -h);
  const glass = o.glass ?? '#2a3138';
  const n = o.panes ?? 2;
  for (let i = 0; i < n; i++) {
    const x = w + d * ((i + 0.5) / n) - d * 0.06, ww = Math.min(d * 0.12, h * 0.26), y = -h * 0.68 - rise * ((i + 0.5) / n);
    box(c, trim, x - 0.35, y - 0.35, ww + 0.7, h * 0.34 + 0.7);
    box(c, glass, x, y, ww, h * 0.34);
  }
  const f = o.face ?? 2;
  if (o.door) box(c, o.door, w * (f === 1 ? 0.56 : 0.43), -h * 0.62, w * 0.16, h * 0.62);
  for (let i = 0; i < f; i++) {
    const x = f === 1 ? w * 0.22 : w * (i ? 0.72 : 0.12), ww = w * 0.16;
    box(c, trim, x - 0.35, -h * 0.68 - 0.35, ww + 0.7, h * 0.34 + 0.7);
    box(c, glass, x, -h * 0.68, ww, h * 0.34);
  }
  if (!o.barn && r > h * 0.5) {
    box(c, trim, w * 0.43 - 0.35, -h - r * 0.42 - 0.35, w * 0.14 + 0.7, r * 0.3 + 0.7);
    box(c, glass, w * 0.43, -h - r * 0.42, w * 0.14, r * 0.3);
  }
  if (o.chimney) box(c, o.chimney, w / 2 + d * 0.62, -h - r - rise - r * 0.32, w * 0.12, r * 0.6);
  if (o.barn) {
    poly(c, o.roof, w / 2 - e * 0.5, -h - r, w / 2 + d, -h - r - rise, w * 0.84 + d, -h - r * 0.62 - rise, w * 0.84 - e * 0.5, -h - r * 0.62);
    poly(c, mix(o.roof, '#000000', 0.18), w * 0.84 - e * 0.5, -h - r * 0.62, w * 0.84 + d, -h - r * 0.62 - rise, w + d + e, -h - rise + drop, w + e * 0.5, -h + drop);
    line(c, trim, e * 0.5, -e, -h + drop, w * 0.16, -h - r * 0.62, w / 2, -h - r, w * 0.84, -h - r * 0.62, w + e * 0.5, -h + drop);
  } else {
    poly(c, o.roof, w / 2 - e * 0.5, -h - r - e * 0.2, w / 2 + d + e * 0.4, -h - r - rise - e * 0.2, w + d + e * 1.3, -h - rise + drop, w + e * 0.8, -h + drop);
    line(c, trim, e * 0.55, -e, -h + drop, w / 2, -h - r, w + e * 0.8, -h + drop);
  }
}

/** Someone standing, a hundred units tall. */
export function person(c: Ctx, color: string, kind: 'man' | 'woman' | 'child' = 'man', more: { hat?: boolean; pack?: string; skin?: string; walk?: boolean } = {}): void {
  const k = kind === 'child' ? 0.62 : 1, skin = more.skin ?? mix(color, '#d8a888', 0.55);
  c.save();
  c.scale(k, k);
  disc(c, 0, -91, kind === 'child' ? 9 : 7.5, skin);
  if (kind === 'woman') fill(c, color, 'M-10 -96 C-8 -104 8 -104 10 -96 L11 -82 L8 -84 L7 -95 L-7 -95 L-8 -84 L-11 -82Z', 'M-10 -83 Q0 -88 10 -83 L13 -56 L9 -55 L22 0 L-20 0 L-9 -55 L-13 -56Z');
  else {
    fill(c, color, 'M-13 -81 Q0 -88 13 -81 L16 -42 L12 -40 L11 -62 L11 -40 L-11 -40 L-11 -62 L-12 -40 L-16 -42Z',
      more.walk ? 'M-10 -42 L-17 0 L-9 0 L0 -32 L9 0 L17 0 L10 -42Z' : 'M-11 -42 L-10 0 L-2 0 L0 -36 L2 0 L10 0 L11 -42Z');
    if (more.hat !== false) fill(c, color, 'M-12 -94 L12 -94 L12 -96 L7 -97 L6 -103 L-6 -103 L-7 -97 L-12 -96Z');
  }
  if (more.pack) fill(c, more.pack, kind === 'woman' ? 'M12 -58 h17 v18 h-17Z' : 'M-30 -42 h16 v26 h-16Z');
  c.restore();
}

/** A square-rigged ship, a hundred units along the water. */
export function ship(c: Ctx, hull: string, sail: string, shade: string, wood: string, under: boolean): void {
  const masts: [number, number][] = [[-27, 74], [1, 90], [27, 82]];
  stroke(c, see(wood, 0.55), 0.3, 'M49 -13 L27 -80', 'M62 -18 L27 -60', 'M68 -20 L27 -82', 'M1 -88 L27 -56', 'M-27 -72 L1 -52', 'M-48 -9 L-27 -70', 'M-27 -72 L1 -30');
  fill(c, wood, 'M47 -13 L70 -21 L70 -20 L47 -10Z');
  for (const [x, top] of masts) {
    fill(c, wood, `M${x - 0.8} -7 L${x - 0.4} ${-top} L${x + 0.4} ${-top} L${x + 0.8} -7Z`);
    const mizzen = x < -20, rows = mizzen ? [0.5, 0.68, 0.84] : [0.24, 0.45, 0.64, 0.81];
    rows.forEach((t, i) => {
      const y = -top * (t + (mizzen ? 0.1 : 0.14)), half = (mizzen ? 10.5 : 15) * (1 - i * 0.17);
      if (under) {
        const next = rows[i - 1] === undefined ? (mizzen ? -top * 0.42 : -top * 0.16) : -top * (rows[i - 1] + (mizzen ? 0.1 : 0.14)) - 1, tall = next - y, low = half * 1.16;
        const body = `M${x - half} ${y} L${x + half} ${y} C${x + half + 4} ${y + tall * 0.35} ${x + low + 4} ${y + tall * 0.75} ${x + low} ${y + tall} Q${x + 3} ${y + tall - 3.5} ${x - low} ${y + tall} C${x - low + 3.5} ${y + tall * 0.7} ${x - half + 3.5} ${y + tall * 0.3} ${x - half} ${y}Z`;
        fill(c, sail, body);
        fill(c, shade, `M${x + half * 0.3} ${y} L${x + half} ${y} C${x + half + 4} ${y + tall * 0.35} ${x + low + 4} ${y + tall * 0.75} ${x + low} ${y + tall} Q${x + low * 0.7} ${y + tall - 2.4} ${x + low * 0.35} ${y + tall - 2.8} C${x + half * 0.72} ${y + tall * 0.6} ${x + half * 0.6} ${y + tall * 0.3} ${x + half * 0.3} ${y}Z`);
      } else fill(c, sail, `M${x - half * 0.94} ${y} L${x + half * 0.94} ${y} Q${x + half * 0.5} ${y + 2.6} ${x + 1} ${y + 2.1} Q${x - half * 0.5} ${y + 2.7} ${x - half * 0.94} ${y}Z`);
      box(c, wood, x - half - 1, y - 0.5, half * 2 + 2, 0.9);
    });
    stroke(c, see(wood, 0.45), 0.25, `M${x - 6} -8 L${x} ${-top * 0.6} L${x + 6} -8`, `M${x - 4} -8 L${x} ${-top * 0.6} L${x + 4} -8`);
  }
  if (under) {
    fill(c, sail, 'M30 -74 C38 -52 50 -32 64 -20 C50 -22 38 -24 30 -26Z', 'M31 -46 C36 -34 44 -24 52 -17 C43 -18 36 -18 31 -18Z', 'M-28 -40 L-46 -44 C-50 -30 -50 -20 -48 -13 L-28 -13Z');
    fill(c, shade, 'M44 -45 C49 -35 56 -26 64 -20 C57 -21 50 -22 46 -23 C48 -30 47 -38 44 -45Z');
  }
  fill(c, hull, 'M-50 -12 C-40 -8 -20 -6.5 0 -6.5 C22 -6.5 38 -8.5 50 -14 C50 -7 46 -1 39 4 L-38 4 C-45 2 -49 -4 -50 -12Z');
  fill(c, mix(hull, '#ffffff', 0.5), 'M-48.6 -7.6 C-36 -4.4 -18 -3.4 0 -3.4 C20 -3.4 36 -5 48.6 -9.4 L48.2 -8.2 C36 -3.9 20 -2.3 0 -2.3 C-18 -2.3 -36 -3.3 -48.2 -6.4Z');
}

/** A passenger steamer, 130 units long. */
export function steamer(c: Ctx, o: { hull: string; low: string; house: string; shade: string; funnel: string; band: string; mast: string; glass: string }): void {
  stroke(c, see(o.mast, 0.6), 0.3, 'M62 -18 L38 -62 L8 -46', 'M-34 -60 L-62 -16', 'M-34 -60 L-6 -44');
  for (const x of [38, -34]) fill(c, o.mast, `M${x - 0.8} -14 L${x - 0.4} -63 L${x + 0.4} -63 L${x + 0.8} -14Z`);
  fill(c, o.house, 'M-30 -14 L30 -14 L30 -23 L-30 -23Z', 'M-20 -23 L22 -23 L22 -30 L-20 -30Z', 'M10 -30 L21 -30 L21 -36 L10 -36Z');
  fill(c, o.shade, 'M-30 -14 L30 -14 L30 -16 L-30 -16Z', 'M-20 -23 L22 -23 L22 -24.4 L-20 -24.4Z');
  for (let x = -27; x < 29; x += 4) box(c, o.glass, x, -20.6, 1.9, 2.4);
  for (let x = -17; x < 20; x += 4.4) box(c, o.glass, x, -28.2, 2.2, 2.2);
  box(c, o.glass, 11.5, -34.4, 8, 2);
  fill(c, o.funnel, 'M-6 -30 L-4.6 -54 L4.4 -54 L4 -30Z');
  fill(c, see('#ffffff', 0.13), 'M-6 -30 L-4.6 -54 L-2.4 -54 L-3.2 -30Z');
  fill(c, o.band, 'M-5.1 -46 L4.25 -46 L4.2 -43.4 L-5.3 -43.4Z', 'M-5.4 -41 L4.16 -41 L4.1 -38.6 L-5.5 -38.6Z');
  for (const x of [-24, -13, 24]) fill(c, o.house, `M${x - 3.6} -32 Q${x} -28.6 ${x + 3.6} -32 L${x + 3} -33 L${x - 3} -33Z`);
  fill(c, o.hull, 'M-64 -18 C-40 -13 -16 -12.5 4 -12.5 C28 -12.5 48 -14 66 -20 L61 4 L-57 4 C-62 -2 -65 -10 -64 -18Z');
  fill(c, o.low, 'M-59.4 0 L62 0 L61 4 L-57 4Z');
  for (let x = -50; x < 54; x += 6) disc(c, x, -7.4, 0.85, o.glass);
}

/** A wood-burning engine and its tender, 110 units long, facing left. */
export function engine(c: Ctx, body: string, lit: string, trim: string, fire: string, tender = true): void {
  box(c, body, -38, -9, 66, 3);
  fill(c, body, 'M-46 0 L-38 -9 L-34 -9 L-34 -2Z');
  fill(c, body, 'M-34 -25 H10 V-10 H-34Z');
  fill(c, lit, 'M-34 -25 H10 V-22.4 H-34Z');
  fill(c, trim, 'M-35.5 -26 h3 v17 h-3Z', 'M-22 -25.4 h1.3 v15.8 h-1.3Z', 'M-8 -25.4 h1.3 v15.8 h-1.3Z');
  // The funnel of a wood burner widens to catch its sparks.
  fill(c, body, 'M-30.6 -25 L-30 -33 L-35 -40 L-32.6 -45 L-22.4 -45 L-20 -40 L-25 -33 L-24.4 -25Z');
  fill(c, lit, 'M-35 -40 L-32.6 -45 L-29.8 -45 L-31.4 -40Z');
  fill(c, body, 'M-16 -25 Q-16 -32 -12.5 -32 Q-9 -32 -9 -25Z', 'M-4 -25 v-6 h4 v6Z');
  box(c, trim, -38.4, -31, 4.6, 5);
  fill(c, body, 'M8 -8 V-35 H28 V-8Z', 'M5 -35 Q17 -40 31 -35 V-33.4 H5Z');
  fill(c, fire, 'M11 -31 h6 v8 h-6Z', 'M19.5 -31 h6 v8 h-6Z');
  const wheel = (x: number, r: number) => {
    disc(c, x, -r, r, body);
    c.strokeStyle = trim;
    c.lineWidth = 1;
    c.beginPath();
    c.arc(x, -r, r - 1, 0, TAU);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.3;
      c.moveTo(x - Math.cos(a) * (r - 1), -r - Math.sin(a) * (r - 1));
      c.lineTo(x + Math.cos(a) * (r - 1), -r + Math.sin(a) * (r - 1));
    }
    c.stroke();
  };
  for (const x of [-31, -22]) wheel(x, 4);
  for (const x of [-7, 10]) wheel(x, 8);
  box(c, lit, -10, -9, 24, 1.6);
  if (!tender) return;
  fill(c, body, 'M32 -6 V-20 H60 V-6Z');
  fill(c, lit, 'M32 -20 h28 v-1.4 h-28Z');
  for (const x of [38, 46, 54]) wheel(x, 3.8);
  for (let i = 0; i < 7; i++) for (let j = 0; j < 2 - (i % 2); j++) disc(c, 35 + i * 3.7, -23 - j * 3.2, 1.9, i % 2 ? '#8a6244' : '#a3774f');
}

/** A steam shovel on rails, its bucket reaching left. About 90 units wide. */
export function shovel(c: Ctx, body: string, lit: string, steel: string, fire: string): void {
  // The boom, the stick and the bucket.
  c.lineJoin = 'round';
  line(c, steel, 2.6, 2, -12, -40, -52);
  line(c, steel, 2.6, 6, -14, -36, -54);
  line(c, steel, 1, 4, -40, -38, -53);
  line(c, steel, 1, 2, -13, 4, -41, 12, -14);
  line(c, steel, 2.2, -14, -33, -50, -16);
  line(c, steel, 0.8, -38, -53, -51, -21);
  fill(c, steel, 'M-45 -21 L-58 -25 L-62 -12 L-57 -7 L-47 -9Z');
  fill(c, mix(steel, '#000000', 0.35), 'M-62 -12 L-66 -10 L-62 -8 L-65 -5 L-60 -5 L-57 -7Z');
  fill(c, body, 'M0 -8 V-31 H52 V-8Z');
  fill(c, lit, 'M0 -31 H52 V-28 H0Z', 'M-1.6 -31 Q26 -37 53.6 -31Z');
  fill(c, mix(body, '#000000', 0.45), 'M5 -25 h9 v10 h-9Z', 'M19 -25 h9 v10 h-9Z');
  fill(c, fire, 'M33 -24 h8 v9 h-8Z');
  fill(c, steel, 'M38 -33 L38.6 -52 L44.4 -52 L45 -33Z', 'M37.4 -54 H45.6 V-51.6 H37.4Z');
  box(c, steel, -3, -8.6, 58, 3);
  for (const x of [4, 12, 40, 48]) disc(c, x, -3, 3.2, steel);
}

/** An oil derrick of timber, a hundred units tall. */
export function derrick(c: Ctx, wood: string, far: string, detail = true): void {
  const half = (y: number) => 12.5 - (12.5 - 2.6) * (-y / 92);
  const levels = [0, -18, -34, -48, -60, -71, -81, -92];
  c.lineCap = 'butt';
  for (const dir of [1, -1]) line(c, far, 1, dir * 8.4, 0, dir * 2, -92);
  if (detail) for (let i = 0; i < levels.length - 1; i++) {
    const [a, b] = [levels[i], levels[i + 1]];
    line(c, far, 0.55, -half(a), a, half(b), b);
    line(c, far, 0.55, half(a), a, -half(b), b);
  }
  for (const y of levels) line(c, wood, 0.95, -half(y), y, half(y), y);
  for (const dir of [1, -1]) line(c, wood, 1.7, dir * 12.5, 0, dir * 2.6, -92);
  box(c, wood, -4.6, -95, 9.2, 2.6);
  fill(c, wood, 'M-3 -95 L-1.4 -100 L1.4 -100 L3 -95Z');
  // The ladder, and the walking beam that works the drill.
  if (!detail) return;
  for (let y = -3; y > -92; y -= 3.2) line(c, wood, 0.4, half(y) - 1.6, y, half(y) + 1.4, y);
  line(c, wood, 2.2, -2, -14, 30, -18);
  fill(c, wood, 'M15 0 L17.4 -17 L19 -17 L21.4 0Z');
}

/** A settlers' covered wagon, drawn by oxen. About 90 units long, facing left. */
export function wagon(c: Ctx, cloth: string, shade: string, wood: string, ox: string): void {
  const wheel = (x: number, r: number) => {
    c.strokeStyle = wood;
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(x, -r, r - 0.7, 0, TAU);
    c.stroke();
    c.lineWidth = 0.7;
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      c.moveTo(x - Math.cos(a) * r, -r - Math.sin(a) * r);
      c.lineTo(x + Math.cos(a) * r, -r + Math.sin(a) * r);
    }
    c.stroke();
    disc(c, x, -r, 1.3, wood);
  };
  fill(c, cloth, 'M7 -17 C2 -34 5 -42 12 -43 L40 -43 C48 -42 51 -34 47 -17Z');
  fill(c, shade, 'M36 -43 L40 -43 C48 -42 51 -34 47 -17 L40 -17 C43 -30 42 -40 36 -43Z', 'M12 -43 C8 -36 8 -26 11 -17 L7 -17 C2 -34 5 -42 12 -43Z');
  stroke(c, see(shade, 0.9), 0.6, 'M20 -43 C17 -35 17 -26 19 -17', 'M29 -43 C27 -35 27 -26 28 -17');
  fill(c, wood, 'M6 -18 H49 L47 -11 H8Z');
  wheel(14, 7);
  wheel(41, 8.6);
  line(c, wood, 1, 8, -12, -14, -13);
  for (const dx of [0, -23]) {
    fill(c, ox, `M${-9 + dx} -20 C${-15 + dx} -22 ${-22 + dx} -21 ${-26 + dx} -20 L${-31 + dx} -21 L${-34 + dx} -15 L${-31 + dx} -13 L${-27 + dx} -14 L${-25 + dx} -9 L${-25 + dx} 0 L${-23 + dx} 0 L${-22 + dx} -9 L${-13 + dx} -9 L${-12 + dx} 0 L${-10 + dx} 0 L${-9 + dx} -9Z`);
    line(c, ox, 0.8, -30 + dx, -21, -32 + dx, -25);
  }
}

/** A horse and sleigh with someone in it. About 70 units long, facing right. */
export function sleigh(c: Ctx, dark: string, rug: string, horse: string): void {
  stroke(c, dark, 1.1, 'M-32 -1 H-4 C0 -1 2 -4 1 -7', 'M-26 -1 L-24 -7', 'M-10 -1 L-10 -7');
  fill(c, rug, 'M-31 -17 C-31 -10 -28 -6 -24 -6 H-8 C-4 -6 -1 -9 0 -13 C-4 -11 -8 -11 -10 -11 L-20 -11 C-25 -11 -27 -14 -27 -19Z');
  fill(c, dark, 'M-21 -11 C-22 -19 -20 -22 -16.6 -22 C-13 -22 -11 -18 -10.6 -11Z');
  disc(c, -16.4, -24.6, 2.5, mix(dark, '#d8a888', 0.5));
  fill(c, dark, 'M-19.6 -25.6 Q-16.4 -30 -13.2 -25.6Z');
  line(c, dark, 0.5, -11, -15, 24, -19);
  line(c, dark, 0.8, -1, -8, 17, -10);
  fill(c, horse, 'M11 -19 C16 -21 22 -20 26 -20 C29 -23 31 -27 34 -28 L36 -29 L41 -23 L39.6 -21.6 L35 -23 C34 -18 32 -14 29.6 -12 L31 -6 L34 -1 L31.6 0 L28 -6 L26 -11 L17 -11 L15 -6 L17 0 L14.6 0 L12 -6 L12 -11 C10 -13 10 -16 11 -19Z', 'M11 -18 C7 -17 7 -12 8 -9 L10 -11Z');
}

/** A car of the years after the war, 60 units long, seen from the side and facing left. */
export function car(c: Ctx, body: string, lit: string, glass: string, dark: string): void {
  fill(c, body, 'M-30 -5 C-31 -10 -30 -13 -25 -14 L-14 -15 C-10 -21 -5 -23 3 -23 C11 -23 15 -20 19 -15 C26 -14 30 -13 30 -5Z');
  fill(c, lit, 'M-29.6 -11 C-28 -13.4 -26 -14 -14 -15 L19 -15 C26 -14.4 29 -13 29.8 -10Z');
  fill(c, glass, 'M-11.4 -15.4 C-8.4 -19.8 -4.6 -21.4 0 -21.4 L0 -15.4Z', 'M1.6 -21.4 C8.6 -21.6 12.4 -19.2 15.6 -15.4 L1.6 -15.4Z');
  for (const x of [-18, 18]) {
    disc(c, x, -4.6, 5, dark);
    disc(c, x, -4.6, 2.2, '#b9bdc2');
  }
}

/** Duluth's bridge that lifts its roadway, 100 units between the towers' outer feet. */
export function liftBridge(c: Ctx, steel: string, far: string, deckAt: number): void {
  const tower = (x: number, color: string) => {
    for (const d of [-5, 5]) line(c, color, 1.3, x + d * 1.15, 0, x + d * 0.8, -78);
    for (let y = 0; y > -78; y -= 9.75) {
      const a = 5.75 - ((-y / 78) * 1.75), b = 5.75 - (((9.75 - y) / 78) * 1.75);
      line(c, color, 0.5, x - a, y, x + b, y - 9.75);
      line(c, color, 0.5, x + a, y, x - b, y - 9.75);
      line(c, color, 0.7, x - a, y, x + a, y);
    }
  };
  const span = (y: number, h: number, color: string, w: number, arch = 0) => {
    const top = (x: number) => y - h - arch * (1 - (x / 44) ** 2);
    line(c, color, w, -44, y, 44, y);
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath();
    for (let x = -44; x <= 44; x += 4) c.lineTo(x, top(x));
    c.stroke();
    for (let x = -44; x < 44; x += 8) {
      line(c, color, w * 0.5, x, y, x + 4, top(x + 4), x + 8, y);
      line(c, color, w * 0.5, x + 4, top(x + 4), x + 4, y);
    }
  };
  tower(-44, far);
  tower(44, far);
  span(-78, 5, steel, 1, 7);
  tower(-44, steel);
  tower(44, steel);
  span(-deckAt, 5.5, steel, 1.1, 3);
  box(c, steel, -49, -deckAt, 98, 1.8);
  for (const x of [-44, 44]) box(c, steel, x - 5, -84, 10, 5);
}
/** A long ore boat, 150 units, with its pilot house to the left. */
export function oreBoat(c: Ctx, hull: string, lit: string, house: string, glass: string, stack: string): void {
  fill(c, hull, 'M-76 -11 L-70 -9 H64 C70 -9 73 -10 75 -12 L74 3 H-70 C-74 0 -76 -5 -76 -11Z');
  fill(c, lit, 'M-76 -11 L-70 -9 H64 C70 -9 73 -10 75 -12 L74.9 -10.4 C73 -8.4 70 -7.6 64 -7.6 H-70 L-75.8 -9.4Z');
  fill(c, house, 'M-70 -9 V-15 H-54 V-9Z', 'M-68 -15 V-20 H-57 V-15Z', 'M-67 -20 V-24 H-59 V-20Z', 'M50 -9 V-15 H70 V-9Z', 'M53 -15 V-18 H66 V-15Z');
  for (let x = -66.4; x < -59; x += 2) box(c, glass, x, -23, 1.3, 1.8);
  for (let x = 52; x < 68; x += 3) box(c, glass, x, -13, 1.5, 1.9);
  fill(c, stack, 'M57 -18 L57.6 -28 H62 L62.4 -18Z');
  for (let x = -49; x < 47; x += 7) box(c, lit, x, -10.2, 4.6, 1.4);
  line(c, hull, 0.6, -52, -9, -52, -27);
  line(c, hull, 0.6, 48, -9, 48, -26);
}

/** A canoe with its bow to the left, 50 units long. */
export const canoe = (c: Ctx, color: string, rim: string): void => {
  fill(c, color, 'M-25 -7 C-22 -3 -14 -2.4 0 -2.4 C14 -2.4 22 -3 25 -7 C24 0 16 2 0 2 C-16 2 -24 0 -25 -7Z');
  stroke(c, rim, 0.6, 'M-25 -7 C-22 -3 -14 -2.4 0 -2.4 C14 -2.4 22 -3 25 -7');
};

/** A wall tent, 30 units wide. */
export const tent = (c: Ctx, lit: string, shade: string, dark: string): void => {
  fill(c, shade, 'M11 -19 L29 -19.6 L36 -1 L20 0Z');
  fill(c, lit, 'M0 0 L11 -19 L20 0Z');
  fill(c, dark, 'M8 0 L11 -15 L13.4 0Z');
  stroke(c, see(dark, 0.6), 0.35, 'M11 -19 L-5 0', 'M29 -19.6 L41 -1');
};

/** A telephone pole, 60 units tall. */
export const pole = (c: Ctx, color: string): void => {
  box(c, color, -0.8, -60, 1.6, 60);
  box(c, color, -8, -56, 16, 1.5);
  box(c, color, -6.4, -50, 12.8, 1.4);
  for (const x of [-7, -3.4, 3.4, 7]) box(c, color, x - 0.5, -58, 1, 2.2);
};
