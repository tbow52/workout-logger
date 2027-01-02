import { dateInSentence, daysBetween, formatDate, yearOf, isOpenEnded, yearsBetween } from '../model/dates';
import { eventLabel } from '../model/events';
import {
  ancestorDepths, birthLike, birthOf, childrenOf, deathLike, deathOf, eventsOf, firmTree, indexOf, livingState, parentRefs, parentsOf, partnersOf,
  isDoubtful, isUnsureLink, placeName, relationLabel, relationship, siblingsOf, startPair, type PlacedEvent,
} from '../model/kinship';
import { birthName, displayName, firstName, fullName, givenName } from '../model/names';
import { asA, lowerFirst } from '../model/phrases';
import type { EventType, ID, LifeEvent, Person, Tree } from '../model/types';

/** First names in a list, with the ones nobody knows counted at the end rather than shown as a surname. */
function kin(tree: Tree, ids: ID[], most: number): string {
  const known = ids.filter((x) => givenName(tree.people[x]) || tree.people[x]?.names[0]?.nick);
  if (!known.length) return ids.length === 1 ? 'someone whose first name isn\'t known' : 'people whose first names aren\'t known';
  const nameless = ids.length - known.length, extra = known.length - most;
  const said = known.slice(0, most).map((x) => firstName(tree.people[x]));
  if (extra > 0) said.push(`${extra} more`);
  if (nameless) said.push(`${nameless === 1 ? 'one' : count(nameless)} whose first ${nameless === 1 ? 'name isn\'t' : 'names aren\'t'} known`);
  return list(said);
}

/**
 * Turns recorded facts into sentences. Nothing here is guessed: a sentence appears only when the fact
 * behind it does, and doubt recorded on a fact is said out loud. Names stand in for pronouns, since
 * records don't state those.
 */
export function composeLife(tree: Tree, id: ID): string[] {
  const p = tree.people[id];
  if (!p) return [];
  const name = firstName(p), full = displayName(p);
  const parts: string[][] = [[], [], []];
  const [start, middle, end] = parts;
  // A place is named in full once, then called "there" until the story moves on.
  let last: ID | undefined;
  const where = (e: LifeEvent | undefined, prep = 'in') => {
    const place = placeName(tree, e?.placeId);
    if (!place) return '';
    if (e!.placeId === last && prep === 'in') return ' there';
    last = e!.placeId;
    return ` ${prep} ${place}`;
  };
  /** When and where, in the order people say them. Being somewhere puts the place first. */
  const whenWhere = (e: LifeEvent, prep = 'in') => {
    const when = e.date ? ` ${dateInSentence(e.date)}` : '', at = where(e, prep);
    return at === ' there' || /^(im|e)migration$|^residence$/.test(e.type) ? at + when : when + at;
  };

  // Birth, birth name and parents.
  const born = birthOf(p), christened = p.events.find((e) => e.type === 'baptism' || e.type === 'christening');
  const parents = parentsOf(tree, id);
  const mother = parents.mother && tree.people[parents.mother.id], father = parents.father && tree.people[parents.father.id];
  const maiden = birthName(p);
  const asName = maiden ? ` ${fullName({ given: maiden.given ?? p.names[0].given, surname: maiden.surname })}` : '';
  const sure = [parents.father, parents.mother].filter((r) => r && !r.unsure).map((r) => displayName(tree.people[r!.id]));
  const kind = parents.father?.kind ?? parents.mother?.kind ?? 'birth';
  const toWhom = kind === 'birth' && sure.length ? ` to ${sure.join(' and ')}` : '';
  const named = christened && christened !== born && (christened.date || christened.placeId) ? (christened.type === 'baptism' ? 'baptized' : 'christened') : '';
  let told = !named;
  if (born && (born.date || born.placeId)) {
    let line = `${full} was born${maiden && !maiden.unsure ? asName : ''}${whenWhere(born)}${toWhom}`;
    if (named && !born.unsure && !christened!.unsure) {
      const days = daysBetween(born.date, christened!.date);
      line += `, and ${named}${days === 0 || days === 1 ? `${where(christened)} the ${days ? 'next' : 'same'} day` : whenWhere(christened!)}`;
      told = true;
    }
    start.push(`${line}.`);
    if (born.unsure) start.push('That birth record still needs checking.');
  } else if (sure.length && kind === 'birth') {
    start.push(`${full}${maiden && !maiden.unsure ? `, born${asName},` : ''} is the child of ${sure.join(' and ')}.`);
  } else if (maiden && !maiden.unsure) start.push(`${full} was born${asName}.`);
  else if (eventsOf(tree, id).length || partnersOf(tree, id).length || childrenOf(tree, id).length) start.push(`${full}'s birth isn't recorded yet.`);
  if (maiden?.unsure) start.push(`${name}'s birth name may have been ${asName.trim()}. That hasn't been confirmed.`);
  if (kind !== 'birth' && sure.length) start.push(`${name} was ${{ adopted: 'adopted by', foster: 'raised by foster parents', step: 'raised by' }[kind]} ${sure.join(' and ')}.`);
  for (const [ref, person] of [[parents.father, father], [parents.mother, mother]] as const) {
    if (ref?.unsure && person) start.push(`${displayName(person)} may be ${name}'s ${ref === parents.father ? 'father' : 'mother'}, but that isn't confirmed yet.`);
  }
  if (!told) start.push(`${name} was ${named}${whenWhere(christened!)}.`);
  const sibs = siblingsOf(tree, id);
  if (sibs.length) {
    const all = [id, ...sibs.map((s) => s.id)];
    const dated = all.every((x) => birthLike(tree.people[x])?.date);
    const names = kin(tree, sibs.map((s) => s.id), 6);
    const order = dated && all.length > 2 ? all.map((x) => ({ x, y: yearOf(birthLike(tree.people[x])?.date)! })).sort((a, b) => a.y - b.y).findIndex((o) => o.x === id) : -1;
    const spot = order === 0 ? `the oldest of ${all.length} known children` : order === all.length - 1 ? `the youngest of ${all.length} known children` : '';
    start.push(spot ? `${name} was ${spot}.` : `${name}'s known ${sibs.length === 1 ? 'sibling is' : 'siblings are'} ${names}.`);
  }

  // Everything between, in order. Censuses and moves to the same place are gathered into one sentence.
  const skip = new Set<EventType>(['birth', 'baptism', 'christening', 'death', 'burial', 'cremation', 'probate', 'will', 'banns', 'license', 'engagement']);
  const between = eventsOf(tree, id).filter(({ event }) => !skip.has(event.type));
  const homes = gatherHomes(between);
  const used = new Set<LifeEvent>();
  for (const { event: e, familyId } of between) {
    if (used.has(e)) continue;
    const when = e.date ? ` ${dateInSentence(e.date)}` : '';
    const home = homes.find((h) => h.events.includes(e));
    if (home) {
      home.events.forEach((x) => used.add(x));
      middle.push(`${name} lived${where(e)}${home.when}.`);
      continue;
    }
    const spot = whenWhere(e, e.type === 'emigration' ? 'from' : 'in');
    const age = e.date && born?.date && !isOpenEnded(e.date) ? yearsBetween(born.date, e.date) : undefined;
    const aged = age && age.years > 0 && age.years < 110 ? `, at ${age.exact ? '' : 'about '}${age.years}` : '';
    if (familyId) {
      const other = tree.families[familyId].partners.find((x) => x !== id);
      const spouse = other ? displayName(tree.people[other]) : 'a partner whose name is not known';
      if (e.type === 'marriage') middle.push(`${name} married ${spouse}${spot}${aged}.`);
      else if (e.type === 'divorce') middle.push(`${name} and ${spouse} divorced${spot}.`);
      else middle.push(`${eventLabel(e)} with ${spouse}${spot}.`);
      continue;
    }
    const what = e.detail?.trim();
    const also = what ? ` (${lowerFirst(what)})` : '';
    const line: Partial<Record<EventType, string>> = {
      occupation: what && `${name} worked as ${asA(what)}${spot}.`,
      education: `${name} went to school${what ? ` at ${what}` : ''}${spot}.`,
      graduation: `${name} graduated${what ? ` (${what})` : ''}${spot}.`,
      emigration: `${name} emigrated${spot}${aged}${also}.`,
      immigration: `${name} arrived${spot}${aged}${also}.`,
      naturalization: `${name} became a citizen${spot}.`,
      military: `${name} served in the military${also}${spot}.`,
      residence: e.placeId ? `${name} lived${spot}.` : undefined,
      census: `${name} was counted in a census${spot}.`,
      religion: what && `${name}'s religion was recorded as ${what}.`,
      retirement: `${name} retired${when}.`,
      adoption: `${name} was adopted${spot}.`,
      confirmation: `${name} was confirmed${spot}.`,
      communion: `${name} received first communion${spot}.`,
      property: `${name} held property${what ? `: ${what}` : ''}${spot}.`,
    };
    const text = line[e.type] ?? `${eventLabel(e)}${what ? `: ${what}` : ''}${spot}.`;
    middle.push(e.unsure ? text.replace(/\.$/, ' (not confirmed).') : text);
  }

  // Couples without a dated wedding, and children.
  const wed = new Set(between.filter((b) => b.familyId && b.event.type === 'marriage').map((b) => b.familyId));
  const names = (kids: ID[]) => kin(tree, kids, 12);
  const had = (kids: ID[]) => `had ${kids.length === 1 ? 'one known child' : `${count(kids.length)} known children`}, ${names(kids)}.`;
  const maybe = (who: string, parent: Person, kids: ID[]) => `${who} may be the ${parent.sex === 'M' ? 'father' : parent.sex === 'F' ? 'mother' : 'parent'} of ${names(kids)}, but that isn't confirmed yet.`;
  for (const { id: other, familyId } of partnersOf(tree, id)) {
    const all = tree.families[familyId].children.filter((c) => tree.people[c.id]);
    const pick = (test: (doubted: ID[]) => boolean) => all.filter((c) => test(c.unsure ?? [])).map((c) => c.id);
    const theirs = pick((d) => !d.includes(id) && !d.includes(other)), mine = pick((d) => !d.includes(id) && d.includes(other)), perhaps = pick((d) => d.includes(id));
    const spouse = displayName(tree.people[other]);
    if (theirs.length) middle.push(`${name} and ${wed.has(familyId) ? firstName(tree.people[other]) : spouse} ${had(theirs)}`);
    if (mine.length) middle.push(`${name} ${theirs.length ? 'also ' : ''}${had(mine)}`, maybe(spouse, tree.people[other], mine));
    if (perhaps.length) middle.push(maybe(name, p, perhaps));
    // Two people entered only as a child's parents, one of them in doubt, may never have been a couple.
    if (!all.length && !wed.has(familyId)) middle.push(`${name}'s partner was ${spouse}.`);
  }
  const alone = childrenOf(tree, id).filter((c) => parentRefs(tree, c).length === 1);
  const known = alone.filter((c) => !isUnsureLink(tree, c, id)), guessed = alone.filter((c) => isUnsureLink(tree, c, id));
  if (known.length) middle.push(`${name} had ${known.length === 1 ? 'a child' : 'children'} whose other parent isn't recorded: ${names(known)}.`);
  if (guessed.length) middle.push(maybe(name, p, guessed));

  // Death and burial.
  const died = deathOf(p), rest = p.events.find((e) => e.type === 'burial' || e.type === 'cremation');
  if (died) {
    const age = yearsBetween(birthLike(p)?.date, died.date);
    const aged = age && age.years >= 0 && age.years < 120 ? `, ${age.exact ? 'at' : 'at about'} ${age.years}` : '';
    end.push(`${name} died${whenWhere(died)}${aged}${died.detail ? `, ${/^(in|on|at|while|after|during|from|near) /i.test(died.detail) ? '' : 'of '}${lowerFirst(died.detail)}` : ''}.${died.date ? '' : " The date isn't recorded yet."}`);
    if (died.unsure) end.push('That still needs checking.');
  }
  if (rest) end.push(`${name} was ${rest.type === 'burial' ? 'buried' : 'cremated'}${rest.detail ? ` at ${rest.detail}` : ''}${whenWhere(rest)}.`);
  return parts.map((x) => x.join(' ')).filter(Boolean);
}

const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const count = (n: number) => NUMBER[n] ?? String(n);
const sentenceCount = (n: number) => count(n)[0].toUpperCase() + count(n).slice(1);
export const list = (names: string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

function gatherHomes(events: PlacedEvent[]) {
  const byPlace = new Map<string, LifeEvent[]>();
  for (const { event: e } of events) {
    if ((e.type !== 'residence' && e.type !== 'census') || !e.placeId || e.unsure) continue;
    byPlace.set(e.placeId, [...(byPlace.get(e.placeId) ?? []), e]);
  }
  return [...byPlace].filter(([, list]) => list.length > 1).map(([, group]) => {
    const years = [...new Set(group.map((e) => yearOf(e.date)).filter((y): y is number => y !== undefined))].sort((a, b) => a - b);
    const when = years.length > 1 ? ` between ${years[0]} and ${years.at(-1)}` : years.length ? ` in ${years[0]}` : '';
    return { events: group, when };
  });
}

/** What a profile still lacks, most useful first. */
export function missingFacts(tree: Tree, id: ID): string[] {
  const p = tree.people[id];
  const out: string[] = [];
  const born = birthLike(p);
  if (!born?.date) out.push('birth date');
  if (!born?.placeId) out.push('birthplace');
  const living = livingState(p);
  if (living === 'unknown') out.push('whether living');
  if (living === 'no') {
    const died = deathLike(p);
    if (!died?.date) out.push('death date');
    if (!died?.placeId) out.push('place of death');
  }
  const parents = parentsOf(tree, id);
  if (!parents.father) out.push('father');
  if (!parents.mother) out.push('mother');
  return out;
}

/** A summary of everyone up one grandparent's line, from the facts alone. */
export function composeLine(tree: Tree, ancestor: ID): string[] {
  const p = tree.people[ancestor];
  const depths = ancestorDepths(tree, ancestor);
  const others = [...depths.keys()].filter((x) => x !== ancestor);
  if (!others.length) {
    const m = missingFacts(tree, ancestor).filter((x) => x === 'father' || x === 'mother');
    return [m.length === 2 ? `${firstName(p)}'s parents aren't known yet.` : `The line stops at ${displayName(p)} for now.`];
  }
  const out: string[] = [];
  const deepest = Math.max(...depths.values());
  const dated = others.map((x) => ({ x, y: yearOf(birthLike(tree.people[x])?.date) })).filter((o) => o.y !== undefined).sort((a, b) => a.y! - b.y!);
  const first = dated[0];
  let lead = `${sentenceCount(others.length)} ${others.length === 1 ? 'ancestor' : 'ancestors'} of ${displayName(p)} ${others.length === 1 ? 'is' : 'are'} known, over ${count(deepest)} ${deepest === 1 ? 'generation' : 'generations'}.`;
  const firm = firmTree(tree);
  const firmly = firm && ancestorDepths(firm, ancestor);
  const shaky = firmly ? others.filter((x) => !firmly.has(x)).length : 0;
  if (shaky) lead += others.length === 1 ? " That link isn't confirmed." : ` ${sentenceCount(shaky)} of them ${shaky === 1 ? 'rests' : 'rest'} on a parent link nobody has confirmed.`;
  if (first) {
    const e = birthLike(tree.people[first.x])!;
    const place = placeName(tree, e.placeId);
    lead += ` The earliest with a date is ${displayName(tree.people[first.x])}, born ${dateInSentence(e.date)}${place ? ` in ${place}` : ''}.`;
  }
  out.push(lead);

  // Where they lived and when they moved.
  const lived = new Map<string, number>();
  for (const x of depths.keys()) for (const e of tree.people[x].events) {
    const parts = placeName(tree, e.placeId).split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) {
      const area = parts.slice(-2).join(', ');
      lived.set(area, (lived.get(area) ?? 0) + 1);
    }
  }
  const areas = [...lived].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a]) => a);
  const move: string[] = [];
  if (areas.length) move.push(`Their records cluster in ${list(areas)}.`);
  const moves = [...depths.keys()].flatMap((x) => tree.people[x].events.filter((e) => (e.type === 'immigration' || e.type === 'emigration') && e.date).map((e) => ({ x, e })))
    .sort((a, b) => yearOf(a.e.date)! - yearOf(b.e.date)!);
  if (moves.length) {
    const { x, e } = moves[0];
    const at = placeName(tree, e.placeId);
    move.push(`${displayName(tree.people[x])} is the first recorded to ${e.type === 'immigration' ? `arrive${at ? ` in ${at}` : ''}` : `leave${at ? ` ${at}` : ''}`}, ${dateInSentence(e.date)}.`);
  }
  if (move.length) out.push(move.join(' '));
  const gaps = [...depths].filter(([x, d]) => d < deepest && (!parentsOf(tree, x).father || !parentsOf(tree, x).mother)).sort((a, b) => a[1] - b[1]);
  if (gaps.length) {
    const [x] = gaps[0];
    const m = missingFacts(tree, x).filter((f) => f === 'father' || f === 'mother');
    out.push(`The nearest gap is ${displayName(tree.people[x])}'s ${m.join(' and ')}.`);
  }
  return out;
}

/** Changes whenever a fact a life story could rest on changes. */
export function factsPrint(tree: Tree, id: ID): string {
  const s = JSON.stringify([
    tree.people[id]?.names, eventsOf(tree, id).map(({ event: e }) => [e.type, e.label, e.date, placeName(tree, e.placeId), e.detail, e.note, e.unsure]),
    parentRefs(tree, id).map((r) => [displayName(tree.people[r.id]), r.kind, r.unsure]), partnersOf(tree, id).map((x) => displayName(tree.people[x.id])),
    childrenOf(tree, id).map((x) => [displayName(tree.people[x]), isUnsureLink(tree, x, id)]), indexOf(tree).storiesOf.get(id)?.map((x) => x.text), tree.people[id]?.notes?.map((n) => n.text),
  ]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Everything known about someone, as plain lines for Claude to write from. */
export function factSheet(tree: Tree, id: ID): string {
  const p = tree.people[id];
  const root = tree.meta.tree.rootId;
  const lines = [`Name: ${displayName(p)}`];
  for (const n of p.names.slice(1)) lines.push(`Also known as: ${fullName(n)}${n.kind ? ` (${n.kind} name)` : ''}${n.unsure ? ' [NOT CONFIRMED]' : ''}`);
  if (startPair(tree)) lines.push(`Relation to the couple the tree starts from: ${relationLabel(tree, id)}`);
  else if (root && root !== id) lines.push(`Relation to ${displayName(tree.people[root])}: ${relationship(tree, root, id) ?? 'not known'}${isDoubtful(tree, root, id) ? ' [NOT CONFIRMED]' : ''}`);
  for (const r of parentRefs(tree, id)) lines.push(`Parent: ${displayName(tree.people[r.id])}${r.kind !== 'birth' ? ` (${r.kind})` : ''}${r.unsure ? ' [NOT CONFIRMED]' : ''}`);
  for (const s of siblingsOf(tree, id)) lines.push(`${s.half ? 'Half-sibling' : 'Sibling'}: ${displayName(tree.people[s.id])}`);
  for (const x of partnersOf(tree, id)) lines.push(`Partner: ${displayName(tree.people[x.id])}`);
  for (const c of childrenOf(tree, id)) lines.push(`Child: ${displayName(tree.people[c])}, ${formatDate(birthLike(tree.people[c])?.date) || 'birth date not known'}${isUnsureLink(tree, c, id) ? ' [NOT CONFIRMED]' : ''}`);
  for (const { event: e } of eventsOf(tree, id)) {
    lines.push(`${eventLabel(e)}: ${[formatDate(e.date) || 'date not known', placeName(tree, e.placeId), e.detail, e.note].filter(Boolean).join('; ')}${e.unsure ? ' [NOT CONFIRMED]' : ''}`);
  }
  for (const n of p.notes ?? []) lines.push(`Family note: ${n.text}`);
  for (const s of indexOf(tree).storiesOf.get(id) ?? []) lines.push(`Family story "${s.title}"${s.teller ? `, told by ${s.teller}` : ''}: ${s.text}`);
  for (const d of indexOf(tree).docsOf.get(id) ?? []) {
    const texts = Object.values(tree.texts).filter((x) => x.docId === d.id).map((x) => x.english || x.original);
    if (texts.length) lines.push(`Record "${d.title}"${d.date ? `, ${formatDate(d.date)}` : ''}: ${texts.join('\n').slice(0, 6000)}`);
  }
  return lines.join('\n');
}
