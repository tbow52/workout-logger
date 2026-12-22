import { gedcomDate, today } from '../model/dates';
import { EVENTS } from '../model/events';
import { linkIn, linkTo } from '../model/kept';
import { indexOf } from '../model/kinship';
import type { ChildKind, Citation, Doc, DocFile, DocKind, ID, LifeEvent, Narrative, PersonName, Story, Tree } from '../model/types';
import { writeLines } from './text';

const NAME_TYPE: Record<string, string> = { birth: 'birth', married: 'married', aka: 'aka', immigrant: 'immigrant', religious: 'religious', other: 'other' };
const PEDI: Record<ChildKind, string> = { birth: 'birth', adopted: 'adopted', foster: 'foster', step: 'step' };
/** Tags whose value says what happened, and the tag that says it for some others. */
const VALUED = new Set(['OCCU', 'EDUC', 'RELI', 'PROP', 'EVEN', '_MILT']);
const DETAIL_TAG: Record<string, string> = { DEAT: 'CAUS', BURI: 'ADDR' };
const RECORDS: Partial<Record<DocKind, string>> = { birth: 'BIRT', baptism: 'BAPM', marriage: 'MARR', death: 'DEAT', burial: 'BURI', census: 'CENS', immigration: 'IMMI', will: 'WILL' };

/** GEDCOM has no stories, so they travel as notes. An import uses these to recognize its own. */
export const storyNote = (s: Pick<Story, 'title' | 'teller' | 'text'>): string => `${s.title}${s.teller ? ` (told by ${s.teller})` : ''}\n${s.text}`;
export const lifeNote = (n: Pick<Narrative, 'text'>): string => `Life story\n${n.text}`;
export const TRANSLATION = 'English translation:';

/**
 * Writes the tree as GEDCOM 5.5.1, the version nearly every genealogy program reads. `paths` says where
 * the scans will be, next to the file, for when they travel together.
 */
export function exportGedcom(tree: Tree, paths?: Map<string, string>): string {
  const out: string[] = [];
  const nameOf = (f: DocFile): string => paths?.get(f.key) ?? f.name;
  const fileOf = (d: Doc): string | undefined => (d.files[0] ? nameOf(d.files[0]) : d.missing?.[0]);
  const xref = new Map<ID, string>();
  Object.keys(tree.people).forEach((id, i) => xref.set(id, `I${i + 1}`));
  Object.keys(tree.families).forEach((id, i) => xref.set(id, `F${i + 1}`));
  Object.keys(tree.docs).forEach((id, i) => xref.set(id, `S${i + 1}`));
  const ref = (id: ID) => `@${xref.get(id)}@`;

  /** Adds a value, or a link or date in its own @ notation when `isRef` is set. */
  const line = (level: number, tag: string, value = '', isRef = false) =>
    void out.push(...writeLines(level, tag, isRef ? value : value.replace(/@/g, '@@')));
  /** Adds lines kept from an imported file. A link to someone since removed goes, with the lines under it. */
  const kept = (lines: string[] | undefined) => {
    let gone = Infinity;
    for (const l of lines ?? []) {
      const level = parseInt(l, 10);
      if (level > gone) continue;
      gone = Infinity;
      const id = linkIn(l);
      if (id && !xref.has(id)) gone = level;
      else out.push(id ? l.replace(linkTo(id), ref(id)) : l);
    }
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
    const valued = VALUED.has(tag);
    const bare = !e.date && !e.placeId && !e.detail;
    line(1, tag, valued ? e.detail ?? '' : bare ? 'Y' : '');
    if (tag === 'EVEN') line(2, 'TYPE', e.label || (e.type === 'separation' ? 'Separation' : 'Event'));
    if (e.date) line(2, 'DATE', gedcomDate(e.date), true);
    place(2, e.placeId);
    if (e.detail && !valued) line(2, DETAIL_TAG[tag] ?? 'TYPE', e.detail);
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
      cite(2, link?.cites);
    }
    for (const fid of index.partnerFamilies.get(p.id) ?? []) line(1, 'FAMS', ref(fid), true);
    for (const n of p.notes ?? []) line(1, 'NOTE', n.text);
    for (const s of index.storiesOf.get(p.id) ?? []) line(1, 'NOTE', storyNote(s));
    if (tree.narratives[p.id]) line(1, 'NOTE', lifeNote(tree.narratives[p.id]));
    cite(1, p.cites);
    // Records that name this person without being the source of a fact, and pictures of them.
    const homes = (index.partnerFamilies.get(p.id) ?? []).map((f) => tree.families[f]);
    const links = (index.parentFamilies.get(p.id) ?? []).flatMap((f) => tree.families[f].children.filter((c) => c.id === p.id));
    const shown = new Set([p, ...p.names, ...p.events, ...homes, ...homes.flatMap((f) => f.events), ...links].flatMap((x) => x.cites ?? []).map((c) => c.docId));
    for (const d of index.docsOf.get(p.id) ?? []) {
      if (fileOf(d) && (d.id === p.portrait || d.kind === 'photo')) picture(d, d.id === p.portrait);
      else if (!shown.has(d.id)) line(1, 'SOUR', ref(d.id), true);
    }
    if (p.portrait && !index.docsOf.get(p.id)?.some((d) => d.id === p.portrait) && tree.docs[p.portrait]) picture(tree.docs[p.portrait], true);
    refs(p.refs);
    kept(p.raw);
  }
  function picture(doc: Doc, main: boolean) {
    const file = fileOf(doc);
    if (!file) return;
    line(1, 'OBJE');
    line(2, 'FILE', file);
    line(3, 'FORM', extension(file));
    line(2, 'TITL', doc.title);
    if (main) line(2, '_PRIM', 'Y');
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
    kept(f.raw);
  }

  for (const d of Object.values(tree.docs)) {
    out.push(`0 @${xref.get(d.id)}@ SOUR`);
    line(1, 'TITL', d.title);
    line(1, '_KIND', d.kind);
    if ((d.date || d.placeId) && !d.raw?.some((l) => l.startsWith('1 DATA'))) {
      line(1, 'DATA');
      line(2, 'EVEN', RECORDS[d.kind] ?? 'EVEN');
      if (d.date) line(3, 'DATE', gedcomDate(d.date), true);
      place(3, d.placeId);
    }
    if (d.author) line(1, 'AUTH', d.author);
    if (d.publication) line(1, 'PUBL', d.publication);
    if (d.repository) line(1, 'REPO', d.repository);
    const pages = Object.values(tree.texts).filter((t) => t.docId === d.id).sort((a, b) => a.file - b.file || a.page - b.page);
    const english = pages.map((t) => t.english).filter(Boolean).join('\n\n');
    const words = [...pages.map((t) => t.original), english && `${TRANSLATION}\n${english}`].filter(Boolean).join('\n\n');
    if (words) line(1, 'TEXT', words);
    if (d.url) line(1, '_LINK', d.url);
    if (d.note) line(1, 'NOTE', d.note);
    for (const file of [...d.files.map(nameOf), ...(d.missing ?? [])]) {
      line(1, 'OBJE');
      line(2, 'FILE', file);
      line(3, 'FORM', extension(file));
      line(2, 'TITL', d.title);
    }
    refs(d.refs);
    kept(d.raw);
  }
  out.push('0 TRLR');
  return `\ufeff${out.join('\r\n')}\r\n`;
}

const extension = (file: string): string => file.match(/\.(\w{2,4})$/)?.[1].toLowerCase() ?? 'jpg';
