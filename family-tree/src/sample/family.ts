import { parseDate } from '../model/dates';
import { emptyTree, textId, type Citation, type DateValue, type Doc, type Family, type ID, type LifeEvent, type Person, type Tree } from '../model/types';
import { sampleSaga } from './saga';
import { drawPage, type Page } from './scans';
import { seeded } from './seeded';

/**
 * A made-up family of about 1,500 people, to show what a long-researched tree looks like. Every
 * person, date and record is invented. The places and the paths between them are real: Welsh miners
 * in Scranton, Azorean mill hands in Fall River, Québécois in Lowell, Norwegians in Decorah.
 *
 * People are numbered the way genealogists do: 1 is the start, 2n the father of n, 2n + 1 the mother.
 */

type Side = 0 | 1 | 2 | 3;

const PLACES: Record<string, [name: string, lat: number, lon: number]> = {
  llanidloes: ['Llanidloes, Montgomeryshire, Wales', 52.45, -3.54], newtown: ['Newtown, Montgomeryshire, Wales', 52.52, -3.3],
  llanbrynmair: ['Llanbrynmair, Montgomeryshire, Wales', 52.61, -3.63], machynlleth: ['Machynlleth, Montgomeryshire, Wales', 52.59, -3.85],
  trefeglwys: ['Trefeglwys, Montgomeryshire, Wales', 52.5, -3.52], carno: ['Carno, Montgomeryshire, Wales', 52.56, -3.54],
  scranton: ['Scranton, Lackawanna County, Pennsylvania', 41.41, -75.66], carbondale: ['Carbondale, Lackawanna County, Pennsylvania', 41.57, -75.5],
  ribeira: ['Ribeira Grande, São Miguel, Azores', 37.82, -25.52], nordeste: ['Nordeste, São Miguel, Azores', 37.83, -25.15], povoacao: ['Povoação, São Miguel, Azores', 37.75, -25.25],
  vilafranca: ['Vila Franca do Campo, São Miguel, Azores', 37.72, -25.43], rabo: ['Rabo de Peixe, São Miguel, Azores', 37.81, -25.58], maia: ['Maia, São Miguel, Azores', 37.83, -25.39],
  fallriver: ['Fall River, Bristol County, Massachusetts', 41.7, -71.16], newbedford: ['New Bedford, Bristol County, Massachusetts', 41.64, -70.93],
  famille: ["Sainte-Famille, Île d'Orléans, Québec", 46.97, -70.96], jean: ["Saint-Jean, Île d'Orléans, Québec", 46.92, -70.9],
  laurent: ["Saint-Laurent, Île d'Orléans, Québec", 46.86, -71.01], pierre: ["Saint-Pierre, Île d'Orléans, Québec", 46.88, -71.07],
  richer: ['Château-Richer, Québec', 46.96, -71.03], beaupre: ['Beaupré, Québec', 47.04, -70.9], beauport: ['Beauport, Québec', 46.86, -71.19], quebec: ['Québec, Québec', 46.81, -71.21],
  tourouvre: ['Tourouvre, Perche, France', 48.59, 0.65], mortagne: ['Mortagne-au-Perche, Perche, France', 48.52, 0.55], rouen: ['Rouen, Normandy, France', 49.44, 1.1],
  dieppe: ['Dieppe, Normandy, France', 49.92, 1.08], rochelle: ['La Rochelle, Aunis, France', 46.16, -1.15],
  lowell: ['Lowell, Middlesex County, Massachusetts', 42.63, -71.32], worcester: ['Worcester, Worcester County, Massachusetts', 42.26, -71.8], boston: ['Boston, Suffolk County, Massachusetts', 42.36, -71.06],
  seljord: ['Seljord, Telemark, Norway', 59.48, 8.63], kviteseid: ['Kviteseid, Telemark, Norway', 59.4, 8.49], bo: ['Bø, Telemark, Norway', 59.41, 9.07],
  hjartdal: ['Hjartdal, Telemark, Norway', 59.6, 8.73], vinje: ['Vinje, Telemark, Norway', 59.57, 7.99], tinn: ['Tinn, Telemark, Norway', 59.98, 8.73],
  decorah: ['Decorah, Winneshiek County, Iowa', 43.3, -91.79],
};

interface Land {
  old: string[];
  young: string[];
  /** The generation that emigrated. */
  moved: number;
  /** How far back each great-grandparent's branch is known. */
  reach: number[];
  surnames: string[];
  men: [until: number, names: string[]][];
  women: [until: number, names: string[]][];
  work: string[];
  newWork: string[];
  register: ID;
}
const w = (s: string) => s.split(' ').map((x) => x.replace(/_/g, ' '));
const LANDS: Record<Side, Land> = {
  0: {
    old: w('llanidloes newtown llanbrynmair trefeglwys carno machynlleth'), young: w('scranton scranton scranton carbondale'), moved: 5, reach: [8, 7, 6, 5, 7, 6, 5, 6], register: 'docwales',
    surnames: w('Jones Evans Davies Williams Hughes Morgan Owen Roberts Rees Humphreys Jerman Breese Wigley Bebb Lloyd Hamer'),
    men: [[1880, w('Evan David John Thomas Richard Edward William Owen Hugh Humphrey Rees Griffith')], [9999, w('William John Harold Arthur Thomas Walter Gwilym Robert')]],
    women: [[1880, w('Mary Elizabeth Jane Ann Margaret Sarah Catherine Gwen Elinor Martha Hannah')], [9999, w('Gladys Margaret Ruth Edith Mildred Anna Ellen')]],
    work: w('Flannel_weaver Farmer Lead_miner Farm_laborer Shoemaker Carrier'), newWork: w('Coal_miner Coal_miner Mine_foreman Railroad_clerk'),
  },
  1: {
    old: w('ribeira ribeira nordeste povoacao vilafranca rabo maia'), young: w('fallriver fallriver fallriver newbedford'), moved: 4, reach: [10, 7, 9, 8, 6, 9, 7, 5], register: 'docazores',
    surnames: w('Pacheco Cabral Arruda Raposo Tavares Furtado Botelho Rebelo Amaral Sousa Moniz Carreiro Pimentel Melo Correia Costa Resendes Ferreira'),
    men: [[1890, w('Manuel José João António Francisco Jacinto Mariano Miguel Pedro Domingos')], [9999, w('Joseph Manuel John Frank Anthony Louis Edward')]],
    women: [[1890, w('Maria Rosa Ana Isabel Francisca Jacinta Mariana Teresa Bárbara Antónia')], [9999, w('Mary Rose Evelyn Alice Dolores Hilda Beatrice')]],
    work: w('Laborer Farmer Fisherman Tenant_farmer Stonemason Cartman'), newWork: w('Weaver Mill_hand Loom_fixer Grocer'),
  },
  2: {
    old: w('famille famille jean laurent pierre richer beaupre beauport'), young: w('lowell lowell lowell worcester'), moved: 4, reach: [12, 11, 12, 10, 12, 11, 12, 9], register: 'docquebec',
    surnames: w('Blouin Asselin Drouin Létourneau Gagnon Turcotte Plante Pouliot Ferland Godbout Leclerc Noël Roberge Gosselin Dion Paradis Vaillancourt Morency Pepin Fortier Coulombe Émond Prémont Audet Labbé Cloutier Côté Simard Bélanger Fournier Lessard Giguère Racine Poulin Paré Boucher'),
    men: [[1690, w('Jean Pierre Jacques François Louis Charles Nicolas Étienne Michel Antoine Gabriel René Guillaume Mathurin Noël Robert')], [1780, w('Joseph Jean-Baptiste Pierre François Louis Charles Ignace Augustin Basile Gabriel Étienne Laurent Jacques')], [1880, w('François-Xavier Olivier Prudent Édouard Narcisse Télesphore Ferdinand Damase Cyprien Joseph Louis Honoré')], [9999, w('Arthur Wilfrid Napoléon Omer Ernest Albert Henri Léo Roland')]],
    women: [[1690, w('Marie Jeanne Catherine Marguerite Françoise Anne Madeleine Louise Barbe Élisabeth Jacqueline Perrine')], [1780, w('Marie-Anne Marie-Josephte Geneviève Thérèse Marguerite Angélique Charlotte Agathe Cécile Madeleine Brigitte Véronique')], [1880, w('Marie-Louise Josephte Émilie Adélaïde Philomène Zoé Euphrosine Marcelline Célina Delphine Angèle Julie')], [9999, w('Albina Eugénie Rosanna Alma Blanche Yvonne Irène Thérèse Cécile')]],
    work: w('Farmer Farmer Farmer Carpenter Blacksmith Miller Boatman Cooper Stonemason'), newWork: w('Mill_hand Loom_fixer Carder Carpenter'),
  },
  3: {
    old: w('seljord seljord kviteseid bo hjartdal vinje tinn'), young: w('decorah'), moved: 5, reach: [10, 9, 8, 9, 7, 9, 8, 6], register: 'docnorway',
    surnames: w('Bakken Lien Dalen Moen Nordgarden Tveiten Aase Kvaale Berge Groven Flatland Kilen Rui Sandland Midgarden Homme'),
    men: [[1865, w('Ole Tor Knut Aslak Gunnar Halvor Torstein Olav Bjørn Sveinung Kjetil Jon Nils Gjermund Eivind')], [9999, w('Oscar Carl Albert Selmer Henry Melvin Norman')]],
    women: [[1865, w('Ingebjørg Anne Gunhild Kari Margit Aslaug Tone Signe Birgit Liv Torbjørg Guro Jorunn Sigrid Ragnhild')], [9999, w('Clara Inga Selma Thea Agnes Borghild Hazel')]],
    work: w('Farmer Farmer Cotter Blacksmith Fiddler Schoolmaster'), newWork: w('Farmer Farmer Creamery_worker Carpenter'),
  },
};

interface Fixed {
  given: string;
  surname?: string;
  born: string;
  at: string;
  died?: string;
  work?: string;
}
/** The people the stories and records are about. */
const FIXED: Record<number, Fixed> = {
  1: { given: 'Nora Elise', surname: 'Pryce', born: '14 May 1986', at: 'boston', work: 'Librarian' },
  2: { given: 'David Thomas', surname: 'Pryce', born: '3 Sep 1955', at: 'scranton', work: 'Civil engineer' },
  3: { given: 'Claire Marie', surname: 'Gauthier', born: '21 Jan 1957', at: 'lowell', work: 'Nurse' },
  4: { given: 'Thomas Evan', surname: 'Pryce', born: '8 Mar 1926', at: 'scranton', died: '17 Nov 2004', work: 'Machinist' },
  5: { given: 'Mary Alice', surname: 'Medeiros', born: '30 Jun 1929', at: 'fallriver', died: '2 Feb 2011', work: 'Seamstress' },
  6: { given: 'Raymond Joseph', surname: 'Gauthier', born: '12 Oct 1928', at: 'lowell', died: '25 Aug 2009', work: 'High school teacher' },
  7: { given: 'Marian Ruth', surname: 'Haugen', born: '19 Apr 1931', at: 'decorah', died: '6 Dec 2019', work: 'Nurse' },
  8: { given: 'Evan John', surname: 'Pryce', born: '27 Jul 1897', at: 'scranton', died: '14 Apr 1968', work: 'Mine foreman' },
  10: { given: 'Joseph', surname: 'Medeiros', born: '6 Feb 1899', at: 'fallriver', died: '11 May 1974', work: 'Loom fixer' },
  12: { given: 'Omer', surname: 'Gauthier', born: '4 Nov 1897', at: 'lowell', died: '23 Jan 1965', work: 'Loom fixer' },
  14: { given: 'Oscar Norman', surname: 'Haugen', born: '16 Aug 1901', at: 'decorah', died: '9 Mar 1983', work: 'Farmer' },
  16: { given: 'John', surname: 'Pryce', born: '22 Jan 1871', at: 'scranton', died: '5 Dec 1939', work: 'Coal miner' },
  20: { given: 'Manuel', surname: 'de Medeiros', born: '11 Apr 1868', at: 'ribeira', died: '30 Sep 1941', work: 'Weaver' },
  21: { given: 'Maria da Glória', surname: 'Cabral', born: '2 Jul 1873', at: 'ribeira', died: '18 Mar 1952' },
  24: { given: 'Adélard', surname: 'Gauthier', born: '9 Aug 1866', at: 'famille', died: '28 Feb 1940', work: 'Mill hand' },
  28: { given: 'Knute', surname: 'Haugen', born: '3 Dec 1870', at: 'decorah', died: '12 Jun 1948', work: 'Farmer' },
  32: { given: 'Evan', surname: 'Pryce', born: '2 Oct 1839', at: 'llanidloes', died: '9 Feb 1911', work: 'Coal miner' },
  33: { given: 'Mary', surname: 'Jerman', born: '15 May 1843', at: 'trefeglwys', died: '21 Aug 1919' },
  40: { given: 'João', surname: 'de Medeiros', born: '1838', at: 'ribeira', died: '1903', work: 'Laborer' },
  41: { given: 'Maria da Conceição', born: '1843', surname: 'Pacheco', at: 'ribeira', died: '1911', work: 'Spinner' },
  48: { given: 'Magloire', surname: 'Gauthier', born: '17 Jun 1834', at: 'famille', died: '3 Apr 1902', work: 'Farmer' },
  56: { given: 'Ole', surname: 'Knutsen Haugen', born: '20 Mar 1841', at: 'seljord', died: '8 Nov 1915', work: 'Farmer' },
  57: { given: 'Gunhild', surname: 'Aslaksdatter Lien', born: '5 Sep 1845', at: 'seljord', died: '27 Jan 1926' },
  64: { given: 'Richard', surname: 'Pryce', born: 'about 1808', at: 'llanidloes', died: '1871', work: 'Flannel weaver' },
  80: { given: 'António', surname: 'de Medeiros', born: 'about 1806', at: 'ribeira', work: 'Laborer' },
  81: { given: 'Ana Jacinta', born: 'about 1811', at: 'ribeira' },
  82: { given: 'José', surname: 'Pacheco', born: 'about 1812', at: 'ribeira', work: 'Laborer' },
  83: { given: 'Francisca de Jesus', born: 'about 1817', at: 'ribeira' },
  96: { given: 'Olivier', surname: 'Gauthier', born: '2 Feb 1803', at: 'famille', died: '11 Oct 1877', work: 'Farmer' },
  112: { given: 'Knut', surname: 'Olsen Haugen', born: '1809', at: 'seljord', died: '1880', work: 'Farmer' },
  114: { given: 'Aslak', surname: 'Torsen Lien', born: '1812', at: 'seljord', died: '1889', work: 'Farmer' },
  115: { given: 'Anne', surname: 'Gunnarsdatter Kvaale', born: '1816', at: 'kviteseid', died: '1892' },
  192: { given: 'Joseph', surname: 'Gauthier', born: '29 Sep 1772', at: 'famille', died: '6 May 1840', work: 'Farmer' },
  384: { given: 'Jean-Baptiste', surname: 'Gauthier', born: '11 Mar 1742', at: 'famille', died: '19 Jul 1809', work: 'Farmer' },
  768: { given: 'Pierre', surname: 'Gauthier', born: '14 Dec 1709', at: 'famille', died: '1 Mar 1771', work: 'Farmer' },
  769: { given: 'Marie-Josephte', surname: 'Blouin', born: '23 Apr 1714', at: 'jean', died: '30 Nov 1783' },
  1536: { given: 'Jacques', surname: 'Gauthier', born: '8 Jul 1676', at: 'famille', died: '1744', work: 'Farmer' },
  3072: { given: 'Mathurin', surname: 'Gauthier', born: 'about 1641', at: 'tourouvre', died: '1709', work: 'Carpenter' },
  6144: { given: 'Noël', surname: 'Gauthier', born: 'about 1610', at: 'tourouvre', work: 'Carpenter' },
};
const SIBLINGS: Record<number, { given: string; born: string; at: string; sex: 'M' | 'F' }[]> = {
  1: [{ given: 'Daniel Raymond', born: '2 Oct 1989', at: 'boston', sex: 'M' }],
  28: [{ given: 'Anne', born: '18 Feb 1867', at: 'seljord', sex: 'F' }, { given: 'Ole Andreas', born: '7 Jul 1873', at: 'decorah', sex: 'M' }],
};

const MONTHS = w('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec');

interface Slot {
  n: number;
  gen: number;
  side: Side | undefined;
  person: Person;
  born: number;
  at: string;
  /** Where the family lived when this person was born. */
  fatherGiven?: string;
}

export function familyTree(): Tree {
  const tree = emptyTree('Sample family');
  const random = seeded(1986);
  const int = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));
  const chance = (p: number) => random() < p;
  const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];

  const place = (key: string): ID => {
    const id = `pl${key}`;
    const [name, lat, lon] = PLACES[key];
    tree.places[id] ??= { id, name, lat, lon, via: 'index' };
    return id;
  };
  const date = (text: string): DateValue => parseDate(text)!;
  const day = (y: number): DateValue => date(`${int(1, 28)} ${pick(MONTHS)} ${y}`);
  /** Older entries give less. */
  const when = (y: number, side: Side | undefined): DateValue => {
    const good = side === undefined ? 1 : { 0: y > 1837 ? 0.85 : y > 1790 ? 0.4 : 0.05, 1: y > 1700 ? 0.8 : 0.35, 2: y > 1660 ? 0.93 : 0.1, 3: y > 1780 ? 0.85 : 0.2 }[side];
    return random() < good ? day(y) : date(chance(0.5) ? `${y}` : `about ${Math.round(y / 5) * 5}`);
  };
  const events = new Map<Person, number>();
  const add = (p: Person, type: LifeEvent['type'], d: DateValue | undefined, at?: string, more: Partial<LifeEvent> = {}) => {
    const k = (events.get(p) ?? 0) + 1;
    events.set(p, k);
    p.events.push({ id: `${p.id}e${k}`, type, ...(d && { date: d }), ...(at && { placeId: place(at) }), ...more });
  };
  const source = (side: Side | undefined, at: string, y: number): { cites: Citation[] } | undefined => {
    if (side === undefined || !LANDS[side].old.includes(at) || y < 1666 || !chance(0.72)) return undefined;
    return { cites: [{ docId: LANDS[side].register, page: side === 0 ? `page ${int(3, 190)}` : `folio ${int(2, 240)}` }] };
  };
  const names = (side: Side, sex: 'M' | 'F', y: number): string[] => LANDS[side][sex === 'M' ? 'men' : 'women'].find(([until]) => y < until)![1];
  const given = (side: Side, sex: 'M' | 'F', y: number, not: string[] = []): string => {
    const list = names(side, sex, y).filter((x) => !not.includes(x));
    const one = pick(list);
    if (side === 1 && sex === 'F' && y < 1890 && chance(0.4)) return `${one} ${pick(['da Conceição', 'de Jesus', 'do Espírito Santo', 'da Glória'])}`;
    return one;
  };
  const patronym = (father: string, sex: 'M' | 'F') => `${father.replace(/e$/, '')}${/s$/.test(father) ? '' : 's'}${sex === 'M' ? 'en' : 'datter'}`;

  /** Where someone was born, given their child's birthplace. Most people stayed close to home. */
  const homeOf = (side: Side, gen: number, y: number, near: string): string => {
    const land = LANDS[side];
    if (gen < land.moved) return chance(0.75) && land.young.includes(near) ? near : pick(land.young);
    if (side === 2 && (y < 1648 || (y < 1668 && chance(0.55)) || PLACES[near][0].endsWith('France'))) {
      return PLACES[near][0].endsWith('France') && chance(0.8) ? near : pick(['tourouvre', 'mortagne', 'rouen', 'dieppe', 'rochelle']);
    }
    return chance(0.6) && land.old.includes(near) ? near : pick(land.old);
  };

  const build = (n: number, sex: 'M' | 'F', y: number, near: string, child?: Slot): Slot => {
    const gen = Math.floor(Math.log2(n));
    const side = gen >= 2 ? (((n >> (gen - 2)) - 4) as Side) : undefined;
    const fixed = FIXED[n];
    const born = fixed ? date(fixed.born).a!.y : y;
    const at = fixed?.at ?? homeOf(side!, gen, born, near);
    const person: Person = { id: `a${n}`, names: [], sex, events: [] };
    const slot: Slot = { n, gen, side, person, born, at };
    let surname = fixed?.surname, first = fixed?.given;
    if (!fixed) {
      const old = side === 3 && gen >= LANDS[3].moved;
      first = sex === 'M' && child?.fatherGiven ? child.fatherGiven : given(side!, sex, born);
      surname = (sex === 'M' && child?.person.names[0].surname?.split(' ').pop()) || pick(LANDS[side!].surnames);
      if (old) {
        slot.fatherGiven = pick(names(3, 'M', born - 30));
        surname = `${patronym(slot.fatherGiven, sex)} ${surname}`;
      }
    } else if (side === 3 && gen >= LANDS[3].moved) {
      const known = FIXED[2 * n]?.given;
      slot.fatherGiven = known ?? surname!.split(' ')[0].replace(/(s?datter|sen|en)$/, '').replace(/^Ol$/, 'Ole');
    }
    person.names.push({ given: first, ...(surname && { surname }) });
    if (gen <= 1) person.living = 'yes';
    add(person, 'birth', fixed ? date(fixed.born) : when(born, side), at, fixed && n !== 32 && n !== 384 ? undefined : source(side, at, born));
    if ((side === 1 || side === 2) && person.events[0].date?.a?.d && born < 1900 && chance(0.45)) {
      const { y: by, m, d } = person.events[0].date.a;
      if (d! < 27) add(person, 'baptism', { a: { y: by, m, d: d! + int(0, 2) } }, at, source(side, at, born));
    }
    tree.people[person.id] = person;
    return slot;
  };

  const root = build(1, 'F', 1986, 'boston');
  tree.meta.tree.rootId = root.person.id;
  const queue = [root];
  const couples: { family: Family; gen: number; side: Side; surname: string; first: number; last: number; at: string }[] = [];
  while (queue.length) {
    const me = queue.shift()!;
    const { n, gen, side } = me;
    const known = gen < 5 || 2 * n in FIXED || (gen < LANDS[side!].reach[(n >> (gen - 5)) & 7] && !chance(gen < 7 ? 0.02 : 0.07));
    if (!known || gen >= 12) continue;
    const surname = me.person.names[0].surname ?? '';

    // In old parishes cousins married, so some couples turn up twice in the chart.
    const again = side === 2 && gen >= 7 && me.person.sex === 'F' && !(n in FIXED) && chance(0.09)
      && couples.find((c) => c.gen === gen && c.side === side && Math.abs(c.first - me.born) < 9 && !c.family.children.some((k) => k.id === `a${n - 1}`) && c.family.children.length < 3);
    if (again) {
      me.person.names[0].surname = again.surname;
      again.family.children.push({ id: me.person.id });
      continue;
    }

    const idx = int(0, gen < 5 ? 2 : 4);
    const mumAge = Math.max(20 + Math.round(idx * 2.3), int(21, 36));
    const mum = build(2 * n + 1, 'F', me.born - mumAge, me.at, me);
    const dad = build(2 * n, 'M', mum.born - int(-3, 8), me.at, me);
    const firstChild = SIBLINGS[n] ? Math.min(me.born, ...SIBLINGS[n].map((s) => +s.born.slice(-4))) : Math.max(me.born - Math.round(idx * 2.3), mum.born + 19);
    const wed = firstChild - 1;
    const family: Family = { id: `f${n}`, partners: [dad.person.id, mum.person.id], children: [], events: [] };
    const land = side === undefined ? undefined : LANDS[side];
    const parentGen = gen + 1;
    const crossed = land && parentGen === land.moved ? Math.min(me.born - 1, Math.max(wed + 1, me.born - int(1, 4))) : undefined;
    const crossing = n === 28 ? 1869 : n === 16 ? 1869 : n === 10 ? 1891 : n === 12 ? 1887 : crossed;
    const french = (at: string) => PLACES[at][0].endsWith('France');
    const wedAt = land && crossing !== undefined ? (wed < crossing ? mum.at : land.young[0]) : gen === 0 ? 'boston' : french(mum.at) && !french(me.at) ? me.at : mum.at;
    family.events.push({ id: `${family.id}m`, type: 'marriage', date: when(wed, side), placeId: place(wedAt), ...source(side, wedAt, wed) });

    // Brothers and sisters, for the generations a family still remembers.
    const shared = surname || dad.person.names[0].surname!;
    const kids: { id: ID; born: number }[] = [{ id: me.person.id, born: me.born }];
    const taken = [me.person.names[0].given!.split(' ')[0]];
    const sib = (g: string, sex: 'M' | 'F', d: DateValue, at: string) => {
      const p: Person = { id: `s${n}x${kids.length}`, names: [{ given: g, surname: side === 3 && gen >= 5 ? `${patronym(dad.person.names[0].given!, sex)} ${shared.split(' ').pop()}` : shared }], sex, events: [] };
      const y = d.a!.y;
      add(p, 'birth', d, at);
      if (y < 1935) add(p, 'death', day(Math.min(2020, y + (chance(0.12) ? int(0, 9) : int(48, 92)))), at);
      else p.living = 'yes';
      tree.people[p.id] = p;
      kids.push({ id: p.id, born: y });
      taken.push(g.split(' ')[0]);
    };
    if (SIBLINGS[n]) for (const s of SIBLINGS[n]) sib(s.given, s.sex, date(s.born), s.at);
    else if (gen >= 1 && gen <= 6) {
      const total = int(gen < 3 ? 1 : 2, gen < 3 ? 3 : 7);
      for (let i = 0; i < total; i++) {
        const y = firstChild + Math.round(i * 2.3);
        if (Math.abs(y - me.born) < 2 || y > mum.born + 44) continue;
        const sex = chance(0.5) ? 'M' : 'F';
        const s = side ?? (n === 2 ? 0 : 2);
        const at = land && crossing !== undefined && y < crossing ? pick(land.old.slice(0, 2)) : me.at;
        sib(given(s, sex, y, taken), sex, day(y), at);
      }
    }
    family.children = kids.sort((a, b) => a.born - b.born).map((k) => ({ id: k.id }));
    if (n === 32) family.children[family.children.findIndex((c) => c.id === 'a32')].unsure = [dad.person.id];
    tree.families[family.id] = family;
    if (side !== undefined) couples.push({ family, gen, side, surname: dad.person.names[0].surname ?? '', first: me.born, last: me.born, at: me.at });
    const lastBirth = Math.max(...kids.map((k) => k.born));

    for (const p of [dad, mum]) {
      const f = FIXED[p.n];
      const male = p.person.sex === 'M';
      const l = p.side === undefined ? undefined : LANDS[p.side];
      const inFrance = french(p.at);
      const least = male ? lastBirth : lastBirth + 1;
      let died: DateValue | undefined;
      if (f) died = f.died ? date(f.died) : undefined;
      else if (p.gen >= 2 && chance(p.gen > 9 ? 0.6 : 0.94)) died = when(Math.max(least, Math.min(2018, p.born + int(44, 90))), p.side);
      const work = f?.work ?? (male && l && chance(0.8) ? pick(p.gen >= l.moved ? l.work : l.newWork) : undefined);
      const movedTo = inFrance && !french(me.at) ? Math.min(wed, Math.max(p.born + 16, int(1648, 1672))) : undefined;
      if (movedTo) add(p.person, 'immigration', date(`${chance(0.6) ? '' : 'about '}${movedTo}`), 'quebec', { detail: 'From La Rochelle' });
      if (l && p.gen === l.moved) {
        const y = crossing!;
        add(p.person, 'immigration', p.n === 57 || p.n === 56 ? date('1869') : date(`${y}`), l.young[0], { detail: { 0: 'By way of Liverpool and New York', 1: 'By way of Boston', 2: 'By train', 3: 'Nine weeks from Skien, by way of Quebec' }[p.side!] });
      }
      const settled = movedTo ?? (l && p.gen === l.moved ? crossing : undefined);
      if (work) add(p.person, 'occupation', p.born + 30 < 1650 ? undefined : date(`about ${Math.max(Math.round((p.born + 32) / 5) * 5, settled ? settled + 2 : 0)}`), l && p.gen <= l.moved ? l.young[0] : me.at, { detail: work });
      if (l && p.gen <= l.moved && p.gen >= 2) {
        for (const y of [1880, 1900, 1920, 1940]) if (y > p.born + 21 && y < Math.min(p.born + 62, died?.a?.y ?? 9999) && (p.gen < l.moved || y > crossing!)) add(p.person, 'residence', date(`${y}`), p.gen < l.moved ? me.at : l.young[0]);
      }
      if (!died || p.gen < 2) continue;
      const diedAt = l && p.gen <= l.moved ? l.young[0] : movedTo ? me.at : p.gen > (l?.moved ?? 99) && p.side === 2 && inFrance ? p.at : me.at;
      const where = l && p.gen > l.moved && l.young.includes(diedAt) ? p.at : diedAt;
      add(p.person, 'death', died, where, source(p.side, where, died.a!.y));
      if (chance(0.3) && died.a?.d && died.a.d < 26) add(p.person, 'burial', { a: { ...died.a, d: died.a.d + int(1, 3) } }, where);
    }
    queue.push(dad, mum);
  }
  finish(tree, place, date);
  return tree;
}

const added = '2026-01-10T12:00:00.000Z';

/** Adds the records, stories, notes and open questions. */
function finish(tree: Tree, place: (key: string) => ID, date: (s: string) => DateValue): void {
  const saga = sampleSaga(added);
  tree.sagas[saga.id] = saga;
  const doc = (d: Omit<Doc, 'files' | 'added'> & Partial<Doc>) => void (tree.docs[d.id] = { files: [], added, ...d });
  doc({ id: 'docwales', title: 'Llanidloes and Trefeglwys parish registers, 1790–1868', kind: 'church', people: [], placeId: place('llanidloes'), note: 'A made-up source, cited here to show how one works without a scan.' });
  doc({ id: 'docazores', title: 'Ribeira Grande baptisms, marriages and burials, 1690–1895', kind: 'church', people: [], placeId: place('ribeira') });
  doc({ id: 'docquebec', title: 'Sainte-Famille parish registers, 1666–1890', kind: 'church', people: [], placeId: place('famille') });
  doc({ id: 'docnorway', title: 'Seljord church books, 1744–1870', kind: 'church', people: [], placeId: place('seljord') });

  const event = (person: string, type: LifeEvent['type']) => tree.people[person].events.find((e) => e.type === type)!;
  const cite = (e: LifeEvent | undefined, c: Citation) => {
    if (e) e.cites = [c, ...(e.cites ?? []).filter((x) => x.docId !== c.docId)];
  };

  doc({ id: 'docjean', title: 'Baptism of Jean-Baptiste Gauthier', kind: 'baptism', date: date('12 Mar 1742'), placeId: place('famille'), people: ['a384', 'a768', 'a769'] });
  text('docjean', 'French', 'Handwritten', JEAN.lines.join('\n'), `In the margin: Baptism of Jean Baptiste Gauthier.

In the year one thousand seven hundred forty-two, on the twelfth day of March, I the undersigned priest, curé of this parish, baptized Jean Baptiste, born yesterday, son of Pierre Gauthier, farmer of this parish, and of Marie Josephte Blouin his wife. The godfather was Joseph Blouin and the godmother Geneviève Gauthier, who, when asked as the ordinance requires, declared that they could not sign.

Dufresnay, priest`);
  tree.people.a384.events = tree.people.a384.events.filter((e) => e.type !== 'baptism');
  tree.people.a384.events.splice(1, 0, { id: 'a384b', type: 'baptism', date: date('12 Mar 1742'), placeId: place('famille'), cites: [{ docId: 'docjean', quote: 'le douzième jour du mois de Mars' }] });
  cite(event('a384', 'birth'), { docId: 'docjean', quote: "Jean Baptiste né d'hier" });

  doc({
    id: 'docgunhild', title: "Gunhild's letter home from Iowa", kind: 'letter', date: date('15 Aug 1869'), placeId: place('decorah'), author: 'Gunhild Aslaksdatter', people: ['a57', 'a56', 'a114', 'a115'],
    findings: [
      { id: 'find1', person: 'Gunhild', type: 'immigration', date: '12 July 1869', place: 'Decorah, Iowa', detail: 'Nine weeks on the way', quote: 'Vi kom hertil den 12te Juli efter ni Uger paa Reisen', sure: true },
      { id: 'find2', person: 'Ole', type: 'occupation', date: 'August 1869', place: 'Decorah, Iowa', detail: 'Harvest hand', relation: 'husband of Gunhild', quote: 'Ole har faaet Arbeide i Høstonnen hos en norsk Farmer', sure: true },
      { id: 'find3', person: 'Anne', type: 'immigration', date: '12 July 1869', place: 'Decorah, Iowa', relation: 'daughter of Gunhild', quote: 'vor lille Anne klarede sig godt', sure: false },
    ],
  });
  text('docgunhild', 'Norwegian', 'Handwritten', GUNHILD.lines.join('\n').replace('klarede sig godt', 'klarede sig godt [?]'), `Decorah, Iowa, 15 August 1869

Dear parents and brothers and sisters!

Now I will take up my pen and let you know that we are alive and in good health, which I hope is true of you too. We came here on the 12th of July after nine weeks on the way. The crossing from Skien to Quebec was long, and many were sick, but our little Anne came through it well [?], thank God.

Ole has found work in the harvest with a Norwegian farmer and earns a dollar and a half a day. The soil is flat and black, and there are no stones to clear. By spring we hope to buy forty acres.

Every Sunday we hear God's word in Norwegian, but I often long for the mountains and for all of you.

Greet everyone we know, and write soon.

Your devoted daughter
Gunhild`, 'The word after "klarede sig" is faint.');

  doc({ id: 'docmanuel', title: 'Baptism of Manuel, son of João de Medeiros', kind: 'baptism', date: date('19 Apr 1868'), placeId: place('ribeira'), people: ['a20', 'a40', 'a41'] });
  doc({ id: 'docevan', title: 'Obituary of Evan Pryce', kind: 'obituary', date: date('10 Feb 1911'), placeId: place('scranton'), people: ['a32', 'a33'] });
  text('docevan', 'English', 'Printed', [EVAN.heading, ...EVAN.lines].join('\n\n'));
  cite(event('a32', 'birth'), { docId: 'docevan', quote: 'born at Llanidloes, Montgomeryshire, Wales, on October 2, 1839' });
  cite(event('a32', 'death'), { docId: 'docevan', quote: 'died yesterday at his home' });
  cite(event('a32', 'immigration'), { docId: 'docevan', quote: 'came to this country with his wife in 1869' });

  function text(docId: ID, language: string, script: string, original: string, english?: string, doubts?: string) {
    const id = textId(docId, 0, 1);
    tree.texts[id] = { id, docId, file: 0, page: 1, language, script, original, ...(english && { english }), ...(doubts && { doubts }), by: 'claude', at: added };
  }

  const story = (id: ID, title: string, people: ID[], body: string, teller?: string, d?: string, at?: string) =>
    void (tree.stories[id] = { id, title, text: body, people, added, ...(teller && { teller }), ...(d && { date: date(d) }), ...(at && { placeId: place(at) }) });
  story('st1', 'Singing home from the mine', ['a32', 'a8', 'a4'], "Dad used to say you could tell the time by his great-grandfather. When the shift let out, the men from the chapel choir came up the hill still in harmony, and Evan's bass was the last thing you heard before supper.\n\nHe never lost the Welsh. He counted in it, prayed in it, and swore in it, in that order of volume.", 'Thomas Pryce', 'about 1905', 'scranton');
  story('st2', 'The painted trunk', ['a57', 'a28', 'a7'], "Gunhild's trunk is still in the family. It's painted with roses and has her initials and the year 1868 on the front, though they didn't leave until the next spring. She packed it for a year.\n\nThere is a scorch mark on the lid from the stove in their first house.", 'Marian Haugen Gauthier', '1869', 'seljord');
  story('st3', 'What Manuel kept', ['a20', 'a10', 'a5'], 'My grandfather worked the looms for forty years and hated every one of them. What he loved was the garden: kale, fava beans, and a fig tree he buried under leaves every winter so it would live. He said a man who had left the island had to keep something alive that remembered it.', 'Mary Alice Medeiros Pryce', undefined, 'fallriver');
  story('st4', 'Two languages at one table', ['a12', 'a6'], 'French at home, English at the mill, Latin on Sundays. My father answered in whichever language you started in, and lost his temper only in French.', 'Raymond Gauthier', 'about 1938', 'lowell');

  const ask = (id: ID, body: string, why: string, people: ID[], answer?: string) => void (tree.questions[id] = { id, text: body, why, people, added, ...(answer && { answer, done: true }) });
  ask('qu1', "Was Richard Pryce of Llanidloes Evan's father?", "There were two Richard Pryces in the parish. Evan's marriage entry should name his father.", ['a64', 'a32']);
  ask('qu2', 'Which ship did Manuel take in 1891?', 'Boston passenger lists from the Azores would show who he traveled with.', ['a20']);
  ask('qu3', 'What was the name of the Haugen farm in Seljord?', "Gunhild's letter doesn't say, but the church book might.", ['a56', 'a57'], 'Haugen itself. The church book lists Ole there in 1865.');

  tree.people.a32.notes = [{ id: 'no1', text: 'His marriage entry at Llanidloes, about 1866, is the next thing to order.', at: added }];
  tree.people.a4.events.splice(1, 0, { id: 'a4navy', type: 'military', date: date('from 1944 to 1946'), detail: 'US Navy' });
}

const JEAN: Page = {
  w: 1700, h: 1500, look: 'register', margin: ['Baptême', 'de Jean Baptiste', 'Gauthier'],
  lines: [
    "L'an mil sept cent quarante deux, le douzième jour du mois", 'de Mars, a été par moy prêtre soussigné, curé de cette', "paroisse, baptisé Jean Baptiste né d'hier, fils de Pierre",
    'Gauthier, habitant de cette paroisse, et de Marie Josephte', 'Blouin son épouse. Le parrain a été Joseph Blouin et la', 'marraine Geneviève Gauthier, qui ont déclaré ne savoir signer,', "de ce enquis suivant l'ordonnance.", '', 'Dufresnay, prêtre',
  ],
};
const MANUEL: Page = {
  w: 1800, h: 1900, look: 'register', margin: ['N.º 41', 'Manuel'],
  lines: [
    "Aos dezenove dias do mez de Abril do anno de mil oitocentos", "sessenta e oito, n'esta parochial egreja de Nossa Senhora da", 'Estrella, matriz da villa da Ribeira Grande, ilha de São Miguel,',
    'diocese de Angra, baptisei solemnemente um individuo do sexo', 'masculino, a quem dei o nome de Manuel, e que nasceu', "n'esta freguezia no dia onze do dito mez, filho legitimo de João", 'de Medeiros, trabalhador, e de Maria da Conceição, fiandeira,',
    'recebidos e moradores n’esta freguezia; neto paterno de Antonio', 'de Medeiros e Anna Jacintha, e materno de José Pacheco e', 'Francisca de Jesus. Foi padrinho Jacintho Cabral, e madrinha', 'Rosa de Jesus. E para constar lavrei o presente assento, que', 'assigno. Era ut supra.', '', 'O Vigario, J. M. Tavares',
  ],
};
const GUNHILD: Page = {
  w: 1500, h: 2100, look: 'letter',
  lines: [
    'Decorah, Iowa, den 15de August 1869', '', 'Kjære Forældre og Søskende!', 'Nu vil jeg tage Pennen fat og lade Eder vide at vi lever og', 'er ved god Helse, hvilket jeg ogsaa haaber om Eder. Vi kom',
    'hertil den 12te Juli efter ni Uger paa Reisen. Overfarten fra', 'Skien til Quebec var lang, og mange var syge, men vor lille', 'Anne klarede sig godt, Gud ske Lov.', '', 'Ole har faaet Arbeide i Høstonnen hos en norsk Farmer og',
    'tjener en og en halv Dollar om Dagen. Jorden er flad og sort,', 'og her er ingen Sten at rydde. Til Vaaren haaber vi at kjøbe', 'fyrretyve Acres.', '', 'Hver Søndag hører vi Guds Ord paa norsk, men jeg længes ofte', 'efter Fjeldene og efter Eder alle.', '', 'Hils alle Kjendinger, og skriv snart.', '', 'Eders hengivne Datter', 'Gunhild',
  ],
};
const EVAN = {
  w: 1200, h: 1560, look: 'print' as const, heading: 'EVAN PRYCE',
  lines: [
    'SCRANTON, February 10, 1911. Evan Pryce, an old and respected resident of Hyde Park, died yesterday at his home after a short illness, aged 71 years.',
    'He was born at Llanidloes, Montgomeryshire, Wales, on October 2, 1839, and came to this country with his wife in 1869. He worked in the mines for thirty years, and sang in the choir of the Welsh chapel for nearly forty.',
    'He is survived by his wife, Mary, three sons and two daughters. The funeral will be held on Saturday at 2 o’clock.',
  ],
} satisfies Page;

export async function sampleFamily(): Promise<{ tree: Tree; files: Record<string, Blob> }> {
  const tree = familyTree();
  const files: Record<string, Blob> = {};
  const pages: [ID, Page][] = [['docjean', JEAN], ['docmanuel', MANUEL], ['docgunhild', GUNHILD], ['docevan', EVAN]];
  for (const [i, [id, page]] of pages.entries()) {
    const { scan, thumb } = await drawPage(page, 40 + i);
    files[`${id}scan`] = scan;
    files[`${id}thumb`] = thumb;
    tree.docs[id].files = [{ key: `${id}scan`, thumb: `${id}thumb`, name: `${id.slice(3)}.jpg`, type: 'image/jpeg', size: scan.size, w: page.w, h: page.h }];
    // A pause between pages keeps the screen responsive on a slow phone.
    await new Promise((ok) => setTimeout(ok));
  }
  return { tree, files };
}
