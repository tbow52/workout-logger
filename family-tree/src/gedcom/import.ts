import { parseDate } from '../model/dates';
import { DOC_KINDS, EVENTS, guessDocKind } from '../model/events';
import { addEvent } from '../model/facts';
import { linkTo } from '../model/kept';
import { fold, parseName } from '../model/names';
import {
  emptyTree, newId, nowIso, textId,
  type ChildKind, type Citation, type Doc, type DocKind, type EventType, type Family, type ID, type LifeEvent, type NameKind,
  type Note, type Person, type PersonName, type Sex, type Tree,
} from '../model/types';
import { TRANSLATION } from './export';
import { all, child, decodeGedcom, parseLines, plain, pointer, textOf, toLines, type GedNode } from './text';

export interface ImportReport {
  encoding: string;
  version: string;
  program: string;
  /** Media files the GEDCOM mentions but doesn't contain. */
  missing: string[];
  /** Lines kept for export because this app has no place to show them. */
  kept: number;
  notes: string[];
}

const PERSON_TAGS: Record<string, EventType> = {
  BIRT: 'birth', CHR: 'christening', BAPM: 'baptism', ADOP: 'adoption', FCOM: 'communion', CONF: 'confirmation', EDUC: 'education',
  GRAD: 'graduation', OCCU: 'occupation', RESI: 'residence', CENS: 'census', EMIG: 'emigration', IMMI: 'immigration', NATU: 'naturalization',
  RETI: 'retirement', WILL: 'will', PROB: 'probate', DEAT: 'death', BURI: 'burial', CREM: 'cremation', PROP: 'property', RELI: 'religion',
  _MILT: 'military', _MILI: 'military', _MIL: 'military', MILT: 'military', MILI: 'military',
};
const PERSON_LABELS: Record<string, string> = {
  CHRA: 'Adult christening', BARM: 'Bar mitzvah', BASM: 'Bat mitzvah', BATM: 'Bat mitzvah', BLES: 'Blessing', ORDN: 'Ordination',
  DSCR: 'Description', NATI: 'Nationality', TITL: 'Title', CAST: 'Caste', EVEN: '', FACT: '',
};
const FAMILY_TAGS: Record<string, EventType> = {
  MARR: 'marriage', MARB: 'banns', MARL: 'license', ENGA: 'engagement', DIV: 'divorce', ANUL: 'annulment',
};
const FAMILY_LABELS: Record<string, string> = {
  MARC: 'Marriage contract', MARS: 'Marriage settlement', DIVF: 'Divorce filed', EVEN: '', FACT: '', CENS: 'Census', RESI: 'Residence',
};
/** Custom events that mean the same as a built-in kind. */
const EVENT_WORDS: [RegExp, EventType][] = [
  [/milit|draft|enlist|discharg|war service/i, 'military'], [/^arriv|immigra/i, 'immigration'], [/^depart|emigra/i, 'emigration'],
  [/naturali/i, 'naturalization'], [/^resid/i, 'residence'], [/census/i, 'census'], [/^separat/i, 'separation'], [/^occupation|^employ/i, 'occupation'],
  [/^funeral/i, 'burial'], [/^baptis/i, 'baptism'], [/^retire/i, 'retirement'], [/^graduat/i, 'graduation'], [/^educat|^school/i, 'education'],
];
const NAME_KINDS: [RegExp, NameKind][] = [
  [/birth|maiden/i, 'birth'], [/marr/i, 'married'], [/immig/i, 'immigrant'], [/relig/i, 'religious'], [/aka|also|nick|alias/i, 'aka'],
];
/** The roles GEDCOM 7 has codes for. */
const ROLES: Record<string, string> = {
  CHIL: 'Child', CLERGY: 'Clergy', FATH: 'Father', FRIEND: 'Friend', GODP: 'Godparent', HUSB: 'Husband', MOTH: 'Mother',
  MULTIPLE: 'Twin or multiple', NGHBR: 'Neighbor', OFFICIATOR: 'Officiant', PARENT: 'Parent', SPOU: 'Spouse', WIFE: 'Wife', WITN: 'Witness',
};
const TEMPLE = new Set(['BAPL', 'CONL', 'ENDL', 'INIL', 'SLGC', 'SLGS']);
/** Read elsewhere or meaningless outside the program that wrote it. */
const SKIP = new Set(['CHAN', 'CREA', 'FAMC', 'FAMS', 'HUSB', 'WIFE', 'CHIL', 'SEX', 'NAME', 'SOUR', 'NOTE', 'SNOTE', 'OBJE', '_LIVING', 'LIVING', '_UNSURE', '_PHOTO', '_MARNM', '_AKA']);
const REF_TAGS = new Set(['_FSFTID', '_FSID', '_FID', 'EXID', 'UID', '_UID', 'AFN', 'REFN', 'RIN']);

const kindOf = (value: string): ChildKind | undefined => {
  const v = value.toLowerCase();
  return v.includes('adopt') ? 'adopted' : v.includes('foster') ? 'foster' : v.includes('step') ? 'step' : undefined;
};

const baseName = (path: string): string => {
  const name = path.split(/[\\/]/).pop() ?? path;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};
const AGE_UNITS: Record<string, string> = { y: 'year', m: 'month', w: 'week', d: 'day' };
/** "43y 2m" as "43 years, 2 months". */
const ageInWords = (age: string): string => {
  const parts = [...age.matchAll(/(\d+)\s*([ymwd])\b/gi)].map(([, n, u]) => `${+n} ${AGE_UNITS[u.toLowerCase()]}${+n === 1 ? '' : 's'}`);
  const less = age.trim()[0] === '<' ? 'under ' : age.trim()[0] === '>' ? 'over ' : '';
  return parts.length ? less + parts.join(', ') : /^\d+$/.test(age.trim()) ? `${+age} years` : age.toLowerCase();
};
const isUrl = (s: string) => /^https?:\/\//i.test(s);
const IMAGE = /\.(jpe?g|png|gif|webp|tiff?|bmp|heic)$/i;

const coordinate = (raw: string): number | undefined => {
  const m = raw.trim().match(/^([NSEW])?\s*([+-]?\d+(?:\.\d+)?)\s*([NSEW])?$/i);
  if (!m) return undefined;
  const dir = (m[1] ?? m[3] ?? '').toUpperCase();
  return dir === 'S' || dir === 'W' ? -Math.abs(+m[2]) : +m[2];
};

export function importGedcom(bytes: Uint8Array): { tree: Tree; report: ImportReport } {
  const { text, encoding } = decodeGedcom(bytes);
  if (!/^\s*0\s+(@[^@]+@\s+)?HEAD\b/m.test(text.slice(0, 2000)) && !/^\s*0\s+@[^@]+@\s+INDI\b/m.test(text)) {
    throw new Error("This doesn't look like a GEDCOM file. It should start with the line “0 HEAD”.");
  }
  const { roots, broken } = parseLines(text);
  return new Importer(roots, encoding, broken).run();
}

class Importer {
  private tree = emptyTree();
  private at = nowIso();
  private records = new Map<string, GedNode>();
  private ids = new Map<string, ID>();
  private placeIds = new Map<string, ID>();
  private textDocs = new Map<string, ID>();
  private mediaDocs = new Map<string, ID>();
  private counts = { kept: 0, temple: 0, ssn: 0, dangling: 0 };

  constructor(private roots: GedNode[], private encoding: string, private broken: number) {}

  run(): { tree: Tree; report: ImportReport } {
    const { tree, roots } = this;
    for (const r of roots) if (r.xref) this.records.set(r.xref, r);
    for (const r of roots) {
      if (r.xref && (r.tag === 'INDI' || r.tag === 'FAM')) this.ids.set(r.xref, newId(r.tag === 'INDI' ? 'p' : 'f'));
      if (r.xref && r.tag === 'SOUR') this.ids.set(r.xref, newId('d'));
      if (r.tag === '_PLAC' || r.tag === '_LOC') this.placeRecord(r);
    }
    const head = roots.find((r) => r.tag === 'HEAD');
    for (const r of roots) if (r.tag === 'SOUR' && r.xref) this.source(r);
    for (const r of roots) if (r.tag === 'INDI' && r.xref) this.person(r);
    for (const r of roots) if (r.tag === 'FAM' && r.xref) this.family(r);
    for (const r of roots) if (r.tag === 'INDI' && r.xref) this.links(r);
    for (const r of roots) if (r.tag === 'OBJE' && r.xref) this.media(r, undefined);

    const program = head && child(head, 'SOUR');
    const title = textOf(program, '_TREE');
    if (title) tree.meta.tree.title = title;
    const home = ['_HOME', '_HME', '_ROOT'].map((t) => head && child(head, t)).find(Boolean)
      ?? roots.find((r) => r.tag === '_HOME' || r.tag === '_ROOT');
    const root = (home && this.ids.get(pointer(home.value) ?? '')) ?? Object.keys(tree.people)[0];
    if (root) tree.meta.tree.rootId = root;

    const missing = [...new Set(Object.values(tree.docs).flatMap((d) => d.missing ?? []))];
    const c = this.counts;
    const notes: string[] = [];
    if (c.ssn) notes.push(`${count(c.ssn, 'Social Security number')} left out on purpose. ${c.ssn === 1 ? 'It stays' : 'They stay'} in your original file.`);
    if (c.temple) notes.push(`${count(c.temple, 'temple ordinance')} kept for export but not shown.`);
    if (c.kept) notes.push(`${count(c.kept, 'detail')} this app has no place for ${c.kept === 1 ? 'is' : 'are'} kept, and will be in any GEDCOM file you export.`);
    if (c.dangling) notes.push(`${count(c.dangling, 'link')} pointed to records that aren't in the file, so ${c.dangling === 1 ? 'it was' : 'they were'} skipped.`);
    if (this.broken) notes.push(`${count(this.broken, 'line')} had no GEDCOM tag. Their text was joined to the line above.`);
    return {
      tree,
      report: {
        encoding: this.encoding,
        version: textOf(head && child(head, 'GEDC'), 'VERS') || 'not stated',
        program: textOf(program, 'NAME') || plain(program?.value ?? '') || 'another program',
        missing, kept: c.kept, notes,
      },
    };
  }

  // --- shared pieces -----------------------------------------------------------------------------

  private place(node: GedNode | undefined): ID | undefined {
    if (!node) return undefined;
    const name = plain(node.value).split(',').map((s) => s.trim()).filter(Boolean).join(', ');
    if (!name) return undefined;
    const map = child(node, 'MAP');
    const id = this.placeByName(name);
    const place = this.tree.places[id];
    if (map && place.lat === undefined) {
      const lat = coordinate(textOf(map, 'LATI')), lon = coordinate(textOf(map, 'LONG'));
      if (lat !== undefined && lon !== undefined) Object.assign(place, { lat, lon, via: 'import' });
    }
    return id;
  }

  private placeByName(name: string): ID {
    const k = fold(name);
    let id = this.placeIds.get(k);
    if (!id) {
      id = newId('l');
      this.placeIds.set(k, id);
      this.tree.places[id] = { id, name, at: this.at };
    }
    return id;
  }

  private placeRecord(r: GedNode) {
    const name = r.tag === '_LOC' ? textOf(r, 'NAME') : plain(r.value);
    const map = child(r, 'MAP');
    if (name && map) this.place({ level: 0, tag: 'PLAC', value: name, children: [map] });
  }

  private notesOf(n: GedNode): Note[] {
    return [...all(n, 'NOTE'), ...all(n, 'SNOTE')].map((x) => {
      const ref = pointer(x.value);
      const text = plain(ref ? this.records.get(ref)?.value ?? '' : x.value);
      return { id: newId('n'), text: /<[a-z/][^>]*>/i.test(text) ? stripHtml(text) : text, at: this.at };
    }).filter((x) => x.text);
  }

  private citations(n: GedNode, personId?: ID): Citation[] {
    const out: Citation[] = [];
    for (const s of all(n, 'SOUR')) {
      const ref = pointer(s.value);
      let docId = ref ? this.ids.get(ref) : undefined;
      if (ref && !docId) {
        this.counts.dangling++;
        continue;
      }
      if (!docId) {
        const title = plain(s.value) || textOf(s, 'TITL');
        if (!title) continue;
        docId = this.textDocs.get(fold(title)) ?? this.addDoc({ title: title.split('\n')[0].slice(0, 200), ...(title.length > 200 && { note: title }) });
        this.textDocs.set(fold(title), docId);
      }
      const quote = [textOf(child(s, 'DATA'), 'TEXT') || textOf(s, 'TEXT'), ...this.notesOf(s).map((x) => x.text)].filter(Boolean).join('\n');
      const page = textOf(s, 'PAGE');
      const quality = textOf(s, 'QUAY');
      out.push({ docId, ...(page && { page }), ...(quote && { quote }), ...(/^[0-3]$/.test(quality) && { quality: +quality as 0 | 1 | 2 | 3 }) });
      const doc = this.tree.docs[docId];
      if (personId && !doc.people.includes(personId)) doc.people.push(personId);
      for (const o of all(s, 'OBJE')) this.attach(o, personId);
    }
    return out;
  }

  private addDoc(d: Partial<Doc> & { title: string }): ID {
    const id = d.id ?? newId('d');
    this.tree.docs[id] = { kind: guessDocKind(d.title), files: [], people: [], added: this.at, at: this.at, ...d, id };
    return id;
  }

  /** File names and web addresses in a media record. */
  private filesOf(o: GedNode): { missing: string[]; url?: string; title: string } {
    const files = all(o, 'FILE').map((f) => ({ path: plain(f.value), title: textOf(f, 'TITL') })).filter((f) => f.path);
    const url = files.find((f) => isUrl(f.path))?.path;
    return {
      missing: files.filter((f) => !isUrl(f.path)).map((f) => baseName(f.path)),
      ...(url && { url }),
      title: textOf(o, 'TITL') || files.find((f) => f.title)?.title || '',
    };
  }

  private media(o: GedNode, xref: string | undefined): ID | undefined {
    const k = xref ?? o.xref ?? mediaKey(o);
    if (k === 'file:') return undefined;
    const known = this.mediaDocs.get(k);
    if (known) return known;
    const { missing, url, title } = this.filesOf(o);
    if (!missing.length && !url && !title) return undefined;
    const name = title || missing[0]?.replace(/\.\w{2,4}$/, '').replace(/_+/g, ' ') || url!;
    const guess = guessDocKind(`${name} ${missing[0] ?? ''}`);
    const kind = guess === 'other' && IMAGE.test(missing[0] ?? '') ? 'photo' : guess;
    const note = this.notesOf(o).map((n) => n.text).join('\n\n');
    const date = parseDate(textOf(o, 'DATE') || textOf(o, '_DATE'));
    const id = this.addDoc({ title: name, kind, ...(missing.length && { missing }), ...(url && { url }), ...(note && { note }), ...(date && { date }) });
    this.mediaDocs.set(k, id);
    return id;
  }

  private attach(o: GedNode, personId: ID | undefined): ID | undefined {
    const ref = pointer(o.value);
    const record = ref ? this.records.get(ref) : o;
    if (!record) {
      this.counts.dangling++;
      return undefined;
    }
    const id = this.media(record, ref);
    if (id && personId && !this.tree.docs[id].people.includes(personId)) this.tree.docs[id].people.push(personId);
    return id;
  }

  private keep(n: GedNode, into: { raw?: string[] }): boolean {
    const whole = this.settle(n);
    if (whole) (into.raw ??= []).push(...toLines(whole, 1));
    return !!whole;
  }

  /**
   * A copy of a node that still makes sense outside its file. Links to people, families and sources
   * follow them. Any other record it points to is written out in its place.
   */
  private settle(n: GedNode, depth = 0): GedNode | undefined {
    const ref = pointer(n.value);
    let { value, children } = n;
    if (ref) {
      const id = this.ids.get(ref), r = this.records.get(ref);
      value = id ? linkTo(id) : r?.tag === 'OBJE' ? '' : (r && (child(r, 'NAME') ?? child(r, 'TITL') ?? r).value) ?? '';
      if (r?.tag === 'OBJE' && depth < 4) children = [...r.children.filter((c) => c.tag !== 'CHAN'), ...children];
      else if (!value) return undefined;
    }
    return { level: n.level, tag: n.tag, value, children: children.map((c) => this.settle(c, depth + 1)).filter((c): c is GedNode => !!c) };
  }

  /** Godparents, witnesses and others named beside someone, as "Godfather: Josef Lind". */
  private beside(n: GedNode): string[] {
    return ['ASSO', '_SHAR'].flatMap((t) => all(n, t)).map((x) => {
      const r = this.records.get(pointer(x.value) ?? '');
      const who = (r ? textOf(r, 'NAME') : textOf(x, 'PHRASE') || (pointer(x.value) ? '' : plain(x.value))).replace(/\//g, ' ').replace(/\s+/g, ' ').trim();
      const role = textOf(x, 'RELA') || textOf(x, 'ROLE') || 'With';
      return who && `${ROLES[role.toUpperCase()] ?? role[0].toUpperCase() + role.slice(1).toLowerCase()}: ${who}`;
    }).filter(Boolean);
  }

  private event(n: GedNode, type: EventType, label: string | undefined, personId?: ID): LifeEvent {
    const e: LifeEvent = { id: newId('e'), type };
    let value = plain(n.value);
    if (/^y(es)?$/i.test(value)) value = '';
    const custom = textOf(n, 'TYPE');
    if (label !== undefined) {
      const name = custom || label || value || 'Event';
      const match = EVENT_WORDS.find(([re]) => re.test(name));
      if (match) {
        e.type = match[1];
        if (fold(name) !== fold(match[1])) value = value && value !== name ? `${name}: ${value}` : name;
      } else {
        if (name !== 'Event') e.label = name;
        if (value === name) value = '';
      }
    }
    const date = parseDate(textOf(n, 'DATE'));
    if (date) e.date = date;
    let placeId = this.place(child(n, 'PLAC'));
    const addr = child(n, 'ADDR');
    const parts = addr ? ['CITY', 'STAE', 'CTRY'].map((t) => textOf(addr, t)).filter(Boolean) : [];
    if (!placeId && parts.length) placeId = this.placeByName(parts.join(', '));
    if (placeId) e.placeId = placeId;
    const details = [
      value,
      // "TYPE Marriage" on a marriage says nothing. "TYPE Civil" does.
      label === undefined && ![type, EVENTS[type].label, 'married'].some((x) => fold(x) === fold(custom)) ? custom : '',
      textOf(n, 'CAUS'),
      addr ? [plain(addr.value).replace(/\n/g, ', '), textOf(addr, 'ADR1')].filter(Boolean).join(', ') : '',
      textOf(n, 'AGNC'),
    ].filter(Boolean);
    if (details.length) e.detail = [...new Set(details)].join('; ');
    const ages = [['Age given', n], ["Husband's age", child(n, 'HUSB')], ["Wife's age", child(n, 'WIFE')]] as const;
    const extra = [
      ...ages.map(([say, x]) => [say, ageInWords(textOf(x, 'AGE'))]), ['Religion', textOf(n, 'RELI')],
    ].filter(([, v]) => v).map(([say, v]) => `${say}: ${v}`);
    const beside = [...extra, ...this.beside(n)].join('\n');
    const note = [beside, ...this.notesOf(n).map((x) => x.text).filter((x) => x !== beside)].filter(Boolean).join('\n\n');
    if (note) e.note = note;
    if (child(n, '_UNSURE')) e.unsure = true;
    const cites = this.citations(n, personId);
    if (cites.length) e.cites = cites;
    for (const o of all(n, 'OBJE')) {
      const docId = this.attach(o, personId);
      if (docId && !e.cites?.some((c) => c.docId === docId)) (e.cites ??= []).push({ docId });
    }
    return e;
  }

  // --- records -------------------------------------------------------------------------------------

  private source(r: GedNode) {
    const title = textOf(r, 'TITL') || textOf(r, 'ABBR') || 'Untitled source';
    const repo = child(r, 'REPO');
    const repoName = repo && (textOf(this.records.get(pointer(repo.value) ?? ''), 'NAME') || (pointer(repo.value) ? '' : plain(repo.value)));
    const call = textOf(repo, 'CALN');
    const repository = [repoName, call].filter(Boolean).join(', ');
    const publication = textOf(r, 'PUBL');
    const author = textOf(r, 'AUTH');
    const note = this.notesOf(r).map((n) => n.text).join('\n\n');
    const covers = child(child(r, 'DATA') ?? r, 'EVEN');
    const date = parseDate(textOf(covers, 'DATE'));
    const placeId = this.place(covers && child(covers, 'PLAC'));
    const kind = textOf(r, '_KIND');
    const url = [textOf(r, '_LINK'), textOf(r, 'WWW'), publication, title].find((s) => /https?:\/\/\S+/i.test(s))?.match(/https?:\/\/[^\s;]+/i)?.[0];
    const doc: Partial<Doc> & { title: string } = {
      id: this.ids.get(r.xref!), title: title.replace(/\n/g, ' '),
      ...(author && { author }), ...(publication && { publication }), ...(repository && { repository }), ...(note && { note }), ...(url && { url }),
      ...(kind in DOC_KINDS && { kind: kind as DocKind }), ...(date && { date }), ...(placeId && { placeId }),
    };
    const missing: string[] = [];
    for (const o of all(r, 'OBJE')) {
      const ref = pointer(o.value);
      const record = ref ? this.records.get(ref) : o;
      if (!record) continue;
      const files = this.filesOf(record);
      missing.push(...files.missing);
      if (files.url && !doc.url) doc.url = files.url;
      // The scan belongs to this source, so it doesn't need a second entry of its own.
      if (ref) this.mediaDocs.set(ref, doc.id!);
      else this.mediaDocs.set(mediaKey(record), doc.id!);
    }
    if (missing.length) doc.missing = missing;
    this.addDoc(doc);
    const [original, english] = textOf(r, 'TEXT').split(new RegExp(`(?:^|\\n\\n)${TRANSLATION}\\n`));
    if (original || english) {
      const id = textId(doc.id!, 0, 1);
      this.tree.texts[id] = { id, docId: doc.id!, file: 0, page: 1, original, ...(english && { english }), by: 'import', at: this.at };
    }
    const kept = this.tree.docs[doc.id!];
    this.refs(r, kept);
    for (const n of r.children) {
      if (['TITL', 'ABBR', 'AUTH', 'PUBL', 'REPO', 'TEXT', 'NOTE', 'SNOTE', 'OBJE', 'CHAN', 'CREA', '_LINK', 'WWW', '_KIND'].includes(n.tag) || REF_TAGS.has(n.tag)) continue;
      // The dates and place a source covers are read above. Whatever else is said about its data is kept whole.
      if (n.tag === 'DATA' && n.children.every((c) => c.tag === 'EVEN') && n.children.length === 1) continue;
      if (this.keep(n, kept)) this.counts.kept++;
    }
  }

  private refs(r: GedNode, into: { refs?: { type: string; value: string }[] }) {
    for (const n of r.children) {
      if (!REF_TAGS.has(n.tag) || !plain(n.value)) continue;
      const type = n.tag === 'EXID' || n.tag === 'REFN' ? textOf(n, 'TYPE') || n.tag : n.tag;
      (into.refs ??= []).push({ type, value: plain(n.value) });
    }
  }

  private name(n: GedNode, personId: ID): PersonName | undefined {
    let raw = plain(n.value);
    let nick = textOf(n, 'NICK');
    raw = raw.replace(/["“”„]([^"“”]+)["“”]/, (_, x: string) => {
      nick ||= x.trim();
      return ' ';
    });
    const parsed = raw.includes('/') ? parseName(raw) : textOf(n, 'SURN') ? parseName(raw) : { given: raw || undefined };
    const surname = [textOf(n, 'SPFX'), textOf(n, 'SURN')].filter(Boolean).join(' ');
    const out: PersonName = {};
    const given = parsed.given?.replace(/\s+/g, ' ').trim() || textOf(n, 'GIVN');
    const last = parsed.surname || surname;
    if (given && !/^(unknown|\?+|n\.?n\.?|private|living)$/i.test(given)) out.given = given;
    if (last && !/^(unknown|\?+|n\.?n\.?)$/i.test(last)) out.surname = last;
    const prefix = textOf(n, 'NPFX'), suffix = parsed.suffix || textOf(n, 'NSFX');
    if (prefix) {
      out.prefix = prefix;
      if (out.given?.startsWith(`${prefix} `)) out.given = out.given.slice(prefix.length).trim();
    }
    if (suffix) out.suffix = suffix;
    if (nick) out.nick = nick;
    const type = textOf(n, 'TYPE');
    const kind = NAME_KINDS.find(([re]) => re.test(type))?.[1] ?? (type ? 'other' : undefined);
    if (kind) out.kind = kind;
    if (child(n, '_UNSURE')) out.unsure = true;
    const cites = this.citations(n, personId);
    if (cites.length) out.cites = cites;
    return out.given || out.surname || out.nick ? out : undefined;
  }

  private person(r: GedNode) {
    const id = this.ids.get(r.xref!)!;
    const names = all(r, 'NAME').map((n) => this.name(n, id)).filter((n): n is PersonName => !!n);
    const main = names[0];
    for (const holder of [r, ...all(r, 'NAME')]) {
      for (const n of [...all(holder, '_MARNM'), ...all(holder, '_AKA'), ...all(holder, 'ALIA').filter((x) => !pointer(x.value))]) {
        const value = plain(n.value);
        if (!value) continue;
        const kind: NameKind = n.tag === '_MARNM' ? 'married' : 'aka';
        names.push(value.includes('/') || value.includes(' ') ? { ...parseName(value), kind } : { ...(main?.given && { given: main.given }), surname: value, kind });
      }
    }
    const sex = textOf(r, 'SEX').toUpperCase()[0];
    const p: Person = { id, names: names.length ? names : [{}], sex: (['M', 'F', 'X'].includes(sex) ? sex : 'U') as Sex, events: [], at: this.at };
    const living = (textOf(r, '_LIVING') || textOf(r, 'LIVING')).toUpperCase()[0];
    if (living === 'Y') p.living = 'yes';
    if (living === 'N') p.living = 'no';
    this.tree.people[id] = p;
    this.refs(r, p);
    for (const n of r.children) {
      if (n.tag in PERSON_TAGS) p.events.push(this.event(n, PERSON_TAGS[n.tag], undefined, id));
      else if (n.tag in PERSON_LABELS) p.events.push(this.event(n, 'other', PERSON_LABELS[n.tag], id));
      else if (n.tag === 'SSN') this.counts.ssn++;
      else if (TEMPLE.has(n.tag)) this.counts.temple += +this.keep(n, p);
      // Ancestry writes some weddings on the person. links() moves them to the couple.
      else if (n.tag in FAMILY_TAGS && this.couple(r)) continue;
      // As text it's another name. As a link it says two records may be the same person.
      else if (n.tag === 'ALIA' && !pointer(n.value)) continue;
      else if (!SKIP.has(n.tag) && !REF_TAGS.has(n.tag)) this.counts.kept += +this.keep(n, p);
    }
    const beside = this.beside(r).map((text): Note => ({ id: newId('n'), text, at: this.at }));
    const notes = [...new Map([...this.notesOf(r), ...beside].map((n) => [n.text, n])).values()];
    if (notes.length) p.notes = notes;
    // A source without a page or a quote only says that the document is about them, which it now does.
    const cites = this.citations(r, id).filter((c) => c.page || c.quote || c.quality !== undefined);
    if (cites.length) p.cites = cites;
    for (const o of all(r, 'OBJE')) {
      const docId = this.attach(o, id);
      if (!docId) continue;
      const doc = this.tree.docs[docId];
      if (/^y/i.test(textOf(o, '_PRIM')) ? doc.kind === 'photo' || IMAGE.test(doc.missing?.[0] ?? '') : doc.kind === 'photo' && !p.portrait) p.portrait = docId;
    }
    const photo = child(r, '_PHOTO');
    const docId = photo && this.attach(photo, id);
    if (docId) p.portrait = docId;
  }

  private family(r: GedNode) {
    const id = this.ids.get(r.xref!)!;
    const f: Family = { id, partners: [], children: [], events: [], at: this.at };
    const resolve = (n: GedNode): ID | undefined => {
      const ref = pointer(n.value);
      const x = ref ? this.ids.get(ref) : undefined;
      if (ref && !(x && this.tree.people[x])) this.counts.dangling++;
      return x && this.tree.people[x] ? x : undefined;
    };
    for (const tag of ['HUSB', 'WIFE']) for (const n of all(r, tag)) {
      const p = resolve(n);
      if (p && !f.partners.includes(p)) f.partners.push(p);
    }
    const [father, mother] = [all(r, 'HUSB')[0], all(r, 'WIFE')[0]].map((n) => n && resolve(n));
    for (const n of all(r, 'CHIL')) {
      const c = resolve(n);
      if (!c || f.children.some((x) => x.id === c)) continue;
      const kinds: Record<ID, ChildKind> = {};
      const viaFather = kindOf(textOf(n, '_FREL')), viaMother = kindOf(textOf(n, '_MREL'));
      if (father && viaFather) kinds[father] = viaFather;
      if (mother && viaMother) kinds[mother] = viaMother;
      f.children.push({ id: c, ...(Object.keys(kinds).length && { kinds }) });
    }
    this.tree.families[id] = f;
    for (const n of r.children) {
      if (n.tag in FAMILY_TAGS) f.events.push(this.event(n, FAMILY_TAGS[n.tag], undefined));
      else if (n.tag in FAMILY_LABELS) f.events.push(this.event(n, 'other', FAMILY_LABELS[n.tag]));
      else if (TEMPLE.has(n.tag)) this.counts.temple += +this.keep(n, f);
      else if (!SKIP.has(n.tag) && !REF_TAGS.has(n.tag) && n.tag !== 'NCHI') this.counts.kept += +this.keep(n, f);
    }
    for (const e of f.events) for (const c of e.cites ?? []) {
      const doc = this.tree.docs[c.docId];
      for (const p of f.partners) if (!doc.people.includes(p)) doc.people.push(p);
    }
    const notes = this.notesOf(r);
    if (notes.length) f.notes = notes;
    const cites = this.citations(r);
    if (cites.length) f.cites = cites;
    for (const o of all(r, 'OBJE')) for (const p of f.partners) this.attach(o, p);
  }

  /** Parent links written on the child, which some programs use for adoption or leave out of the family. */
  private links(r: GedNode) {
    const id = this.ids.get(r.xref!)!;
    const adopted = pointer(textOf(child(r, 'ADOP'), 'FAMC'));
    for (const n of all(r, 'FAMC')) {
      const f = this.tree.families[this.ids.get(pointer(n.value) ?? '') ?? ''];
      if (!f) continue;
      let link = f.children.find((c) => c.id === id);
      if (!link) f.children.push((link = { id }));
      const kind = kindOf(textOf(n, 'PEDI')) ?? (adopted && adopted === pointer(n.value) ? 'adopted' : undefined);
      if (kind) link.kinds = { ...Object.fromEntries(f.partners.map((p) => [p, kind])), ...link.kinds };
      const doubted = all(n, '_UNSURE').map((u) => this.ids.get(pointer(u.value) ?? '')).filter((x): x is ID => !!x && f.partners.includes(x));
      if (doubted.length) link.unsure = doubted;
      else if (/challenged|disproven/i.test(textOf(n, 'STAT'))) link.unsure = [...f.partners];
      const cites = this.citations(n, id);
      if (cites.length) link.cites = cites;
    }
    for (const n of all(r, 'FAMS')) {
      const f = this.tree.families[this.ids.get(pointer(n.value) ?? '') ?? ''];
      if (f && !f.partners.includes(id) && f.partners.length < 2) f.partners.push(id);
    }
    const f = this.tree.families[this.couple(r) ?? ''];
    if (f) for (const n of r.children) if (n.tag in FAMILY_TAGS) addEvent(f.events, this.event(n, FAMILY_TAGS[n.tag], undefined, id), (x) => this.tree.places[x ?? '']?.name ?? '');
  }

  /** The family someone has as a partner, when there is only one, so a wedding written on them can only be that one. */
  private couple(r: GedNode): ID | undefined {
    const refs = new Set(all(r, 'FAMS').map((n) => pointer(n.value) ?? ''));
    const [ref] = refs;
    return refs.size === 1 && this.records.get(ref)?.tag === 'FAM' ? this.ids.get(ref) : undefined;
  }
}

/** A picture written inside another record is known by its file. */
const mediaKey = (o: GedNode): string => `file:${fold(plain(child(o, 'FILE')?.value ?? ''))}`;
const count = (n: number, noun: string): string => `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;

/** Some programs write notes as HTML. Only the words are kept. */
function stripHtml(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').trim();
}
