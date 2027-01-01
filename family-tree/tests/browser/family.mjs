/** A small made-up family in the shape the page's database stores, for the browser checks. */
const at = '2026-01-05T12:00:00.000Z';
const person = (id, given, surname, sex, more = {}) => ({ id, names: [{ given, surname }], sex, events: [], at, ...more });
const rows = (list) => ({ items: Object.fromEntries(list.map((x) => [x.id, x])) });

export const smallFamily = () => ({
  'meta/tree': { items: { tree: { id: 'tree', title: 'Ellery family tree', rootId: 'jamie', schema: 1 } } },
  'people/b1': rows([
    person('jamie', 'Jamie Rowan', 'Ellery', 'U', { living: 'yes' }),
    person('nora', 'Nora Jean', 'Ellery', 'F'),
    person('tom', 'Tom', 'Ellery', 'M'),
    person('ingrid', 'Ingrid', 'Quist', 'F'),
    person('harald', 'Harald', 'Quist', 'M'),
    person('walt', 'Walt', 'Ellery', 'M'),
    person('dora', 'Dora', 'Ellery', 'F'),
  ]),
  'families/b1': rows([
    { id: 'f1', partners: ['tom', 'nora'], children: [{ id: 'jamie' }], events: [], at },
    { id: 'f2', partners: ['harald', 'ingrid'], children: [{ id: 'nora', unsure: ['harald'] }], events: [], at },
    { id: 'f3', partners: ['walt', 'dora'], children: [{ id: 'tom' }], events: [], at },
  ]),
  'questions/b1': rows([{ id: 'q1', text: "Is Harald Nora's father?", why: 'Nora\'s birth certificate would say.', people: ['harald', 'nora'], added: at, at }]),
});

/** The same family with a story to tell. */
export const familyWithStory = () => ({
  ...smallFamily(),
  'sagas/b1': rows([{
    id: 'over', title: 'Over the water', about: 'How the Quists met the Ellerys.', note: 'Some of it is made up.', added: at, at,
    parts: [
      {
        id: 'boat', title: 'The boat', of: 'The Quists', line: 2, road: [{ lat: 55.7, lon: 13.2, name: 'Lund' }, { lat: 46.8, lon: -92.1, name: 'Duluth' }],
        scenes: [{ art: 'harbor', when: '1951', where: 'Lund', beats: [{ text: 'Ingrid packed *two* coats.' }, { text: 'Harald packed none.' }] }],
        records: [{ text: 'Ingrid said so herself.', person: 'ingrid' }], history: [{ text: 'Ships left from there.', url: 'https://example.org/ships' }], imagined: ['The coats.'],
      },
      { id: 'farm', title: 'The farm', of: 'The Ellerys', line: 0, scenes: [{ art: 'prairie', when: 'the 1980s', where: 'Iowa', beats: [{ text: 'Walt grew corn.' }, { text: 'These are all of them.', show: 'chart' }] }] },
    ],
  }]),
});

/** What the stand-in for Claude says about the scan the checks upload. */
export const reading = {
  language: 'Swedish', script: 'modern print', title: 'Baptism of Nora Quist, 1951', kind: 'church', date: '14 OCT 1951', place: 'Lund, Skåne, Sweden',
  original: 'Döpt den 14 oktober 1951 i Lund:\nNora Jean, född den 2 september 1951.\nFader: Harald Quist, snickare.\nModer: Ingrid [?] Berg.',
  english: 'Baptized on 14 October 1951 in Lund:\nNora Jean, born on 2 September 1951.\nFather: Harald Quist, carpenter.\nMother: Ingrid [?] Berg.',
  doubts: "The mother's first name is smudged.",
  findings: [
    { person: 'Nora Jean', type: 'birth', label: '', date: '2 SEP 1951', place: 'Lund, Skåne, Sweden', detail: '', relation: 'daughter of Harald Quist', quote: 'född den 2 september 1951', sure: true },
    { person: 'Harald Quist', type: 'occupation', label: '', date: '1951', place: '', detail: 'carpenter', relation: 'father of Nora Jean', quote: 'Fader: Harald Quist, snickare', sure: true },
    { person: 'Ingrid Berg', type: 'other', label: 'Named as mother', date: '1951', place: '', detail: '', relation: 'mother of Nora Jean', quote: 'Moder: Ingrid [?] Berg', sure: false },
  ],
};

/** A PDF with one line of real text on each page. */
export function makePdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body);
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (const [i, lines] of pages.entries()) {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    const text = `BT /F1 16 Tf 60 720 Td 22 TL ${lines.map((l) => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`;
    add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  }
  let out = '%PDF-1.4\n';
  const at = objects.map((body, i) => {
    const start = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return start;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

/** An uncompressed grey TIFF, the kind archives hand out and browsers can't show. */
export function makeTiff(w = 400, h = 300) {
  const tags = [[256, 3, 1, w], [257, 3, 1, h], [258, 3, 1, 8], [259, 3, 1, 1], [262, 3, 1, 1], [273, 4, 1, 0], [277, 3, 1, 1], [278, 3, 1, h], [279, 4, 1, w * h]];
  const head = 8 + 2 + tags.length * 12 + 4;
  const b = Buffer.alloc(head + w * h, 235);
  b.write('II', 0, 'latin1');
  b.writeUInt16LE(42, 2);
  b.writeUInt32LE(8, 4);
  b.writeUInt16LE(tags.length, 8);
  tags.forEach(([tag, type, count, value], i) => {
    const o = 10 + i * 12;
    b.writeUInt16LE(tag, o);
    b.writeUInt16LE(type, o + 2);
    b.writeUInt32LE(count, o + 4);
    b.writeUInt32LE(tag === 273 ? head : value, o + 8);
  });
  b.writeUInt32LE(0, 10 + tags.length * 12);
  for (let y = 40; y < h; y += 26) for (let x = 40; x < w - 60; x++) if ((x * 7 + y) % 11 < 6) for (let k = 0; k < 4; k++) b[head + (y + k) * w + x] = 40;
  return b;
}
