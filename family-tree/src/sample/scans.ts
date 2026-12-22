import '@fontsource/pinyon-script/400.css';
import { shrink } from '../files/images';
import { seeded } from './seeded';

/**
 * Draws the sample family's old records. No real document is used, and each page says at the
 * bottom that it's made up.
 */
export interface Page {
  w: number;
  h: number;
  look: 'register' | 'letter' | 'print';
  lines: string[];
  margin?: string[];
  heading?: string;
}

const HAND = '"Pinyon Script"';
const PRINT = '"Source Serif 4 Variable"';

export async function drawPage(page: Page, seed: number): Promise<{ scan: Blob; thumb: Blob }> {
  await Promise.all([document.fonts.load(`50px ${HAND}`, 'Aéøç'), document.fonts.load(`600 40px ${PRINT}`, 'Aé')]).catch(() => undefined);
  const { w, h } = page;
  const random = seeded(seed);
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const c = canvas.getContext('2d')!;
  paper(c, w, h, page.look, random);

  const ink = page.look === 'print' ? '#2a2723' : '#3b2a1c';
  if (page.look === 'print') {
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.font = `700 62px ${PRINT}`;
    c.fillText(page.heading ?? '', w / 2, 190);
    c.fillRect(w / 2 - 90, 226, 180, 3);
    c.textAlign = 'left';
    setColumn(c, page.lines, 110, 310, w - 220, 38, 56);
  } else {
    const left = page.margin ? 390 : 150;
    if (page.margin) {
      c.strokeStyle = 'rgb(120 80 50/.35)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(left - 45, 90);
      c.lineTo(left - 38, h - 140);
      c.stroke();
      page.margin.forEach((t, i) => write(c, t, 70, 250 + i * 66, 44, ink, random, left - 135));
    }
    const step = page.look === 'letter' ? 84 : 92;
    page.lines.forEach((t, i) => write(c, t, left, 200 + i * step, page.look === 'letter' ? 57 : 61, ink, random, w - left - 90));
  }
  c.globalAlpha = 1;
  c.fillStyle = 'rgb(60 45 30/.75)';
  c.textAlign = 'center';
  c.font = `500 26px ${PRINT}`;
  c.fillText('Sample page for a made-up family. Not a real record.', w / 2, h - 46);

  const scan = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/jpeg', 0.86));
  const thumb = await shrink(canvas, 480, 0.8);
  [canvas.width, canvas.height] = [0, 0];
  return { scan, thumb };
}

/** Pen strokes are never quite level or evenly dark. */
/** Writes one line by hand. A line too long for its room gets a little smaller, as it does on real pages. */
function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, ink: string, random: () => number, room: number) {
  c.fillStyle = ink;
  c.font = `${size}px ${HAND}`;
  c.font = `${size * Math.min(1, room / c.measureText(text).width)}px ${HAND}`;
  c.save();
  c.translate(x, y);
  c.rotate((random() - 0.5) * 0.008);
  let at = 0;
  for (const word of text.split(/(?<= )/)) {
    c.globalAlpha = 0.78 + random() * 0.2;
    c.fillText(word, at, (random() - 0.5) * 3);
    at += c.measureText(word).width;
  }
  c.restore();
}

function setColumn(c: CanvasRenderingContext2D, paragraphs: string[], x: number, y: number, width: number, size: number, step: number) {
  c.font = `500 ${size}px ${PRINT}`;
  for (const p of paragraphs) {
    const lines: string[][] = [[]];
    for (const word of p.split(' ')) {
      const line = lines[lines.length - 1];
      if (line.length && c.measureText([...line, word].join(' ')).width > width) lines.push([word]);
      else line.push(word);
    }
    lines.forEach((line, i) => {
      const last = i === lines.length - 1;
      const used = line.reduce((s, word) => s + c.measureText(word).width, 0);
      const gap = last || line.length < 2 ? c.measureText(' ').width : (width - used) / (line.length - 1);
      let at = x;
      for (const word of line) {
        c.fillText(word, at, y);
        at += c.measureText(word).width + gap;
      }
      y += step;
    });
    y += 18;
  }
}

function paper(c: CanvasRenderingContext2D, w: number, h: number, look: Page['look'], random: () => number) {
  c.fillStyle = look === 'print' ? '#dcd3bd' : look === 'letter' ? '#e6dcc4' : '#dccfae';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) {
    const [x, y, r] = [random() * w, random() * h, 120 + random() * 520];
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgb(150 110 60/${0.03 + random() * 0.07})`);
    g.addColorStop(1, 'rgb(150 110 60/0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  // Darker toward the edges, where fingers and air have been.
  for (const [x0, y0, x1, y1] of [[0, 0, 160, 0], [w, 0, w - 160, 0], [0, 0, 0, 160], [0, h, 0, h - 160]]) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgb(110 75 40/.3)');
    g.addColorStop(1, 'rgb(110 75 40/0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = `rgb(${random() < 0.5 ? '90 60 30' : '255 248 230'}/${random() * 0.12})`;
    c.fillRect(random() * w, random() * h, 1 + random() * 3, 1 + random() * 2);
  }
  if (look === 'letter') {
    // Folded in three for the envelope.
    for (const y of [h / 3, (2 * h) / 3]) {
      const g = c.createLinearGradient(0, y - 14, 0, y + 14);
      g.addColorStop(0, 'rgb(90 60 30/0)');
      g.addColorStop(0.5, 'rgb(90 60 30/.2)');
      g.addColorStop(1, 'rgb(90 60 30/0)');
      c.fillStyle = g;
      c.fillRect(0, y - 14, w, 28);
    }
  }
}
