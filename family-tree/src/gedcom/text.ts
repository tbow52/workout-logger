/**
 * Turns the bytes of a GEDCOM file into text.
 *
 * Older genealogy programs wrote ANSEL, a library encoding in which accents come before the letter
 * they belong to. Reading it as anything else garbles exactly the names that matter most.
 */

const ANSEL_CHARS: Record<number, string> = {
  0xa1: 'Ł', 0xa2: 'Ø', 0xa3: 'Đ', 0xa4: 'Þ', 0xa5: 'Æ', 0xa6: 'Œ', 0xa7: 'ʹ', 0xa8: '·', 0xa9: '♭', 0xaa: '®', 0xab: '±',
  0xac: 'Ơ', 0xad: 'Ư', 0xae: 'ʼ', 0xb0: 'ʻ', 0xb1: 'ł', 0xb2: 'ø', 0xb3: 'đ', 0xb4: 'þ', 0xb5: 'æ', 0xb6: 'œ', 0xb7: 'ʺ',
  0xb8: 'ı', 0xb9: '£', 0xba: 'ð', 0xbc: 'ơ', 0xbd: 'ư', 0xbe: '□', 0xbf: '■', 0xc0: '°', 0xc1: 'ℓ', 0xc2: '℗', 0xc3: '©',
  0xc4: '♯', 0xc5: '¿', 0xc6: '¡', 0xc7: 'ß', 0xc8: '€', 0xcf: 'ß',
};
const ANSEL_MARKS: Record<number, string> = {
  0xe0: '\u0309', 0xe1: '\u0300', 0xe2: '\u0301', 0xe3: '\u0302', 0xe4: '\u0303', 0xe5: '\u0304', 0xe6: '\u0306', 0xe7: '\u0307',
  0xe8: '\u0308', 0xe9: '\u030c', 0xea: '\u030a', 0xeb: '\u0361', 0xec: '', 0xed: '\u0315', 0xee: '\u030b', 0xef: '\u0310',
  0xf0: '\u0327', 0xf1: '\u0328', 0xf2: '\u0323', 0xf3: '\u0324', 0xf4: '\u0325', 0xf5: '\u0333', 0xf6: '\u0332', 0xf7: '\u0326',
  0xf8: '\u031c', 0xf9: '\u032e', 0xfa: '\u0360', 0xfb: '', 0xfc: '\u0338', 0xfe: '\u0313',
};

function decodeAnsel(bytes: Uint8Array): string {
  const out: string[] = [];
  let marks = '';
  for (const b of bytes) {
    if (b in ANSEL_MARKS) {
      marks += ANSEL_MARKS[b];
      continue;
    }
    const ch = b < 0x80 ? String.fromCharCode(b) : ANSEL_CHARS[b] ?? '\ufffd';
    if (marks) {
      // A mark before a line end was split from its letter. Keep it rather than attach it to the break.
      out.push(b < 0x20 ? marks + ch : ch + marks);
      marks = '';
    } else out.push(ch);
  }
  return (out.join('') + marks).normalize('NFC');
}

const CP437 =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';

const decodeWith = (label: string, bytes: Uint8Array): string => new TextDecoder(label).decode(bytes);

export function decodeGedcom(bytes: Uint8Array): { text: string; encoding: string } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: decodeWith('utf-16le', bytes), encoding: 'UTF-16' };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: decodeWith('utf-16be', bytes), encoding: 'UTF-16' };
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { text: decodeWith('utf-8', bytes), encoding: 'UTF-8' };
  // UTF-16 without a byte order mark: the file opens with the digit 0 next to an empty byte.
  if (bytes[0] === 0x30 && bytes[1] === 0) return { text: decodeWith('utf-16le', bytes), encoding: 'UTF-16' };
  if (bytes[0] === 0 && bytes[1] === 0x30) return { text: decodeWith('utf-16be', bytes), encoding: 'UTF-16' };

  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const declared = (head.match(/^\s*1\s+CHAR\s+(.+?)\s*$/m)?.[1] ?? '').toUpperCase();
  const isUtf8 = (): string | undefined => {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return undefined;
    }
  };
  if (/^ANSEL/.test(declared)) {
    // Some programs say ANSEL and write UTF-8. Bytes that form valid UTF-8 with accents settle it.
    const utf = bytes.some((b) => b > 0x7f) ? isUtf8() : undefined;
    return utf ? { text: utf, encoding: 'UTF-8' } : { text: decodeAnsel(bytes), encoding: 'ANSEL' };
  }
  if (/^(IBMPC|IBM|OEM|CP437|MSDOS)/.test(declared)) {
    return { text: Array.from(bytes, (b) => (b < 0x80 ? String.fromCharCode(b) : CP437[b - 0x80])).join(''), encoding: 'IBM PC' };
  }
  if (/^MAC/.test(declared)) return { text: decodeWith('macintosh', bytes), encoding: 'Macintosh' };
  const utf = isUtf8();
  if (utf !== undefined) return { text: utf, encoding: 'UTF-8' };
  const page = declared.match(/125([0-8])/)?.[1] ?? '2';
  return { text: decodeWith(`windows-125${page}`, bytes), encoding: `Windows-125${page}` };
}

export interface GedNode {
  level: number;
  tag: string;
  xref?: string;
  value: string;
  children: GedNode[];
}

const LINE = /^\s*(\d{1,2})\s+(?:@([^@\s][^@]*)@\s+)?([A-Za-z0-9_]+)(?: (.*))?$/;

/** Splits GEDCOM text into its tree of lines. Broken lines are joined to the line before them. */
export function parseLines(text: string): { roots: GedNode[]; broken: number } {
  const roots: GedNode[] = [];
  const stack: GedNode[] = [];
  let broken = 0;
  let last: GedNode | undefined;
  for (const raw of text.replace(/^\ufeff/, '').split(/\r\n|\n\r|\n|\r/)) {
    if (!raw.trim()) continue;
    const m = raw.match(LINE);
    const level = m ? +m[1] : -1;
    if (!m || level > stack.length) {
      broken++;
      if (last) last.value += `\n${raw.trim()}`;
      continue;
    }
    const tag = m[3].toUpperCase();
    const value = m[4] ?? '';
    if ((tag === 'CONC' || tag === 'CONT') && level > 0) {
      const parent = stack[level - 1];
      if (parent) {
        parent.value += (tag === 'CONT' ? '\n' : '') + value;
        last = parent;
        continue;
      }
    }
    const node: GedNode = { level, tag, value, children: [], ...(m[2] && { xref: m[2].trim() }) };
    if (level === 0) roots.push(node);
    else stack[level - 1].children.push(node);
    stack.length = level;
    stack.push(node);
    last = node;
  }
  return { roots, broken };
}

/** The xref a value points to, or undefined when it's plain text. */
export const pointer = (value: string): string | undefined => {
  const m = value.trim().match(/^@([^@#\s][^@]*)@$/);
  return m && m[1] !== 'VOID' ? m[1].trim() : undefined;
};

/** Undoes the doubled @ that GEDCOM uses inside text. */
export const plain = (value: string): string => value.replace(/@@/g, '@').trim();

export const child = (n: GedNode, tag: string): GedNode | undefined => n.children.find((c) => c.tag === tag);
export const all = (n: GedNode, tag: string): GedNode[] => n.children.filter((c) => c.tag === tag);
export const textOf = (n: GedNode | undefined, tag: string): string => plain((n && child(n, tag)?.value) ?? '');

/** Characters of text on one line. The limit is 255 with the level, the tag and the line end. */
const WIDTH = 180;

/** One value as GEDCOM lines: CONT starts a new line of text, CONC carries on a long one. */
export function writeLines(level: number, tag: string, value = ''): string[] {
  const out: string[] = [];
  value.split('\n').forEach((part, i) => {
    const chars = [...part];
    let head = i === 0 ? `${level} ${tag}` : `${level + 1} CONT`;
    do {
      let take = WIDTH;
      // Many programs trim spaces at line ends, so a split must fall inside a word, and never inside "@@".
      while (take > 100 && chars.length > take && (chars[take - 1] === ' ' || chars[take] === ' ' || chars[take - 1] === '@' || chars[take] === '@')) take--;
      const piece = chars.splice(0, take).join('');
      out.push(piece ? `${head} ${piece}` : head);
      head = `${level + 1} CONC`;
    } while (chars.length);
  });
  return out;
}

/** Writes a node back out as GEDCOM lines, for data this app keeps but doesn't show. */
export const toLines = (n: GedNode, level: number): string[] =>
  [...writeLines(level, n.tag, n.value), ...n.children.flatMap((c) => toLines(c, level + 1))];
