import type { Person, PersonName } from './types';

const EXTRA: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ı: 'i' };

/** Lower case without accents, so "Dvořák" is found by typing "dvorak". */
export const fold = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[ßæœøđðþłı]/g, (c) => EXTRA[c]);

export const words = (s: string): string[] => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Names that often stand for the same person across records. Includes the English names that
 * Czech, German and Finnish immigrants commonly took, since those are what census takers wrote.
 */
const SAME = [
  'albert al bert vojtech adalbert', 'alexander alex aleck sasha', 'alfred al fred', 'andrew andy andreas ondrej antti',
  'ann anna anne annie nancy hannah', 'anthony anton antonin tony', 'arthur art', 'barbara barbora babette barb',
  'benjamin ben bennie', 'carl karl charles charlie chuck karel kalle', 'caroline carolyn carol carrie karoline karolina lyn',
  'catherine katherine kathryn kate katie kathy katerina katharina kaisa', 'christian chris christoph', 'christine christina tina kristina',
  'daniel dan danny', 'david dave', 'donald don', 'dorothy dorothea dora dot dottie', 'edward ed eddie ned eduard',
  'eleanor eleonora ellen nell nellie elena helen helena', 'elizabeth eliza liz lizzie beth betty bess elisabeth alzbeta elsa elsie liisa',
  'emma em emily', 'eugene gene evzen', 'francis frank franz frantisek francois', 'frances fanny frantiska franziska',
  'frederick fred friedrich fritz bedrich', 'george jorg georg jiri jerry yrjo', 'gerald jerry gerry', 'gertrude gertie trudy gertrud',
  'gustav gus august augustus kustaa', 'harold harry hal', 'henry hank harry heinrich jindrich heikki', 'herman hermann',
  'jacob jakob jakub jake', 'james jim jimmy jamie', 'jane janet jean johana johanna joanna jennie jenny', 'john jack johnny johann johannes jan hans juhani juho',
  'joseph joe josef', 'josephine josie josefa josefina', 'judith judy', 'karen karin kari caren', 'kenneth ken kenny', 'lawrence larry laurence lars lauri lorenz vavrinec',
  'leonard len lenny leonhard', 'louis lewis ludwig ludvik', 'louise louisa lou luise', 'margaret maggie meg peggy marge greta margareta marketa margit',
  'martha marta patty', 'martin marty', 'mary marie maria molly polly mamie mae may', 'matthew matt matej matthias matias matyas', 'michael mike michal',
  'nicholas nick nikolaus mikulas', 'patricia pat patty patsy tricia', 'paul pavel', 'peter pete petr', 'philip phillip phil philipp filip',
  'raymond ray', 'richard dick rick rich', 'robert bob bobby rob bert', 'ronald ron ronnie', 'rose rosalie rosa ruzena', 'rudolph rudolf rudy',
  'samuel sam', 'sarah sally sadie sara', 'shirley shirl', 'stephen steve steven stefan stepan', 'susan sue susie susanna zuzana', 'theodore ted teddy theo theodor bohdan',
  'theresa teresa terry tess terezie', 'thomas tom tommy tomas', 'virgil virgie virge', 'walter walt wally', 'wenceslaus vaclav wenzel wesley james',
  'william bill billy will willie wilhelm vilem vilho',
];
const GROUPS = new Map<string, Set<number>>();
SAME.forEach((line, i) => {
  for (const w of line.split(' ')) (GROUPS.get(w) ?? GROUPS.set(w, new Set()).get(w)!).add(i);
});

/** True for "Larry" and "Lawrence", "Frantisek" and "Frank", or an initial and its name. */
export function givenNamesMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length === 1 || b.length === 1) return a[0] === b[0];
  const ga = GROUPS.get(a), gb = GROUPS.get(b);
  return !!ga && !!gb && [...ga].some((g) => gb.has(g));
}

const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

export const fullName = (n: PersonName | undefined): string =>
  n ? join(n.prefix, n.given, n.surname, n.suffix) : '';

/** The name the family uses. */
export const displayName = (p: Person | undefined): string => fullName(p?.names[0]) || 'Name not known';

export const givenName = (p: Person | undefined): string => p?.names[0]?.given?.trim() ?? '';

/** First given name only, or whatever name there is. */
export const firstName = (p: Person | undefined): string =>
  givenName(p).split(/\s+/)[0] || p?.names[0]?.nick || p?.names[0]?.surname || 'this person';

/** The birth name, when it is recorded and differs from the name the family uses. */
export function birthName(p: Person): PersonName | undefined {
  const birth = p.names.find((n) => n.kind === 'birth');
  if (!birth?.surname) return undefined;
  return fold(birth.surname) === fold(p.names[0]?.surname ?? '') ? undefined : birth;
}

export const surnames = (p: Person): string[] =>
  [...new Set(p.names.map((n) => n.surname?.trim()).filter((s): s is string => !!s))];

export function initials(p: Person | undefined): string {
  const n = p?.names[0];
  const a = n?.given?.trim()[0] ?? '';
  const b = n?.surname?.trim()[0] ?? '';
  return (a + b).toUpperCase() || '?';
}

/** Splits a typed name. The last word is the surname unless slashes mark it, as in GEDCOM. */
export function parseName(input: string): PersonName {
  const s = input.trim().replace(/\s+/g, ' ');
  const slash = s.match(/^(.*?)\s*\/([^/]*)\/\s*(.*)$/);
  if (slash) {
    const out: PersonName = {};
    if (slash[1].trim()) out.given = slash[1].trim();
    if (slash[2].trim()) out.surname = slash[2].trim();
    if (slash[3].trim()) out.suffix = slash[3].trim();
    return out;
  }
  const parts = s.split(' ');
  let suffix: string | undefined;
  if (parts.length > 2 && /^(jr|sr|ii|iii|iv|v)\.?$/i.test(parts[parts.length - 1])) suffix = parts.pop()!;
  if (parts.length < 2) return { given: s || undefined };
  // Particles belong to the surname: van der Berg, von Trapp, de la Cruz.
  let cut = parts.length - 1;
  while (cut > 1 && /^(van|von|der|den|de|del|della|di|da|la|le|du|zu|zum|ter|af|av|st\.?)$/i.test(parts[cut - 1])) cut--;
  return { given: parts.slice(0, cut).join(' '), surname: parts.slice(cut).join(' '), ...(suffix && { suffix }) };
}
