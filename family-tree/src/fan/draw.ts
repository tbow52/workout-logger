import { bornAs, birthLike, indexOf, lifespan, placeName, shortPlace, type Line } from '../model/kinship';
import { displayName, firstName } from '../model/names';
import type { ID, Person, Tree } from '../model/types';
import { INK, mix, NEUTRAL, TINTS } from '../theme';
import { anglesOf, pathDown, sidesOf, SPAN, type Again, type Fan, type Geometry, type Slot } from './layout';

export interface View {
  k: number;
  x: number;
  y: number;
}

export interface Scene {
  tree: Tree;
  fan: Fan;
  geo: Geometry;
  view: View;
  w: number;
  h: number;
  dpr: number;
  dark: boolean;
  /** What the strength of a colour shows. */
  shade: 'generation' | 'proof';
  canEdit: boolean;
  portrait: (id: ID) => CanvasImageSource | undefined;
  hover?: { g: number; i: number };
  focus?: { g: number; i: number };
  selected?: ID;
}

const FACE = '"Instrument Sans Variable", system-ui, sans-serif';
const TAU = Math.PI * 2;
const NAME_SIZE = [21, 19, 17, 15.5, 14.5, 13.5, 13, 12.5];
const SMALLEST = 7.5;

/** Widths per pixel of font size, by font and text. Cleared once the web font arrives. */
const widths = new Map<string, number[]>();
let ringWidths = new WeakMap<Fan, Map<string, number[]>>();
export const forgetWidths = (): void => {
  widths.clear();
  ringWidths = new WeakMap();
};

type Width = 'normal' | 'semi-condensed' | 'condensed';
const fontOf = (weight: number, width: Width, size: number) => `${weight} ${width === 'normal' ? '' : `${width} `}${size}px ${FACE}`;

/** Running width after each letter, at one pixel of font size. */
function advances(ctx: CanvasRenderingContext2D, text: string, weight: number, width: Width): number[] {
  const key = `${weight}${width}|${text}`;
  let out = widths.get(key);
  if (!out) {
    ctx.font = fontOf(weight, width, 100);
    out = [0];
    let sofar = '';
    for (const ch of text) out.push(ctx.measureText((sofar += ch)).width / 100);
    widths.set(key, out);
  }
  return out;
}
const lengthOf = (ctx: CanvasRenderingContext2D, text: string, weight: number, width: Width) => advances(ctx, text, weight, width).at(-1)!;
const longestOf = (ctx: CanvasRenderingContext2D, lines: string[], width: Width) => Math.max(...lines.map((l) => lengthOf(ctx, l, 600, width)));

interface Row {
  text: string;
  size: number;
  weight: number;
}

/** How much each wording from `nameOptions` is worth next to the full name, for the same size of type. */
const WORTH = [1, 1, 0.86, 0.86, 0.7];
const LEAD = 1.16, SMALL_LEAD = 1.25;

/** The wording and size that say the most in the room there is. */
function best(options: { lines: number; longest: number }[], tall: number, wide: number, max: number): { rank: number; size: number } | undefined {
  let out: { rank: number; size: number; score: number } | undefined;
  options.forEach(({ lines, longest }, rank) => {
    const size = Math.min(max, tall / (lines * LEAD), wide / longest);
    const score = size * WORTH[rank];
    if (size >= SMALLEST && score > (out?.score ?? 0) * 1.001) out = { rank, size, score };
  });
  return out;
}

/** Room left under a name goes to birth name, dates and birthplace. */
function withExtras(ctx: CanvasRenderingContext2D, lines: string[], size: number, extras: string[], tall: number, wide: number, width: Width): Row[] {
  const rows: Row[] = lines.map((text) => ({ text, size, weight: 600 }));
  let left = tall - lines.length * size * LEAD;
  const small = Math.max(SMALLEST + 0.5, size * 0.84);
  for (const text of extras) {
    if (left < small * SMALL_LEAD || lengthOf(ctx, text, 450, width) * small > wide) continue;
    rows.push({ text, size: small, weight: 450 });
    left -= small * SMALL_LEAD;
  }
  return rows;
}

/**
 * One wording and one size for a whole ring, so nobody looks more important for having a short
 * name. Goes by the length that three names in four stay under.
 */
function ringStyle(ctx: CanvasRenderingContext2D, tree: Tree, fan: Fan, g: number, room: Room, max: number) {
  const known = ringWidths.get(fan) ?? ringWidths.set(fan, new Map()).get(fan)!;
  const key = `${g}${room.width}`;
  let longest = known.get(key);
  if (!longest) {
    const all: number[][] = WORTH.map(() => []);
    for (const s of fan.rows[g].values()) {
      if (!s.id) continue;
      const names = nameOptions(tree.people[s.id]);
      if (names.length === WORTH.length) names.forEach((lines, n) => all[n].push(longestOf(ctx, lines, room.width)));
    }
    longest = all.map((list) => (list.length ? list.sort((a, b) => a - b)[Math.ceil((list.length - 1) * 0.75)] : 6));
    known.set(key, longest);
  }
  return best(longest.map((l, rank) => ({ lines: rank % 2 && rank < 4 ? 2 : 1, longest: l })), room.tall, room.wide, max);
}

const nameOptions = (p: Person): string[][] => {
  const n = p.names[0] ?? {};
  const given = (n.given ?? '').trim(), surname = [n.surname, n.suffix].filter(Boolean).join(' ').trim();
  const first = given.split(/\s+/)[0] || surname || '?';
  if (!given || !surname) return [[given || surname || 'Name not known']];
  return [[`${given} ${surname}`], [given, surname], [`${first} ${surname}`], [first, surname], [first]];
};

const extrasOf = (tree: Tree, p: Person): string[] => {
  const born = birthLike(p);
  const where = shortPlace(placeName(tree, born?.placeId));
  return [bornAs(p), lifespan(p), where && `from ${where}`].filter(Boolean);
};

export function drawFan(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { tree, fan, geo, view, w, h, dpr, dark } = scene;
  const mode = dark ? 'dark' : 'light';
  const ink = INK[mode];
  const { k } = view;
  const ox = view.x + geo.cx * k, oy = view.y + geo.cy * k;
  const reset = () => ctx.setTransform(dpr, 0, 0, dpr, dpr * ox, dpr * oy);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  reset();
  ctx.lineJoin = 'round';

  const gap = 2;
  const ringOf = (g: number): [number, number] => [g ? geo.r[g - 1] * k + gap / 2 : 0, geo.r[g] * k - gap / 2];
  const seen = (r0: number, r1: number, a0: number, a1: number) => {
    if (a1 - a0 > 0.9) return true;
    const rm = (r0 + r1) / 2, am = (a0 + a1) / 2;
    const reach = Math.hypot(r1 - r0, (a1 - a0) * r1) / 2 + 4;
    const x = ox + rm * Math.cos(am), y = oy + rm * Math.sin(am);
    return x > -reach && y > -reach && x < w + reach && y < h + reach;
  };
  /** A ring segment. Its sides stay parallel to the neighbours', so gaps are even all the way out. */
  const wedge = (path: Path2D | CanvasRenderingContext2D, r0: number, r1: number, a0: number, a1: number, inset = 0) => {
    const trim = Math.min(gap / 2, ((a1 - a0) * r1) / 8) + inset;
    const [p, q] = [r0 + inset, r1 - inset];
    const o = trim / q;
    if (r0 <= gap) {
      // Reaches the middle, so the two sides meet in a point instead of an inner arc.
      const tip = trim / Math.sin((a1 - a0) / 2), am = (a0 + a1) / 2;
      path.moveTo(tip * Math.cos(am), tip * Math.sin(am));
      path.arc(0, 0, q, a0 + o, a1 - o);
      path.closePath();
      return;
    }
    const i = Math.min(trim / p, (a1 - a0) * 0.45);
    path.moveTo(p * Math.cos(a0 + i), p * Math.sin(a0 + i));
    path.arc(0, 0, q, a0 + o, a1 - o);
    path.arc(0, 0, p, a1 - i, a0 + i, true);
    path.closePath();
  };

  const palette = (line: Line | undefined) => (typeof line === 'number' ? TINTS[mode][line] : NEUTRAL[mode]);
  const colourOf = (s: Slot): { fill: string; light: boolean } => {
    const tints = palette(s.line);
    let step = Math.min(tints.length - 1, Math.max(0, s.g - fan.firstTint));
    if (scene.shade === 'proof') step = hasDocument(tree, s.id) ? 0 : 3;
    // Everyone beyond a doubtful link is as doubtful as the link, unless colour is showing who has a document.
    const faded = scene.shade === 'proof' ? s.unsure : s.doubt;
    if (faded) return { fill: step ? mix(tints[step], ink.bg, 0.5) : tints[3], light: dark };
    return { fill: tints[step], light: dark || step === 0 };
  };

  // Fills, one path per colour: thousands of tiny segments cost little more than one.
  const fills = new Map<string, Path2D>();
  const into = (colour: string) => fills.get(colour) ?? fills.set(colour, new Path2D()).get(colour)!;
  const labels: { s: Slot; r0: number; r1: number; a0: number; a1: number; light: boolean }[] = [];
  const dashed: { s: Slot; r0: number; r1: number; a0: number; a1: number }[] = [];
  const empties: typeof dashed = [];
  const beyond = mix(ink.soft, ink.bg, 0.55);

  const repeats: typeof dashed = [];

  for (let g = 1; g <= fan.gens; g++) {
    const [r0, r1] = ringOf(g);
    const across = (SPAN / 2 ** g) * ((r0 + r1) / 2);
    for (const s of fan.rows[g].values()) {
      const [a0, a1] = sidesOf(s);
      if (s.again) {
        const end = ringOf(s.again.to)[1];
        for (let o = s.again.to + 1; o <= fan.gens; o++) {
          const [p, q] = ringOf(o);
          if (seen(p, q, a0, a1)) wedge(into(beyond), p, q, a0, a1);
        }
        if (!seen(r0, end, a0, a1)) continue;
        // Grey, as it belongs to no line of its own and a faded colour would mean doubt.
        wedge(into(ink.line), r0, end, a0, a1);
        repeats.push({ s, r0, r1: end, a0, a1 });
        if (s.unsure && (a1 - a0) * r0 > 18) dashed.push({ s, r0, r1: end, a0, a1 });
        continue;
      }
      if (!s.id) {
        // Nothing is known from here outward, so the rest of the slice stays pale.
        for (let o = g; o <= fan.gens; o++) {
          const [p, q] = ringOf(o);
          if (seen(p, q, a0, a1)) wedge(into(o === g ? ink.soft : beyond), p, q, a0, a1);
        }
        if (seen(r0, r1, a0, a1) && across > 12) empties.push({ s, r0, r1, a0, a1 });
        continue;
      }
      if (!seen(r0, r1, a0, a1)) continue;
      const twoLines = s.line === 'f' || s.line === 'm';
      const { fill, light } = colourOf(s);
      if (twoLines) blend(ctx, wedge, s, r0, r1, a0, a1, mode, scene.shade === 'proof' && !hasDocument(tree, s.id));
      else wedge(into(fill), r0, r1, a0, a1);
      if (s.unsure && across > 18 && r1 - r0 > 18) dashed.push({ s, r0, r1, a0, a1 });
      if (across > SMALLEST) {
        labels.push({ s, r0, r1, a0, a1, light: twoLines ? scene.shade !== 'proof' || dark || hasDocument(tree, s.id) : light });
      }
    }
  }
  for (const [colour, path] of fills) {
    ctx.fillStyle = colour;
    ctx.fill(path);
  }

  // Doubtful links have a dashed edge in their line's colour.
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.5;
  for (const { s, r0, r1, a0, a1 } of dashed) {
    ctx.strokeStyle = dark ? mix(palette(s.line)[0], '#ffffff', 0.35) : palette(s.line)[0];
    ctx.beginPath();
    wedge(ctx, r0, r1, a0, a1, 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const text = new TextPainter(ctx, dpr, ox, oy);
  for (const e of empties) emptyLabel(ctx, text, scene, e, ink.quiet);
  for (const b of repeats) repeatLabel(ctx, text, scene, b, ink.ink);

  // The person in the middle. A couple is drawn with the rings, as the innermost one.
  const middle = tree.people[fan.center];
  const r = geo.r[0] * k - gap / 2;
  if (!fan.pair && seen(0, r, 0, TAU)) {
    reset();
    ctx.fillStyle = ink.ink;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    centreLabel(ctx, text, scene, middle, r, ink.bg);
  }

  for (const l of labels) {
    const colour = l.light ? '#ffffff' : ink.ink;
    if (fan.pair && l.s.g === 1) halfLabel(ctx, text, scene, l, colour);
    else personLabel(ctx, text, scene, l, colour);
  }

  // Outlines last, so they sit on top of neighbours.
  reset();
  const outline = (at: { g: number; i: number }, width: number) => {
    const s = fan.rows[at.g].get(at.i);
    const r0 = ringOf(at.g)[0], r1 = ringOf(s?.again?.to ?? at.g)[1];
    ctx.beginPath();
    if (!at.g) ctx.arc(0, 0, r1 + 1, 0, TAU);
    else {
      const [a0, a1] = s ? sidesOf(s) : anglesOf(at.g, at.i);
      wedge(ctx, r0, r1, a0, a1, -1);
    }
    ctx.strokeStyle = ink.ink;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  if (scene.selected) {
    for (const row of fan.rows) for (const s of row.values()) if (s.id === scene.selected) outline(s, 3);
  }
  const at = scene.hover ?? scene.focus;
  if (at && fan.rows[at.g]?.has(at.i)) {
    const wide = fan.rows[at.g].get(at.i)!.again?.ids.length ?? 1;
    const below = new Map(Array.from({ length: wide }, (_, n) => pathDown(at.g, at.i + n).slice(1)).flat().map((p) => [`${p.g} ${p.i}`, p]));
    for (const p of below.values()) if (p.g > 0) outline(p, 1.25);
    outline(at, 2.5);
    if (scene.focus && !scene.hover) outline(scene.focus, 3.5);
  }
}

export const hasDocument = (tree: Tree, id: ID | undefined): boolean => !!id && indexOf(tree).docsOf.has(id);

/** Two lines meet in a parent, so the parent carries both colours, blending in the middle. */
function blend(
  ctx: CanvasRenderingContext2D, wedge: (c: CanvasRenderingContext2D, r0: number, r1: number, a0: number, a1: number) => void,
  s: Slot, r0: number, r1: number, a0: number, a1: number, mode: 'light' | 'dark', pale: boolean,
) {
  const step = pale ? 3 : 0;
  const [from, to] = s.line === 'f' ? [0, 1] : [2, 3];
  const [x, y] = [TINTS[mode][from][step], TINTS[mode][to][step]];
  const fade = s.unsure ? (c: string) => mix(c, INK[mode].bg, 0.5) : (c: string) => c;
  const turn = (a1 - a0) / TAU;
  const g = ctx.createConicGradient(a0, 0, 0);
  g.addColorStop(0, fade(x));
  for (let t = 0; t <= 6; t++) g.addColorStop(turn * (0.2 + 0.1 * t), fade(mix(x, y, t / 6)));
  g.addColorStop(turn, fade(y));
  ctx.fillStyle = g;
  ctx.beginPath();
  wedge(ctx, r0, r1, a0, a1);
  ctx.fill();
}

class TextPainter {
  constructor(private ctx: CanvasRenderingContext2D, private dpr: number, private ox: number, private oy: number) {}

  /** Puts the origin at a point relative to the middle, turned by an angle. */
  at(x: number, y: number, turn: number) {
    const [c, s] = [Math.cos(turn) * this.dpr, Math.sin(turn) * this.dpr];
    this.ctx.setTransform(c, s, -s, c, this.dpr * (this.ox + x), this.dpr * (this.oy + y));
  }

  /** Writes along a circle, letter by letter. */
  curved(row: Row, width: Width, radius: number, middle: number) {
    const { ctx } = this;
    const steps = advances(ctx, row.text, row.weight, width);
    const total = steps.at(-1)! * row.size;
    ctx.font = fontOf(row.weight, width, row.size);
    ctx.textAlign = 'center';
    let n = 0;
    for (const ch of row.text) {
      const mid = ((steps[n] + steps[n + 1]) / 2) * row.size - total / 2;
      n++;
      if (ch === ' ') continue;
      const a = middle + mid / radius;
      this.at(radius * Math.cos(a), radius * Math.sin(a), a + Math.PI / 2);
      ctx.fillText(ch, 0, row.size * 0.35);
    }
  }

  straight(row: Row, width: Width, x: number, y: number, turn: number, align: CanvasTextAlign, across = 0) {
    const { ctx } = this;
    ctx.font = fontOf(row.weight, width, row.size);
    ctx.textAlign = align;
    this.at(x, y, turn);
    ctx.fillText(row.text, 0, across + row.size * 0.35);
  }
}

type Box = { s: Slot; r0: number; r1: number; a0: number; a1: number };

/** The space for writing in a ring segment: along the ring where it's wide, outward where it's narrow. */
interface Room {
  along: boolean;
  tall: number;
  wide: number;
  pad: number;
  width: Width;
}

function roomIn({ s, r0, r1, a0, a1 }: Box): Room {
  const thick = r1 - r0, rm = (r0 + r1) / 2;
  if ((a1 - a0) * rm >= thick * 1.05 || s.g <= 2) {
    const pad = Math.min(8, thick * 0.12);
    // A very wide segment has a chord much shorter than its arc, so keep lines to a readable arc.
    const wide = Math.min((a1 - a0) * (r0 + thick * 0.25) - pad * 2, rm * 2.2);
    return { along: true, tall: thick - pad * 2, wide, pad, width: s.g <= 2 ? 'normal' : 'semi-condensed' };
  }
  const pad = Math.min(7, thick * 0.08);
  return { along: false, tall: (a1 - a0) * (r0 + pad) * 0.94, wide: thick - pad * 2, pad, width: 'condensed' };
}

/** Stacks rows across a ring segment. `taken` is the part of it a portrait fills. */
function writeRows(text: TextPainter, { r0, r1, a0, a1 }: Box, { along, pad, width }: Room, rows: Row[], taken = 0) {
  const mid = (a0 + a1) / 2;
  const lead = rows.map((row) => row.size * (row.weight > 500 ? LEAD : SMALL_LEAD));
  const total = lead.reduce((x, y) => x + y, 0);
  if (along) {
    let from = (r0 + r1) / 2 + total / 2 - taken / 2;
    rows.forEach((row, n) => {
      text.curved(row, width, from - lead[n] / 2, mid);
      from -= lead[n];
    });
    return;
  }
  // Names on the left read inward and names on the right outward. No line of descent crosses over.
  const flip = Math.cos(mid) < 0;
  const start = r0 + pad;
  let from = -total / 2;
  rows.forEach((row, n) => {
    text.straight(row, width, start * Math.cos(mid), start * Math.sin(mid), flip ? mid + Math.PI : mid, flip ? 'right' : 'left', from + lead[n] / 2);
    from += lead[n];
  });
}

function picture(ctx: CanvasRenderingContext2D, text: TextPainter, { image, size }: { image: CanvasImageSource; size: number }, x: number, y: number) {
  text.at(x, y, 0);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, size / 2, 0, TAU);
  ctx.clip();
  const [iw, ih] = [(image as HTMLImageElement).naturalWidth || size, (image as HTMLImageElement).naturalHeight || size];
  const side = Math.min(iw, ih);
  // Faces sit in the upper part of a portrait.
  ctx.drawImage(image, (iw - side) / 2, Math.max(0, (ih - side) * 0.25), side, side, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function personLabel(ctx: CanvasRenderingContext2D, text: TextPainter, scene: Scene, box: Box & { light: boolean }, colour: string) {
  const { tree, fan } = scene;
  const p = tree.people[box.s.id!];
  const room = roomIn(box);
  const grow = Math.min(1.45, Math.max(1, scene.view.k ** 0.25));
  const style = ringStyle(ctx, tree, fan, box.s.g, room, (NAME_SIZE[box.s.g] ?? 12) * grow);
  if (!style) return;

  const thick = box.r1 - box.r0, across = (box.a1 - box.a0) * ((box.r0 + box.r1) / 2);
  const image = room.along && thick > 92 && across > 80 ? scene.portrait(p.id) : undefined;
  const photo = image ? Math.min(thick * 0.42, across * 0.4, 84) : 0;
  const taken = photo ? photo + 5 : 0;
  if (image) {
    const mid = (box.a0 + box.a1) / 2;
    const r = box.r1 - room.pad - photo / 2;
    picture(ctx, text, { image, size: photo }, r * Math.cos(mid), r * Math.sin(mid));
  }

  // The ring's own wording, unless this name is too long for it and a shorter one keeps the size.
  const names = nameOptions(p);
  const options = names.slice(Math.min(style.rank, names.length - 1));
  // Double names such as François-Xavier can break at the hyphen.
  const double = /^(.+-)([^-]+)$/.exec(firstName(p));
  if (double) options.push([double[1], double[2]]);
  const tall = room.tall - taken;
  let pick: { lines: string[]; size: number } | undefined;
  for (const lines of options) {
    const size = Math.min(style.size, tall / (lines.length * LEAD), room.wide / longestOf(ctx, lines, room.width));
    if (size > (pick?.size ?? 0) * 1.1) pick = { lines, size };
    if (size >= style.size * 0.85) break;
  }
  if (!pick || pick.size < SMALLEST * 0.93) return;
  ctx.fillStyle = colour;
  const extras = pick.size > style.size * 0.95 ? extrasOf(tree, p) : [];
  writeRows(text, box, room, withExtras(ctx, pick.lines, pick.size, extras, tall, room.wide, room.width), taken);
}

function emptyLabel(ctx: CanvasRenderingContext2D, text: TextPainter, scene: Scene, box: Box, colour: string) {
  const thick = box.r1 - box.r0, along = (box.a1 - box.a0) * ((box.r0 + box.r1) / 2);
  const room = roomIn(box);
  ctx.fillStyle = colour;
  const words = scene.canEdit ? `Add ${box.s.as}` : 'Not known';
  // Measured with the longer word, so a couple's two places always look alike.
  const size = Math.min(14, room.tall / 1.2, room.wide / lengthOf(ctx, scene.canEdit ? 'Add mother' : words, 500, room.width));
  if (size >= 10) {
    writeRows(text, box, room, [{ text: words, size, weight: 500 }]);
    return;
  }
  if (!scene.canEdit) return;
  const s = Math.min(9, thick * 0.3, along * 0.3);
  if (s < 3) return;
  const rm = (box.r0 + box.r1) / 2, am = (box.a0 + box.a1) / 2;
  text.at(rm * Math.cos(am), rm * Math.sin(am), 0);
  ctx.fillRect(-s / 2, -0.75, s, 1.5);
  ctx.fillRect(-0.75, -s / 2, 1.5, s);
}

/** What the block for people who are drawn elsewhere says. */
export const repeatText = (tree: Tree, side: ID): string => `Same family as ${firstName(tree.people[side])}'s side`;

export const namesOf = (tree: Tree, { ids }: Again): string => new Intl.ListFormat('en-US').format(ids.map((id) => displayName(tree.people[id])));

function repeatLabel(ctx: CanvasRenderingContext2D, text: TextPainter, scene: Scene, box: Box, colour: string) {
  const room = roomIn(box);
  const whole = repeatText(scene.tree, box.s.again!.side);
  const cut = 'Same family as'.length;
  const options = [[whole], [whole.slice(0, cut), whole.slice(cut + 1)]];
  const pick = best(options.map((lines) => ({ lines: lines.length, longest: longestOf(ctx, lines, room.width) })), room.tall, room.wide, 15);
  if (!pick) return;
  ctx.fillStyle = colour;
  writeRows(text, box, room, options[pick.rank].map((row) => ({ text: row, size: pick.size, weight: 600 })));
}

function centreLabel(ctx: CanvasRenderingContext2D, text: TextPainter, scene: Scene, p: Person, r: number, colour: string) {
  if (r < 14) return;
  const image = r > 62 ? scene.portrait(p.id) : undefined;
  if (image) picture(ctx, text, { image, size: r * 0.72 }, 0, -r * 0.42);
  levelRows(ctx, text, scene, p, colour, { x: 0, y: image ? r * 0.42 : 0, tall: r * (image ? 0.86 : 1.3), wide: r * 1.62 }, r > 90 ? 1.1 : 1);
}

/** One of a couple in the middle: level type in the roomiest part of their share of the circle. */
function halfLabel(ctx: CanvasRenderingContext2D, text: TextPainter, scene: Scene, { s, r1: r }: Box, colour: string) {
  if (r < 28) return;
  const { tree, fan } = scene;
  const [y, tall, wide] = [-0.33, 0.52, 0.72];
  const x = (s.i ? 1 : -1) * r * (0.05 + wide / 2);
  const couple = [...fan.rows[1].values()].flatMap((o) => (o.id ? [tree.people[o.id]] : []));
  // Portraits only when both have one, so neither looks more important.
  const roomy = r * tall > 104 && couple.every((p) => scene.portrait(p.id));
  const size = roomy ? r * tall * 0.46 : 0;
  if (roomy) picture(ctx, text, { image: scene.portrait(s.id!)!, size }, x, r * (y - tall / 2) + size / 2);
  levelRows(ctx, text, scene, tree.people[s.id!], colour, { x, y: r * y + size / 2, tall: r * tall - size, wide: r * wide }, 1, couple, r < 70 ? 'condensed' : 'normal');
}

/** Level, centred rows for a name and its dates. Everyone in `alike` gets the same wording and size. */
function levelRows(
  ctx: CanvasRenderingContext2D, text: TextPainter, scene: Scene, p: Person, colour: string,
  at: { x: number; y: number; tall: number; wide: number }, boost: number, alike: Person[] = [p], width: Width = 'normal',
) {
  const grow = Math.min(1.45, Math.max(1, scene.view.k ** 0.25));
  const wordings = (who: Person) => {
    const n = who.names[0] ?? {};
    const given = (n.given ?? '').trim(), surname = (n.surname ?? '').trim();
    const options = [...nameOptions(who)];
    // Three short lines suit a circle better than one long one.
    if (given.includes(' ') && surname) options[0] = [...given.split(/\s+/), surname];
    return options;
  };
  const options = wordings(p);
  const all = alike.map(wordings);
  const shared = options.map((_, rank) => all.map((o) => o[Math.min(rank, o.length - 1)]));
  const pick = best(shared.map((names) => ({ lines: Math.max(...names.map((l) => l.length)), longest: Math.max(...names.map((l) => longestOf(ctx, l, width))) })), at.tall, at.wide, NAME_SIZE[0] * grow * boost);
  if (!pick) return;
  const rows = withExtras(ctx, options[pick.rank], pick.size, [lifespan(p)].filter(Boolean), at.tall, at.wide, width);
  ctx.fillStyle = colour;
  const lead = rows.map((row) => row.size * (row.weight > 500 ? LEAD : SMALL_LEAD));
  let y = at.y - lead.reduce((a, b) => a + b, 0) / 2;
  rows.forEach((row, i) => {
    text.straight(row, width, at.x, y + lead[i] / 2, 0, 'center');
    y += lead[i];
  });
}
