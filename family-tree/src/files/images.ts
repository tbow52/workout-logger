import { giveBack } from '../ui/canvas';

/** Opening, shrinking and cutting up pictures, all inside the browser. */

export type Picture = ImageBitmap | HTMLImageElement | HTMLCanvasElement;
export const sizeOf = (p: Picture): { w: number; h: number } =>
  'naturalWidth' in p ? { w: p.naturalWidth, h: p.naturalHeight } : { w: p.width, h: p.height };

/** Opens anything this browser can show. Safari also opens HEIC photos from an iPhone. */
export async function openPicture(blob: Blob): Promise<Picture> {
  try {
    return await createImageBitmap(blob);
  } catch {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    try {
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}
export const closePicture = (p: Picture): void => {
  if ('close' in p) p.close();
  else if ('getContext' in p) giveBack(p);
};

interface Part {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Draws part of a picture at a size, on white, as a JPEG. */
export async function toJpeg(p: Picture, scale = 1, part?: Part, quality = 0.88): Promise<Blob> {
  const { w, h } = sizeOf(p);
  const from = part ?? { x: 0, y: 0, w, h };
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(from.w * scale));
  c.height = Math.max(1, Math.round(from.h * scale));
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(p, from.x, from.y, from.w, from.h, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', quality));
  giveBack(c);
  if (!blob) throw new Error('This browser ran out of memory for that picture.');
  return blob;
}

export const shrink = (p: Picture, longest: number, quality?: number): Promise<Blob> => {
  const { w, h } = sizeOf(p);
  return toJpeg(p, Math.min(1, longest / Math.max(w, h)), undefined, quality);
};

/**
 * How to cut a page so small writing stays legible. Each picture Claude sees is reduced to a fixed
 * number of pixels, so a large page is sent as a whole plus overlapping close-ups.
 */
export function cutPlan(w: number, h: number, pixels: number, most: number): { scale: number; parts: Part[] } {
  const whole = Math.min(1, Math.sqrt(pixels / (w * h)));
  // Beyond about 200 dots per inch of a letter page, more detail no longer helps.
  const enough = Math.min(1, 2400 / Math.min(w, h));
  if (whole >= enough * 0.85 || most < 3) return { scale: whole, parts: [] };
  const lap = 0.12;
  let best: { parts: Part[]; scale: number } | undefined;
  for (let rows = 1; rows <= 6; rows++) for (let cols = 1; cols <= 3; cols++) {
    if (rows * cols < 2 || rows * cols > most - 1) continue;
    const pw = cols === 1 ? w : (w / cols) * (1 + lap), ph = rows === 1 ? h : (h / rows) * (1 + lap);
    const scale = Math.min(enough, Math.sqrt(pixels / (pw * ph)));
    const wins = !best || scale > best.scale * 1.08 || (scale >= best.scale * 0.92 && rows * cols < best.parts.length);
    if (!wins) continue;
    const parts: Part[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      parts.push({ x: cols === 1 ? 0 : (c * (w - pw)) / (cols - 1), y: rows === 1 ? 0 : (r * (h - ph)) / (rows - 1), w: pw, h: ph });
    }
    best = { parts, scale };
  }
  return best ? { scale: whole, parts: best.scale > whole * 1.15 ? best.parts : [] } : { scale: whole, parts: [] };
}

/** The pictures to send for one page: the whole of it first, then close-ups where they help. */
export async function forReading(p: Picture, pixels: number, most: number): Promise<Blob[]> {
  const { w, h } = sizeOf(p);
  const { scale, parts } = cutPlan(w, h, pixels, most);
  const out = [await toJpeg(p, scale)];
  for (const part of parts) out.push(await toJpeg(p, Math.min(1, Math.sqrt(pixels / (part.w * part.h))), part));
  return out;
}
