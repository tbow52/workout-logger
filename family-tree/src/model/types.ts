/**
 * The shape of a family tree.
 *
 * Everything is a flat table keyed by id, so an import, an edit or a sync touches only the
 * rows it changes. Optional fields are left out, never set to null: storage uses null to mean
 * "this field was removed".
 */

export type ID = string;
export type Sex = 'M' | 'F' | 'X' | 'U';

/** A day, month or year, as precise as the record is. Months and days count from 1. */
export interface DatePoint {
  y: number;
  m?: number;
  d?: number;
  bce?: boolean;
  /** Set when the record itself used the Julian calendar. */
  julian?: boolean;
  /** Second year of a dual-dated record, such as 1699/00. */
  alt?: number;
}

export type DateQualifier =
  | 'about'
  | 'calculated'
  | 'estimated'
  | 'before'
  | 'after'
  | 'between'
  | 'span'
  | 'from'
  | 'to';

export interface DateValue {
  q?: DateQualifier;
  a?: DatePoint;
  /** End of a range (`between`, `span`). */
  b?: DatePoint;
  /** The original wording, kept when it can't be fully read as a date. */
  text?: string;
}

/** Points a fact at the document that supports it. */
export interface Citation {
  docId: ID;
  /** Page, entry, line or film number. */
  page?: string;
  /** The words in the record that support the fact. */
  quote?: string;
  /** GEDCOM QUAY: 0 unreliable, 1 questionable, 2 secondary, 3 direct and primary. */
  quality?: 0 | 1 | 2 | 3;
}

export type NameKind = 'birth' | 'married' | 'aka' | 'immigrant' | 'religious' | 'other';

export interface PersonName {
  given?: string;
  surname?: string;
  prefix?: string;
  suffix?: string;
  nick?: string;
  kind?: NameKind;
  unsure?: boolean;
  cites?: Citation[];
}

export type EventType =
  | 'birth' | 'christening' | 'baptism' | 'confirmation' | 'communion' | 'adoption'
  | 'education' | 'graduation' | 'occupation' | 'residence' | 'census'
  | 'emigration' | 'immigration' | 'naturalization' | 'military' | 'religion' | 'property'
  | 'retirement' | 'will' | 'probate' | 'death' | 'burial' | 'cremation'
  | 'engagement' | 'banns' | 'license' | 'marriage' | 'separation' | 'divorce' | 'annulment'
  | 'other';

export interface LifeEvent {
  id: ID;
  type: EventType;
  /** Names the event when `type` is `other`. */
  label?: string;
  date?: DateValue;
  placeId?: ID;
  /** What happened: the occupation, the school, the ship. */
  detail?: string;
  note?: string;
  unsure?: boolean;
  cites?: Citation[];
}

export interface Note {
  id: ID;
  text: string;
  at: string;
}

export interface Person {
  id: ID;
  /** The first name is the one the family uses. A birth name can sit anywhere in the list. */
  names: PersonName[];
  sex: Sex;
  living?: 'yes' | 'no';
  events: LifeEvent[];
  notes?: Note[];
  /** Sources for the person as a whole rather than one fact. */
  cites?: Citation[];
  /** The document whose first picture is used as the portrait. */
  portrait?: ID;
  /** Identifiers from other systems, such as a FamilySearch id. */
  refs?: { type: string; value: string }[];
  /** GEDCOM lines this app has no field for, kept so an export doesn't lose them. */
  raw?: string[];
  at?: string;
}

export type ChildKind = 'birth' | 'adopted' | 'foster' | 'step';

export interface ChildLink {
  id: ID;
  /** Relation to each partner, keyed by partner id. Missing means by birth or not stated. */
  kinds?: Record<ID, ChildKind>;
  /** Partners whose link to this child still needs proof. */
  unsure?: ID[];
  cites?: Citation[];
}

export interface Family {
  id: ID;
  partners: ID[];
  children: ChildLink[];
  events: LifeEvent[];
  notes?: Note[];
  cites?: Citation[];
  raw?: string[];
  at?: string;
}

export interface Place {
  id: ID;
  /** As written in the record: "Strakonice, Bohemia, Austria". */
  name: string;
  lat?: number;
  lon?: number;
  /** How the coordinates were found. */
  via?: 'index' | 'region' | 'pin' | 'import';
  /** The modern place the coordinates belong to, when it differs from the name. */
  now?: string;
  /** Several places share the name and this one was picked for being the largest. */
  guess?: boolean;
  at?: string;
}

export type DocKind =
  | 'birth' | 'baptism' | 'marriage' | 'death' | 'burial' | 'church' | 'census' | 'immigration'
  | 'military' | 'newspaper' | 'obituary' | 'letter' | 'photo' | 'land' | 'will' | 'school'
  | 'book' | 'website' | 'interview' | 'other';

export interface DocFile {
  /** Key of the stored original. */
  key: string;
  /** Key of a small preview picture. */
  thumb?: string;
  name: string;
  type: string;
  size: number;
  w?: number;
  h?: number;
  pages?: number;
}

/** Something Claude read in a document. It stays a suggestion until someone accepts it. */
export interface Finding {
  id: ID;
  person: string;
  /** "named" is for someone a record mentions without any fact of their own, such as a child's mother. */
  type: EventType | 'named';
  label?: string;
  date?: string;
  place?: string;
  detail?: string;
  relation?: string;
  quote?: string;
  sure: boolean;
  /** Which page of the document it's on, when there is more than one. */
  page?: number;
  /** Set once someone has dealt with it. */
  done?: 'added' | 'skipped';
  personId?: ID;
}

/** A scan, photo, book, website or interview: anything a fact can cite. */
export interface Doc {
  id: ID;
  title: string;
  kind: DocKind;
  files: DocFile[];
  people: ID[];
  date?: DateValue;
  placeId?: ID;
  author?: string;
  publication?: string;
  repository?: string;
  url?: string;
  note?: string;
  findings?: Finding[];
  /** File names an imported GEDCOM mentions that haven't been added yet. */
  missing?: string[];
  refs?: { type: string; value: string }[];
  raw?: string[];
  added: string;
  at?: string;
}

/** The words on one page of one file. */
export interface PageText {
  /** From `textId`, so a page has one row however often it's read. */
  id: ID;
  docId: ID;
  /** Which file, counting from 0. */
  file: number;
  /** Which page of that file, counting from 1. */
  page: number;
  language?: string;
  script?: string;
  original: string;
  english?: string;
  /** Words the reader couldn't make out. */
  doubts?: string;
  by: 'claude' | 'ocr' | 'pdf' | 'you' | 'import';
  at: string;
}

export interface Story {
  id: ID;
  title: string;
  text: string;
  people: ID[];
  date?: DateValue;
  placeId?: ID;
  teller?: string;
  added: string;
  at?: string;
}

/** Something the family still wants to find out or confirm. */
export interface Question {
  id: ID;
  text: string;
  why?: string;
  people: ID[];
  answer?: string;
  done?: boolean;
  added: string;
  at?: string;
}

/** A life story written from the facts on a profile. */
export interface Narrative {
  /** Same id as the person. */
  id: ID;
  text: string;
  by: 'claude' | 'you';
  /** Fingerprint of the facts it was written from, to notice when they change. */
  basis: string;
  at: string;
}

/** A point on the way someone took. Only the named ones are labelled on the map. */
export interface RoadStop {
  lat: number;
  lon: number;
  name?: string;
}
/** A few sentences that are on screen together. Words between asterisks are in italics. */
export interface SagaBeat {
  text: string;
  /** Part of a scan to show with them: x, y, width and height as fractions of the picture. */
  scan?: { doc: ID; file?: number; box?: [x: number, y: number, w: number, h: number] };
  /** Something for the picture to do. What there is depends on the picture. */
  show?: string;
  /** Names for what it shows, in the order of the chapters they belong to. */
  marks?: string[];
}
export interface SagaScene {
  /** Which picture goes with it, from `story/art`. */
  art: string;
  mood?: string;
  flip?: boolean;
  when?: string;
  where?: string;
  /** For a map: the ways to draw. Without any, it draws those of every chapter. */
  roads?: { line?: number; stops: RoadStop[] }[];
  beats: SagaBeat[];
}
export interface SagaPart {
  id: ID;
  title: string;
  /** Whose chapter it is. */
  of?: string;
  /** The grandparent line it follows, 0 to 3, for its colour. */
  line?: number;
  road?: RoadStop[];
  scenes: SagaScene[];
  /** What the chapter rests on, and where the teller filled in. */
  records?: { text: string; person?: ID; doc?: ID }[];
  history?: { text: string; url?: string }[];
  imagined?: string[];
}
/** The family's story from beginning to end, in chapters of pictures and words. */
export interface Saga {
  id: ID;
  title: string;
  about?: string;
  note?: string;
  parts: SagaPart[];
  added: string;
  at?: string;
}

export interface Meta {
  id: 'tree';
  title: string;
  /** The person the tree starts from. */
  rootId?: ID;
  /** Puts that person's parents in the middle side by side, and words every relation from them. */
  start?: 'parents';
  /** The app only shows this tree, to its owner too. Changes are made straight in its database. */
  locked?: boolean;
  schema: 1;
}

export interface Tree {
  meta: { tree: Meta };
  people: Record<ID, Person>;
  families: Record<ID, Family>;
  places: Record<ID, Place>;
  docs: Record<ID, Doc>;
  texts: Record<ID, PageText>;
  stories: Record<ID, Story>;
  questions: Record<ID, Question>;
  narratives: Record<ID, Narrative>;
  sagas: Record<ID, Saga>;
}

export type Table = keyof Tree;
export const TABLES: Table[] = [
  'meta', 'people', 'families', 'places', 'docs', 'texts', 'stories', 'questions', 'narratives', 'sagas',
];

export function emptyTree(title = 'Family tree'): Tree {
  return {
    meta: { tree: { id: 'tree', title, schema: 1 } },
    people: {}, families: {}, places: {}, docs: {}, texts: {}, stories: {}, questions: {}, narratives: {}, sagas: {},
  };
}

/** Ids are random, so two devices can add people at the same time without clashing. */
export function newId(prefix: string): ID {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let out = prefix;
  for (const b of bytes) out += (b % 36).toString(36);
  return out;
}

export const textId = (docId: ID, file: number, page: number): ID => `${docId}x${file}x${page}`;

export const nowIso = (): string => new Date().toISOString();
