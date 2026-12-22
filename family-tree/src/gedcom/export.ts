import { gedcomDate, today } from '../model/dates';
import { EVENTS } from '../model/events';
import { indexOf } from '../model/kinship';
import type { ChildKind, Citation, ID, LifeEvent, PersonName, Tree } from '../model/types';

const NAME_TYPE: Record<string, string> = { birth: 'birth', married: 'married', aka: 'aka', immigrant: 'immigrant', religious: 'religious', other: 'other' };
const PEDI: Record<ChildKind, string> = { birth: 'birth', adopted: 'adopted', foster: 'foster', step: 'step' };

/** Writes the tree as GEDCOM 5.5.1, the version nearly every genealogy program reads. */
export function exportGedcom(tree: Tree): string {
  const out: string[] = [];
  const xref = new Map<ID, string>();
  Object.keys(tree.people).forEach((id, i) => xref.set(id, `I${i + 1}`));
  Object.keys(tree.families).forEach((id, i) => xref.set(id, `F${i + 1}`));
  Object.keys(tree.docs).forEach((id, i) => xref.set(id, `S${i + 1}`));
  const ref = (id: ID) => `@${xref.get(id)}@`;

  /** Adds one line, split so that no line passes the 255 character limit. */
  const line = (level: number, tag: string, value = '', isRef = false) => {
    const text = isRef ? value : value.replace(/@/g, '@@');
    text.split('\n').forEach((part, i) => {
      const chars = [...part];
      let first = true;
      do {
        let take = 180;
        // Many programs trim spaces at line ends, so a split must fall inside a word, and never inside "@@".
        while (take > 100 && chars.length > take && (chars[take - 1] === ' ' || chars[take] === ' ' || chars[take - 1] === '@' || chars[take] === '@')) take--;
        const piece = chars.splice(0, take).join('');
        const [lv, tg] = first ? (i === 0 ? [level, tag] : [level + 1, 'CONT']) : [level + 1, 'CONC'];
        out.push(`${lv} ${tg}${piece ? ` ${piece}` : ''}`);
        first = false;
      } while (chars.length);
    });
  };
  const cite = (level: number, cites: Citation[] | undefined) => {
    for (const c of cites ?? []) {
      if (!xref.has(c.docId)) continue;
      line(level, 'SOUR', ref(c.docId), true);
      if (c.page) line(level + 1, 'PAGE', c.page);
      if (c.quote) {
        line(level + 1, 'DATA');
        line(level + 2, 'TEXT', c.quote);
      }
      if (c.quality !== undefined) line(level + 1, 'QUAY', String(c.quality));
    }
  };
  const place = (level: number, id: ID | undefined) => {
    const p = id && tree.places[id];
    if (!p) return;
    line(level, 'PLAC', p.name);
    if (p.lat !== undefined && p.lon !== undefined) {
      line(level + 1, 'MAP');
      line(level + 2, 'LATI', `${p.lat < 0 ? 'S' : 'N'}${Math.abs(p.lat)}`);
      line(level + 2, 'LONG', `${p.lon < 0 ? 'W' : 'E'}${Math.abs(p.lon)}`);
    }
  };
  const event = (e: LifeEvent) => {
    const { tag } = EVENTS[e.type];
    const attribute = ['OCCU', 'EDUC', 'RELI', 'PROP'].includes(tag);
    const bare = !e.date && !e.placeId && !e.detail;
    line(1, tag, attribute ? e.detail ?? '' : bare && tag !== 'EVEN' ? 'Y' : '');
    if (tag === 'EVEN') line(2, 'TYPE', e.label || (e.type === 'separation' ? 'Separation' : 'Event'));
    if (e.date) line(2, 'DATE', gedcomDate(e.date), true);
    place(2, e.placeId);
    if (e.detail && !attribute) line(2, tag === 'DEAT' ? 'CAUS' : tag === 'EVEN' ? 'AGNC' : 'TYPE', e.detail);
    if (e.unsure) line(2, '_UNSURE', 'Y');
    if (e.note) line(2, 'NOTE', e.note);
    cite(2, e.cites);
  };
  const name = (n: PersonName) => {
    const text = [n.given, n.surname ? `/${n.surname}/` : '', n.suffix].filter(Boolean).join(' ');
    line(1, 'NAME', text);
    if (n.kind) line(2, 'TYPE', NAME_TYPE[n.kind]);
    if (n.prefix) line(2, 'NPFX', n.prefix);
    if (n.given) line(2, 'GIVN', n.given);
    if (n.nick) line(2, 'NICK', n.nick);
    if (n.surname) line(2, 'SURN', n.surname);
    if (n.suffix) line(2, 'NSFX', n.suffix);
    if (n.unsure) line(2, '_UNSURE', 'Y');
    cite(2, n.cites);
  };

  line(0, 'HEAD');
  line(1, 'SOUR', 'FAMILY_TREE');
  line(2, 'NAME', 'Family tree');
  line(2, '_TREE', tree.meta.tree.title);
  line(1, 'DATE', gedcomDate(today()));
  line(1, 'SUBM', '@U1@', true);
  line(1, 'GEDC');
  line(2, 'VERS', '5.5.1');
  line(2, 'FORM', 'LINEAGE-LINKED');
  line(1, 'CHAR', 'UTF-8');
  const root = tree.meta.tree.rootId;
  if (root && xref.has(root)) line(1, '_HOME', ref(root), true);
  out.push('0 @U1@ SUBM');
  line(1, 'NAME', 'Family tree');

  const index = indexOf(tree);
  for (const p of Object.values(tree.people)) {
    out.push(`0 @${xref.get(p.id)}@ INDI`);
    p.names.forEach(name);
    if (p.sex !== 'U') line(1, 'SEX', p.sex);
    if (p.living) line(1, '_LIVING', p.living === 'yes' ? 'Y' : 'N');
    p.events.forEach(event);
    for (const fid of index.parentFamilies.get(p.id) ?? []) {
      line(1, 'FAMC', ref(fid), true);
      const link = tree.families[fid].children.find((c) => c.id === p.id);
      const kinds = [...new Set(tree.families[fid].partners.map((x) => link?.kinds?.[x] ?? 'birth'))];
      if (link?.kinds && kinds.length === 1 && kinds[0] !== 'birth') line(2, 'PEDI', PEDI[kinds[0]]);
      if (link?.unsure?.length) {
        line(2, 'STAT', 'challenged');
        for (const u of link.unsure) if (xref.has(u)) line(2, '_UNSURE', ref(u), true);
      }
    }
    for (const fid of index.partnerFamilies.get(p.id) ?? []) line(1, 'FAMS', ref(fid), true);
    for (const n of p.notes ?? []) line(1, 'NOTE', n.text);
    for (const s of index.storiesOf.get(p.id) ?? []) line(1, 'NOTE', `${s.title}${s.teller ? ` (told by ${s.teller})` : ''}\n${s.text}`);
    cite(1, p.cites);
    if (p.portrait) portrait(p.portrait);
    refs(p.refs);
    out.push(...(p.raw ?? []));
  }
  function portrait(id: ID) {
    const doc = tree.docs[id];
    const file = doc?.files[0]?.name ?? doc?.missing?.[0];
    if (!file) return;
    line(1, 'OBJE');
    line(2, 'FILE', file);
    line(3, 'FORM', extension(file));
    line(2, 'TITL', doc.title);
    line(2, '_PRIM', 'Y');
  }
  function refs(list: { type: string; value: string }[] | undefined) {
    for (const r of list ?? []) {
      if (/^_?[A-Z]+$/.test(r.type) && r.type !== 'EXID') line(1, r.type, r.value);
      else {
        line(1, 'REFN', r.value);
        line(2, 'TYPE', r.type);
      }
    }
  }

  for (const f of Object.values(tree.families)) {
    out.push(`0 @${xref.get(f.id)}@ FAM`);
    const partners = f.partners.filter((p) => tree.people[p]);
    // GEDCOM has one slot for a husband and one for a wife, whatever the couple.
    const wife = partners.length > 1 && tree.people[partners[0]].sex === 'F' && tree.people[partners[1]].sex !== 'F' ? partners[0]
      : partners.length > 1 ? partners[1] : tree.people[partners[0]]?.sex === 'F' ? partners[0] : undefined;
    const husband = partners.find((p) => p !== wife);
    if (husband) line(1, 'HUSB', ref(husband), true);
    if (wife) line(1, 'WIFE', ref(wife), true);
    for (const c of f.children) {
      if (!xref.has(c.id)) continue;
      line(1, 'CHIL', ref(c.id), true);
      if (c.kinds && husband && c.kinds[husband]) line(2, '_FREL', PEDI[c.kinds[husband]]);
      if (c.kinds && wife && c.kinds[wife]) line(2, '_MREL', PEDI[c.kinds[wife]]);
    }
    f.events.forEach(event);
    for (const n of f.notes ?? []) line(1, 'NOTE', n.text);
    cite(1, f.cites);
    out.push(...(f.raw ?? []));
  }

  for (const d of Object.values(tree.docs)) {
    out.push(`0 @${xref.get(d.id)}@ SOUR`);
    line(1, 'TITL', d.title);
    if (d.author) line(1, 'AUTH', d.author);
    if (d.publication) line(1, 'PUBL', d.publication);
    if (d.repository) line(1, 'REPO', d.repository);
    const pages = Object.values(tree.texts).filter((t) => t.docId === d.id).sort((a, b) => a.file - b.file || a.page - b.page);
    const words = pages.map((t) => [t.original, t.english && `English translation:\n${t.english}`].filter(Boolean).join('\n\n')).join('\n\n');
    if (words) line(1, 'TEXT', words);
    if (d.url) line(1, '_LINK', d.url);
    if (d.note) line(1, 'NOTE', d.note);
    for (const file of [...d.files.map((x) => x.name), ...(d.missing ?? [])]) {
      line(1, 'OBJE');
      line(2, 'FILE', file);
      line(3, 'FORM', extension(file));
      line(2, 'TITL', d.title);
    }
    refs(d.refs);
    out.push(...(d.raw ?? []));
  }
  out.push('0 TRLR');
  return `\ufeff${out.join('\r\n')}\r\n`;
}

const extension = (file: string): string => file.match(/\.(\w{2,4})$/)?.[1].toLowerCase() ?? 'jpg';
