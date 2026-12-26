import type { DocKind, EventType, LifeEvent } from './types';

interface EventInfo {
  label: string;
  /** GEDCOM tag for a person, or for a couple when `family` is set. */
  tag: string;
  family?: boolean;
  /** Order for events that share a date or have none. */
  rank: number;
  /** Asks for a value such as an occupation instead of a free description. */
  detail?: string;
}

export const EVENTS: Record<EventType, EventInfo> = {
  birth: { label: 'Birth', tag: 'BIRT', rank: 0 },
  christening: { label: 'Christening', tag: 'CHR', rank: 1 },
  baptism: { label: 'Baptism', tag: 'BAPM', rank: 1 },
  adoption: { label: 'Adoption', tag: 'ADOP', rank: 2 },
  communion: { label: 'First communion', tag: 'FCOM', rank: 3 },
  confirmation: { label: 'Confirmation', tag: 'CONF', rank: 4 },
  education: { label: 'Education', tag: 'EDUC', rank: 5, detail: 'School or field of study' },
  graduation: { label: 'Graduation', tag: 'GRAD', rank: 6, detail: 'School or degree' },
  emigration: { label: 'Emigration', tag: 'EMIG', rank: 7, detail: 'Ship, port or reason' },
  immigration: { label: 'Immigration', tag: 'IMMI', rank: 8, detail: 'Ship or port of arrival' },
  naturalization: { label: 'Naturalization', tag: 'NATU', rank: 9, detail: 'Court' },
  military: { label: 'Military service', tag: '_MILT', rank: 10, detail: 'Unit, rank or war' },
  occupation: { label: 'Occupation', tag: 'OCCU', rank: 11, detail: 'Occupation' },
  engagement: { label: 'Engagement', tag: 'ENGA', family: true, rank: 12 },
  banns: { label: 'Marriage banns', tag: 'MARB', family: true, rank: 13 },
  license: { label: 'Marriage license', tag: 'MARL', family: true, rank: 14 },
  marriage: { label: 'Marriage', tag: 'MARR', family: true, rank: 15 },
  residence: { label: 'Residence', tag: 'RESI', rank: 16, detail: 'Address or household' },
  census: { label: 'Census', tag: 'CENS', rank: 17, detail: 'Household or line' },
  religion: { label: 'Religion', tag: 'RELI', rank: 18, detail: 'Church or faith' },
  property: { label: 'Property', tag: 'PROP', rank: 19, detail: 'Land or possessions' },
  separation: { label: 'Separation', tag: 'EVEN', family: true, rank: 20 },
  divorce: { label: 'Divorce', tag: 'DIV', family: true, rank: 21 },
  annulment: { label: 'Annulment', tag: 'ANUL', family: true, rank: 21 },
  retirement: { label: 'Retirement', tag: 'RETI', rank: 22 },
  other: { label: 'Event', tag: 'EVEN', rank: 23, detail: 'What happened' },
  will: { label: 'Will', tag: 'WILL', rank: 24 },
  death: { label: 'Death', tag: 'DEAT', rank: 25, detail: 'Cause' },
  burial: { label: 'Burial', tag: 'BURI', rank: 26, detail: 'Cemetery' },
  cremation: { label: 'Cremation', tag: 'CREM', rank: 26 },
  probate: { label: 'Probate', tag: 'PROB', rank: 27 },
};

export const PERSON_EVENTS = (Object.keys(EVENTS) as EventType[]).filter((t) => !EVENTS[t].family);
export const FAMILY_EVENTS = (Object.keys(EVENTS) as EventType[]).filter((t) => EVENTS[t].family);

export const eventLabel = (e: Pick<LifeEvent, 'type' | 'label'>): string =>
  (e.type === 'other' && e.label) || EVENTS[e.type]?.label || 'Event';

export const DOC_KINDS: Record<DocKind, string> = {
  birth: 'Birth record',
  baptism: 'Baptism record',
  marriage: 'Marriage record',
  death: 'Death record',
  burial: 'Burial or grave',
  church: 'Church book',
  census: 'Census',
  immigration: 'Immigration',
  military: 'Military',
  newspaper: 'Newspaper',
  obituary: 'Obituary',
  letter: 'Letter',
  photo: 'Photo',
  land: 'Land or property',
  will: 'Will or probate',
  school: 'School',
  book: 'Book',
  website: 'Website or database',
  interview: 'Interview or memory',
  other: 'Other',
};

const KIND_HINTS: [RegExp, DocKind][] = [
  [/obituar|nachruf|parte\b/i, 'obituary'],
  [/census|sčítání|scitani|volksz(ä|ae)hlung|henkikirj/i, 'census'],
  [/baptis|christening|taufe|tauf|křest|krest|kaste/i, 'baptism'],
  [/marriage|wedding|trauung|heirat|oddan|vihit/i, 'marriage'],
  [/death|sterbe|úmrt|umrt|kuol/i, 'death'],
  [/burial|grave|cemeter|headstone|hautau/i, 'burial'],
  [/birth|geburt|narozen|syntym/i, 'birth'],
  [/passenger|immigra|emigra|naturali[sz]|ship|manifest|passport/i, 'immigration'],
  [/draft|military|army|navy|regiment|enlist|discharge|pension/i, 'military'],
  [/parish|church|kirchenbuch|matrik/i, 'church'],
  [/newspaper|gazette|clipping|times|herald|tribune/i, 'newspaper'],
  [/letter|postcard|brief\b/i, 'letter'],
  [/\b(?:deeds?|lands?|homestead|plats?)\b/i, 'land'],
  [/\bwill\b|probate|testament/i, 'will'],
  [/school|yearbook|diploma|college|university/i, 'school'],
  [/find a ?grave|ancestry|familysearch|myheritage|https?:/i, 'website'],
  [/interview|oral history|recollection|memoir/i, 'interview'],
  [/photo|portrait|img_|dsc_?\d|snapshot/i, 'photo'],
];

/** A best guess from a title or file name. Whoever adds the document can change it. */
export function guessDocKind(name: string): DocKind {
  return KIND_HINTS.find(([re]) => re.test(name))?.[1] ?? 'other';
}
