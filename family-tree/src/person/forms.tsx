import { Plus, Trash2, Unlink } from 'lucide-react';
import { useMemo, useState } from 'react';
import { go, route } from '../app/route';
import { closeSheet, toast, useDraft, type Relation, type Sheet } from '../app/ui';
import { parseDate } from '../model/dates';
import { DOC_KINDS, EVENTS, FAMILY_EVENTS } from '../model/events';
import { childrenOf, lifespan, parentRefs, parentsOf, partnersOf, placeName, relationLabel, siblingsOf, startPair } from '../model/kinship';
import { displayName, firstName, givenNamesMatch, words } from '../model/names';
import {
  newId, nowIso, type ChildKind, type Citation, type DocKind, type EventType, type ID, type LifeEvent, type NameKind, type PersonName, type Sex, type Tree,
} from '../model/types';
import {
  addPerson, findEvent, linkChild, linkParent, linkPartner, linkSibling, mergePeople, placeFor, removeDoc, removePerson, setFact, setParentUnsure,
  tidyPlaces, unlink, wouldLoop,
} from '../store/actions';
import { store, useTree } from '../store/store';
import { Avatar, Button, Field, IconButton, Modal, plural, Segmented, Dots } from '../ui/kit';
import { Combo, DateInput, dateFrom, dateText, findPeople, PeopleInput, personChoice, PersonInput, PlaceInput, placeValue, type PlaceValue } from '../ui/inputs';

type Of<T extends Sheet['type']> = Extract<Sheet, { type: T }>;

/** Saves, says what happened, and offers to take it back. */
export function save(label: string, said: string, recipe: (t: Tree) => void): void {
  store().edit(label, recipe);
  offerUndo(said);
}
/** Says what the last step did, with a button that takes it back. */
export const offerUndo = (said: string): void => void toast(said, { step: store().state.step, action: { label: 'Undo', run: undoStep } });
export function undoStep(): void {
  const done = store().undo();
  if (done?.skipped) toast("Part of that wasn't undone, because someone changed it since.");
}

const cleanName = (n: PersonName): PersonName => {
  const out: PersonName = {};
  for (const k of ['given', 'surname', 'prefix', 'suffix', 'nick'] as const) if (n[k]?.trim()) out[k] = n[k]!.trim().replace(/\s+/g, ' ');
  if (n.kind) out.kind = n.kind;
  if (n.unsure) out.unsure = true;
  if (n.cites?.length) out.cites = n.cites;
  return out;
};

const SEX: { value: Sex; label: string }[] = [
  { value: 'M', label: 'Male' }, { value: 'F', label: 'Female' }, { value: 'X', label: 'Another' }, { value: 'U', label: 'Not stated' },
];
const LIVING: { value: '' | 'yes' | 'no'; label: string }[] = [
  { value: 'yes', label: 'Living' }, { value: 'no', label: 'Died' }, { value: '', label: 'Not sure' },
];

function Choice<T extends string>(props: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return <div className="field"><span className="field-label">{props.label}</span><Segmented {...props} /></div>;
}
export const Tick = ({ checked, onChange, children, id }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; id?: string }) => (
  <label className="tick"><input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>
);

const REL_TITLE: Record<Relation, string> = { father: 'father', mother: 'mother', partner: 'partner', child: 'child', sibling: 'brother or sister' };

type Link = Relation | '' | 'none';
const sexOf = (rel: Link | undefined): Sex => (rel === 'father' ? 'M' : rel === 'mother' ? 'F' : 'U');
const partnerIds = (tree: Tree, of: ID): ID[] => (tree.people[of] ? partnersOf(tree, of).map((p) => p.id) : []);
/** The surname someone probably has, from who they're being added to. */
function likelySurname(tree: Tree, rel: Link | undefined, id: ID): string {
  const of = tree.people[id], own = of?.names[0]?.surname ?? '';
  if (rel === 'father' || rel === 'sibling') return of?.names.find((n) => n.kind === 'birth')?.surname ?? own;
  const [partner] = partnerIds(tree, id);
  if (rel === 'child') return (of?.sex === 'F' && partner ? tree.people[partner].names[0]?.surname : own) ?? own;
  return '';
}

export function AddPersonSheet({ sheet }: { sheet: Of<'add-person'> }) {
  const tree = useTree();
  /** Opened from the menu, so how they're related still has to be said. */
  const asks = !sheet.of && Object.keys(tree.people).length > 0;
  const [asked, setAsked] = useState(false);
  const [d, set, clear] = useDraft(JSON.stringify(sheet), () => {
    const of = sheet.of ?? route().person ?? startPair(tree)?.[0] ?? tree.meta.tree.rootId ?? '';
    return {
      given: sheet.name?.split(' ').slice(0, -1).join(' ') || sheet.name || '', surname: sheet.name?.includes(' ') ? sheet.name.split(' ').at(-1)! : likelySurname(tree, sheet.rel, of), birth: '',
      sex: sexOf(sheet.rel), living: '' as '' | 'yes' | 'no', born: '', place: { name: '' } as PlaceValue,
      unsure: false, other: sheet.partner ?? partnerIds(tree, of)[0] ?? '', kind: 'birth' as ChildKind, use: '' as ID, rel: (sheet.rel ?? '') as Link, of,
    };
  });
  const rel = d.rel && d.rel !== 'none' ? d.rel : undefined;
  const of = rel ? tree.people[d.of] : undefined;
  const partners = useMemo(() => (of && rel === 'child' ? partnerIds(tree, of.id) : []), [tree, of, rel]);
  /** Fills in what follows from the relation, unless it was typed over. */
  const relate = (patch: { rel?: Link; of?: ID }) => set((old) => {
    const next = { ...old, ...patch };
    if (!old.surname.trim() || old.surname === likelySurname(tree, old.rel, old.of)) next.surname = likelySurname(tree, next.rel, next.of);
    if (old.sex === sexOf(old.rel)) next.sex = sexOf(next.rel);
    if (patch.of) next.other = partnerIds(tree, next.of)[0] ?? '';
    return next;
  });
  const put = (patch: Partial<typeof d>) => set((old) => ({ ...old, ...patch }));
  const title = of && rel && !asks ? `Add ${firstName(of)}'s ${REL_TITLE[rel]}` : 'Add a person';

  const taken = of ? [of.id, ...parentRefs(tree, of.id).map((r) => r.id), ...partnersOf(tree, of.id).map((p) => p.id), ...childrenOf(tree, of.id), ...siblingsOf(tree, of.id).map((s) => s.id)] : [];
  const near = d.given.trim() && !d.use ? findPeople(tree, `${d.given.split(' ')[0]} ${d.surname}`, 3, taken) : [];
  const used = d.use ? tree.people[d.use] : undefined;
  const loop = used && of && ((rel === 'father' || rel === 'mother') ? wouldLoop(tree, of.id, used.id) : rel === 'child' && wouldLoop(tree, used.id, of.id));
  const ready = (used && !loop) || (!used && (d.given.trim() || d.surname.trim()));

  const submit = () => {
    if (!ready) return;
    if (asks && !d.rel) {
      setAsked(true);
      document.getElementById('new-rel')?.focus();
      return;
    }
    let id = d.use;
    const name = used ? displayName(used) : [d.given, d.surname].map((x) => x.trim()).filter(Boolean).join(' ');
    save(`add ${name}`, `Added ${name}.`, (t) => {
      if (!id) {
        id = addPerson(t, { name: cleanName({ given: d.given, surname: d.surname }), sex: d.sex, ...(d.living && { living: d.living }) });
        if (d.birth.trim()) t.people[id].names.push(cleanName({ given: d.given, surname: d.birth, kind: 'birth' }));
        const place = placeFor(t, d.place.name, d.place.at);
        setFact(t, id, 'birth', { date: parseDate(d.born), ...(place && { placeId: place }) });
      }
      if (!of || !rel) return;
      if (rel === 'father' || rel === 'mother') linkParent(t, of.id, id, { kind: d.kind, unsure: d.unsure });
      else if (rel === 'partner') linkPartner(t, of.id, id);
      else if (rel === 'sibling') linkSibling(t, of.id, id);
      else {
        linkChild(t, of.id, id, d.other || undefined, d.kind);
        if (d.unsure) setParentUnsure(t, id, of.id, true);
      }
    });
    clear();
    closeSheet();
    go({ person: id, peek: true });
  };

  return (
    <Modal title={title} onClose={() => { clear(); closeSheet(); }} onSubmit={submit}
      footer={<><Button onClick={() => { clear(); closeSheet(); }}>Cancel</Button><Button kind="solid" type="submit" disabled={!ready}>{used ? 'Link this person' : 'Add'}</Button></>}
    >
      {asks && (
        <div className="two">
          <Field label="This person is" bad hint={asked && !d.rel && 'Choose one. They can also stay unlinked for now.'}>
            <select id="new-rel" value={d.rel} onChange={(e) => relate({ rel: e.target.value as Link })}>
              {!d.rel && <option value="">Choose…</option>}
              {(Object.keys(REL_TITLE) as Relation[]).map((r) => <option key={r} value={r}>{r === 'father' || r === 'mother' ? 'the' : 'a'} {REL_TITLE[r]}</option>)}
              <option value="none">not linked to anyone yet</option>
            </select>
          </Field>
          {d.rel !== 'none' && <PersonInput id="new-of" label="of" value={d.of} onChange={(of) => relate({ of })} />}
        </div>
      )}
      {used ? (
        <div className="picked">
          <Avatar id={used.id} size={44} /><span><b>{displayName(used)}</b><small><Dots of={[lifespan(used), relationLabel(tree, used.id)]} /></small></span>
          <Button onClick={() => put({ use: '' })}>Someone else</Button>
        </div>
      ) : (
        <>
          <div className="two">
            <Field label="Given names"><input id="new-given" type="text" autoComplete="off" data-autofocus value={d.given} onChange={(e) => put({ given: e.target.value })} /></Field>
            <Field label="Surname"><input id="new-surname" type="text" autoComplete="off" value={d.surname} onChange={(e) => put({ surname: e.target.value })} /></Field>
          </div>
          {near.length > 0 && (
            <div className="near">
              <p>Already in your tree?</p>
              {near.map((id) => (
                <button key={id} type="button" className="person-row" onClick={() => put({ use: id })}>
                  <Avatar id={id} size={36} /><span><b>{displayName(tree.people[id])}</b><small><Dots of={[lifespan(tree.people[id]), relationLabel(tree, id)]} /></small></span>
                </button>
              ))}
            </div>
          )}
          <Field label="Surname at birth, if it was different" optional><input id="new-birth-name" type="text" autoComplete="off" value={d.birth} onChange={(e) => put({ birth: e.target.value })} /></Field>
          <div className="two">
            <DateInput id="new-born" label="Born" value={d.born} onChange={(born) => put({ born })} placeholder="12 March 1945, or about 1945" />
            <PlaceInput id="new-place" label="Birthplace" value={d.place} onChange={(place) => put({ place })} />
          </div>
          <Choice label="Sex in records" value={d.sex} options={SEX} onChange={(sex) => put({ sex })} />
          <Choice label="Living?" value={d.living} options={LIVING} onChange={(living) => put({ living })} />
        </>
      )}
      {loop && <p className="hint bad">{displayName(used)} is already {rel === 'child' ? 'an ancestor' : 'a descendant'} of {displayName(of)}, so this link would go in a circle.</p>}
      {of && rel === 'child' && partners.length > 0 && (
        <Field label="Other parent">
          <select id="new-other" value={d.other} onChange={(e) => put({ other: e.target.value })}>
            {partners.map((p) => <option key={p} value={p}>{displayName(tree.people[p])}</option>)}
            <option value="">Someone else, or not known</option>
          </select>
        </Field>
      )}
      {of && (rel === 'father' || rel === 'mother' || rel === 'child') && (
        <>
          <KindInput value={d.kind} onChange={(kind) => put({ kind })} />
          <Tick checked={d.unsure} onChange={(unsure) => put({ unsure })}>I'm not sure about this link yet</Tick>
        </>
      )}
    </Modal>
  );
}

const KindInput = ({ value, onChange }: { value: ChildKind; onChange: (k: ChildKind) => void }) => (
  <Field label="Parent and child by">
    <select id="parent-kind" value={value} onChange={(e) => onChange(e.target.value as ChildKind)}>
      <option value="birth">Birth</option><option value="adopted">Adoption</option><option value="foster">Fostering</option><option value="step">A later marriage (step)</option>
    </select>
  </Field>
);

const NAME_KINDS: { value: NameKind | ''; label: string }[] = [
  { value: '', label: 'Usual name' }, { value: 'birth', label: 'Name at birth' }, { value: 'married', label: 'Married name' }, { value: 'aka', label: 'Also known as' },
  { value: 'immigrant', label: 'Name after moving' }, { value: 'religious', label: 'Religious name' }, { value: 'other', label: 'Another spelling' },
];

export function NamesSheet({ sheet }: { sheet: Of<'names'> }) {
  const tree = useTree();
  const p = tree.people[sheet.person];
  const [d, set, clear] = useDraft(JSON.stringify(sheet), () => ({ names: structuredClone(p.names.length ? p.names : [{}]), sex: p.sex, living: (p.living ?? '') as '' | 'yes' | 'no' }));
  const name = (i: number, patch: Partial<PersonName>) => set((old) => ({ ...old, names: old.names.map((n, j) => (j === i ? { ...n, ...patch } : n)) }));
  const done = () => { clear(); closeSheet(); };
  const names = d.names.map(cleanName).filter((n) => n.given || n.surname);
  const submit = () => {
    if (!names.length) return;
    save(`edit ${displayName(p)}`, 'Saved.', (t) => {
      const x = t.people[p.id];
      x.names = names;
      x.sex = d.sex;
      if (d.living) x.living = d.living;
      else delete x.living;
    });
    done();
  };
  return (
    <Modal title={`Edit ${firstName(p)}`} onClose={done} onSubmit={submit} wide
      footer={<><Button onClick={done}>Cancel</Button><Button kind="solid" type="submit" disabled={!names.length}>Save</Button></>}
    >
      <p className="quiet">The first name is the one shown in the tree. Add others as you find them in records.</p>
      {d.names.map((n, i) => (
        <fieldset key={i} className="name-edit">
          <legend className="sr">Name {i + 1}</legend>
          <div className="two">
            <Field label="Given names"><input id={`given-${i}`} type="text" autoComplete="off" value={n.given ?? ''} onChange={(e) => name(i, { given: e.target.value })} /></Field>
            <Field label="Surname"><input id={`surname-${i}`} type="text" autoComplete="off" value={n.surname ?? ''} onChange={(e) => name(i, { surname: e.target.value })} /></Field>
          </div>
          <div className="three">
            <Field label="Which name"><select id={`kind-${i}`} value={n.kind ?? ''} onChange={(e) => name(i, { kind: (e.target.value || undefined) as NameKind })}>{NAME_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></Field>
            <Field label="Nickname"><input id={`nick-${i}`} type="text" autoComplete="off" value={n.nick ?? ''} onChange={(e) => name(i, { nick: e.target.value })} /></Field>
            <Field label="Suffix"><input id={`suffix-${i}`} type="text" autoComplete="off" placeholder="Jr., III" value={n.suffix ?? ''} onChange={(e) => name(i, { suffix: e.target.value })} /></Field>
          </div>
          <div className="row between">
            <Tick checked={!!n.unsure} onChange={(unsure) => name(i, { unsure })}>Not sure about this name yet</Tick>
            {d.names.length > 1 && <Button kind="plain" icon={Trash2} onClick={() => set((old) => ({ ...old, names: old.names.filter((_, j) => j !== i) }))}>Remove</Button>}
          </div>
        </fieldset>
      ))}
      <Button icon={Plus} onClick={() => set((old) => ({ ...old, names: [...old.names, { given: old.names[0]?.given, kind: old.names.some((n) => n.kind === 'birth') ? 'aka' : 'birth' }] }))}>Add another name</Button>
      <Choice label="Sex in records" value={d.sex} options={SEX} onChange={(sex) => set((o) => ({ ...o, sex }))} />
      <Choice label="Living?" value={d.living} options={LIVING} onChange={(living) => set((o) => ({ ...o, living }))} />
    </Modal>
  );
}

const EVENT_GROUPS: [string, EventType[]][] = [
  ['Start and end of life', ['birth', 'baptism', 'christening', 'adoption', 'death', 'burial', 'cremation']],
  ['Home and work', ['residence', 'census', 'occupation', 'education', 'graduation', 'military', 'property', 'retirement']],
  ['Moving', ['emigration', 'immigration', 'naturalization']],
  ['Couple', FAMILY_EVENTS],
  ['Faith and papers', ['confirmation', 'communion', 'religion', 'will', 'probate']],
  ['Anything else', ['other']],
];

export function EventSheet({ sheet }: { sheet: Of<'event'> }) {
  const tree = useTree();
  const existing = findEvent(tree, sheet, sheet.event);
  const partners = sheet.person ? partnersOf(tree, sheet.person) : [];
  const [d, set, clear] = useDraft(JSON.stringify(sheet), () => ({
    type: (existing?.type ?? sheet.as ?? 'residence') as EventType, label: existing?.label ?? '', date: dateText(existing?.date), place: placeValue(tree, existing?.placeId),
    detail: existing?.detail ?? '', note: existing?.note ?? '', unsure: !!existing?.unsure, cites: (existing?.cites ?? []) as Citation[], family: sheet.family ?? partners[0]?.familyId ?? '',
  }));
  const put = (patch: Partial<typeof d>) => set((old) => ({ ...old, ...patch }));
  const done = () => { clear(); closeSheet(); };
  const who = sheet.family ? tree.families[sheet.family]?.partners.map((p) => firstName(tree.people[p])).join(' and ') : firstName(tree.people[sheet.person ?? '']);
  const couple = !!EVENTS[d.type].family;
  const blank = !d.date.trim() && !d.place.name.trim() && !d.detail.trim() && !d.note.trim() && !d.cites.length && d.type !== 'other';
  // "Died" with nothing else known is still worth recording. An empty residence isn't.
  const ready = d.type === 'other' ? !!(d.label.trim() || d.detail.trim()) : !blank || ['death', 'marriage', 'divorce', 'burial', 'adoption', 'military', 'immigration', 'emigration'].includes(d.type);
  const title = existing ? `Edit ${EVENTS[existing.type].label.toLowerCase()}` : `Add to ${who}'s life`;

  const submit = () => {
    if (!ready) return;
    const what = EVENTS[d.type].label.toLowerCase();
    save(existing ? `edit ${what}` : `add ${what}`, existing ? 'Saved.' : `Added ${what} for ${who}.`, (t) => {
      const placeId = placeFor(t, d.place.name, d.place.at);
      const e: LifeEvent = { id: existing?.id ?? newId('e'), type: d.type };
      const date = dateFrom(d.date, existing?.date);
      if (d.type === 'other' && d.label.trim()) e.label = d.label.trim();
      if (date) e.date = date;
      if (placeId) e.placeId = placeId;
      if (d.detail.trim()) e.detail = d.detail.trim();
      if (d.note.trim()) e.note = d.note.trim();
      if (d.unsure) e.unsure = true;
      if (d.cites.length) e.cites = d.cites;
      const from = sheet.family ? t.families[sheet.family] : t.people[sheet.person!];
      const owner = couple && !sheet.family ? t.families[d.family] : from;
      if (existing && owner !== from) from.events = from.events.filter((x) => x.id !== existing.id);
      const at = owner.events.findIndex((x) => x.id === e.id);
      if (at >= 0) owner.events[at] = e;
      else owner.events.push(e);
      tidyPlaces(t);
    });
    done();
  };
  const remove = () => {
    save(`remove ${EVENTS[existing!.type].label.toLowerCase()}`, 'Removed.', (t) => {
      const owner = sheet.family ? t.families[sheet.family] : t.people[sheet.person!];
      owner.events = owner.events.filter((x) => x.id !== existing!.id);
      tidyPlaces(t);
    });
    done();
  };

  const groups = EVENT_GROUPS.map(([name, types]) => [name, types.filter((t) => (sheet.family ? FAMILY_EVENTS.includes(t) : partners.length || !FAMILY_EVENTS.includes(t)))] as const).filter(([, t]) => t.length);
  return (
    <Modal title={title} onClose={done} onSubmit={submit}
      footer={<>{existing && <Button kind="plain" icon={Trash2} onClick={remove} className="push">Remove</Button>}<Button onClick={done}>Cancel</Button><Button kind="solid" type="submit" disabled={!ready}>Save</Button></>}
    >
      <Field label="What happened">
        <select id="event-type" value={d.type} onChange={(e) => put({ type: e.target.value as EventType })}>
          {groups.map(([name, types]) => <optgroup key={name} label={name}>{types.map((t) => <option key={t} value={t}>{EVENTS[t].label}</option>)}</optgroup>)}
          {!groups.some(([, t]) => t.includes(d.type)) && <option value={d.type}>{EVENTS[d.type].label}</option>}
        </select>
      </Field>
      {d.type === 'other' && <Field label="Name of the event"><input id="event-label" type="text" value={d.label} onChange={(e) => put({ label: e.target.value })} /></Field>}
      {couple && !sheet.family && partners.length > 1 && (
        <Field label="With"><select id="event-with" value={d.family} onChange={(e) => put({ family: e.target.value })}>{partners.map((p) => <option key={p.familyId} value={p.familyId}>{displayName(tree.people[p.id])}</option>)}</select></Field>
      )}
      <DateInput id="event-date" value={d.date} onChange={(date) => put({ date })} />
      <PlaceInput id="event-place" value={d.place} onChange={(place) => put({ place })} />
      <Field label={EVENTS[d.type].detail ?? 'Details'} optional><input id="event-detail" type="text" value={d.detail} onChange={(e) => put({ detail: e.target.value })} /></Field>
      <Field label="Note" optional><textarea id="event-note" rows={2} value={d.note} onChange={(e) => put({ note: e.target.value })} /></Field>
      <CiteInput value={d.cites} onChange={(cites) => put({ cites })} />
      <Tick checked={d.unsure} onChange={(unsure) => put({ unsure })}>I'm not sure about this yet</Tick>
    </Modal>
  );
}

/** Picks the documents that back a fact up. */
export function CiteInput({ value, onChange }: { value: Citation[]; onChange: (c: Citation[]) => void }) {
  const tree = useTree();
  const [text, setText] = useState('');
  const typed = words(text);
  const have = new Set(value.map((c) => c.docId));
  const docs = Object.values(tree.docs).filter((x) => !have.has(x.id) && typed.every((w) => words(x.title).some((t) => t.startsWith(w)))).slice(0, 7);
  return (
    <div className="field">
      <label className="field-label" htmlFor="cite-add">Documents that show this <span className="quiet">(optional)</span></label>
      {value.map((c, i) => (
        <div key={c.docId} className="cite-row">
          <span>{tree.docs[c.docId]?.title ?? 'Removed document'}</span>
          <input id={`cite-page-${c.docId}`} type="text" aria-label="Page or entry" placeholder="Page or entry" value={c.page ?? ''} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, ...(e.target.value ? { page: e.target.value } : { page: undefined }) } : x)).map(dropEmpty))} />
          <IconButton label="Remove this document" icon={Unlink} size={17} onClick={() => onChange(value.filter((_, j) => j !== i))} />
        </div>
      ))}
      {Object.keys(tree.docs).length > have.size || typed.length ? (
        <Combo id="cite-add" text={text} onText={setText} placeholder="Find a document by title"
          choices={docs.map((x) => ({ key: x.id, value: x.id, label: x.title, hint: DOC_KINDS[x.kind] }))}
          onPick={(id) => { onChange([...value, { docId: id }]); setText(''); }} />
      ) : !value.length && <span className="hint">Add a scan under Documents, then link it here.</span>}
    </div>
  );
}
const dropEmpty = (c: Citation): Citation => {
  const out = { ...c };
  if (!out.page) delete out.page;
  return out;
};

export function LinkSheet({ sheet }: { sheet: Of<'link'> }) {
  const tree = useTree();
  const { person, other, rel } = sheet;
  const [child, parent] = rel === 'parent' ? [person, other] : [other, person];
  const ref = rel === 'partner' ? undefined : parentRefs(tree, child).find((r) => r.id === parent);
  const [d, set, clear] = useDraft(JSON.stringify(sheet), () => ({ kind: ref?.kind ?? ('birth' as ChildKind), unsure: !!ref?.unsure }));
  const done = () => { clear(); closeSheet(); };
  const a = displayName(tree.people[person]), b = displayName(tree.people[other]);
  const kids = rel === 'partner' ? childrenOf(tree, person).filter((c) => parentRefs(tree, c).some((r) => r.id === other)) : [];
  const submit = () => {
    if (ref) {
      save('edit a family link', 'Saved.', (t) => {
        const link = t.families[ref.familyId].children.find((c) => c.id === child)!;
        const kinds = { ...link.kinds };
        if (d.kind === 'birth') delete kinds[parent];
        else kinds[parent] = d.kind;
        if (Object.keys(kinds).length) link.kinds = kinds;
        else delete link.kinds;
        setParentUnsure(t, child, parent, d.unsure);
      });
    }
    done();
  };
  const remove = () => {
    save('unlink', `${a} and ${b} are no longer linked.`, (t) => unlink(t, person, other, rel));
    done();
  };
  return (
    <Modal title={`${firstName(tree.people[person])} and ${firstName(tree.people[other])}`} onClose={done} onSubmit={submit}
      footer={<><Button kind="plain" icon={Unlink} className="push" onClick={remove} disabled={rel === 'partner' && kids.length > 0}>Unlink</Button><Button onClick={done}>Cancel</Button>{ref && <Button kind="solid" type="submit">Save</Button>}</>}
    >
      <p>{ref ? `${displayName(tree.people[parent])} is recorded as a parent of ${displayName(tree.people[child])}.` : `${a} and ${b} are recorded as partners.`}</p>
      {ref ? (
        <>
          <KindInput value={d.kind} onChange={(kind) => set((o) => ({ ...o, kind }))} />
          <Tick checked={d.unsure} onChange={(unsure) => set((o) => ({ ...o, unsure }))}>I'm not sure about this link yet</Tick>
        </>
      ) : kids.length > 0 && <p className="quiet">They have {plural(kids.length, 'child', 'children')} together. To separate them, unlink one parent from each child first.</p>}
      <p className="quiet">Unlinking keeps both people and everything recorded about them.</p>
    </Modal>
  );
}

export function StorySheet({ sheet }: { sheet: Of<'story'> }) {
  const tree = useTree();
  const old = sheet.story ? tree.stories[sheet.story] : undefined;
  const [d, set, clear] = useDraft(JSON.stringify(sheet), () => ({
    title: old?.title ?? '', text: old?.text ?? '', teller: old?.teller ?? '', people: old?.people ?? (sheet.person ? [sheet.person] : []), date: dateText(old?.date), place: placeValue(tree, old?.placeId),
  }));
  const put = (patch: Partial<typeof d>) => set((o) => ({ ...o, ...patch }));
  const done = () => { clear(); closeSheet(); };
  const submit = () => {
    if (!d.text.trim()) return;
    const id = old?.id ?? newId('s');
    const title = d.title.trim() || d.text.trim().split(/[.!?\n]/)[0].slice(0, 60);
    save(old ? 'edit a story' : 'add a story', old ? 'Saved.' : `Added "${title}".`, (t) => {
      const placeId = placeFor(t, d.place.name, d.place.at), date = dateFrom(d.date, old?.date);
      t.stories[id] = {
        id, title, text: d.text.trim(), people: d.people, added: old?.added ?? nowIso(), ...(d.teller.trim() && { teller: d.teller.trim() }), ...(date && { date }), ...(placeId && { placeId }),
      };
    });
    done();
  };
  const remove = () => {
    save('remove a story', 'Story removed.', (t) => void delete t.stories[old!.id]);
    done();
  };
  return (
    <Modal title={old ? 'Edit story' : 'Write down a story'} onClose={done} onSubmit={submit} wide
      footer={<>{old && <Button kind="plain" icon={Trash2} className="push" onClick={remove}>Remove</Button>}<Button onClick={done}>Cancel</Button><Button kind="solid" type="submit" disabled={!d.text.trim()}>Save</Button></>}
    >
      <Field label="Title" optional><input id="story-title" type="text" value={d.title} onChange={(e) => put({ title: e.target.value })} /></Field>
      <Field label="The story"><textarea id="story-text" rows={9} data-autofocus value={d.text} placeholder="As it was told, in the teller's own words if you can." onChange={(e) => put({ text: e.target.value })} /></Field>
      <PeopleInput id="story-people" label="Who it's about" value={d.people} onChange={(people) => put({ people })} />
      <Field label="Told by" optional><input id="story-teller" type="text" value={d.teller} onChange={(e) => put({ teller: e.target.value })} /></Field>
      <div className="two">
        <DateInput id="story-date" label="When it happened" value={d.date} onChange={(date) => put({ date })} />
        <PlaceInput id="story-place" label="Where" value={d.place} onChange={(place) => put({ place })} />
      </div>
    </Modal>
  );
}

export function QuestionSheet({ sheet }: { sheet: Of<'question'> }) {
  const tree = useTree();
  const old = sheet.question ? tree.questions[sheet.question] : undefined;
  const [d, set, clear] = useDraft(JSON.stringify(sheet), () => ({ text: old?.text ?? '', why: old?.why ?? '', answer: old?.answer ?? '', people: old?.people ?? (sheet.person ? [sheet.person] : []) }));
  const put = (patch: Partial<typeof d>) => set((o) => ({ ...o, ...patch }));
  const done = () => { clear(); closeSheet(); };
  const submit = () => {
    if (!d.text.trim()) return;
    save(old ? 'edit a question' : 'add a question', 'Saved.', (t) => {
      const id = old?.id ?? newId('q');
      t.questions[id] = { id, text: d.text.trim(), people: d.people, added: old?.added ?? nowIso(), ...(d.why.trim() && { why: d.why.trim() }), ...(d.answer.trim() && { answer: d.answer.trim(), done: true }) };
    });
    done();
  };
  const remove = () => {
    save('remove a question', 'Question removed.', (t) => void delete t.questions[old!.id]);
    done();
  };
  return (
    <Modal title={old ? 'Question' : 'Something to find out'} onClose={done} onSubmit={submit}
      footer={<>{old && <Button kind="plain" icon={Trash2} className="push" onClick={remove}>Remove</Button>}<Button onClick={done}>Cancel</Button><Button kind="solid" type="submit" disabled={!d.text.trim()}>Save</Button></>}
    >
      <Field label="Question"><textarea id="question-text" rows={2} data-autofocus={!old || undefined} value={d.text} onChange={(e) => put({ text: e.target.value })} /></Field>
      <Field label="What you know so far, or where to look" optional><textarea id="question-why" rows={2} value={d.why} onChange={(e) => put({ why: e.target.value })} /></Field>
      <Field label="Answer, once you have it" optional><textarea id="question-answer" rows={2} value={d.answer} onChange={(e) => put({ answer: e.target.value })} /></Field>
      <PeopleInput id="question-people" label="Who it's about" value={d.people} onChange={(people) => put({ people })} />
    </Modal>
  );
}

export function DocSheet({ sheet }: { sheet: Of<'doc'> }) {
  const tree = useTree();
  const old = sheet.doc ? tree.docs[sheet.doc] : undefined;
  const [d, set, clear] = useDraft(JSON.stringify(sheet), () => ({
    title: old?.title ?? '', kind: old?.kind ?? ('other' as DocKind), date: dateText(old?.date), place: placeValue(tree, old?.placeId), people: old?.people ?? (sheet.person ? [sheet.person] : []),
    author: old?.author ?? '', repository: old?.repository ?? '', url: old?.url ?? '', note: old?.note ?? '',
  }));
  const put = (patch: Partial<typeof d>) => set((o) => ({ ...o, ...patch }));
  const done = () => { clear(); closeSheet(); };
  const badUrl = !!d.url.trim() && !/^https?:\/\/\S+$/i.test(d.url.trim());
  const submit = () => {
    if (!d.title.trim() || badUrl) return;
    const id = old?.id ?? newId('d');
    save(old ? 'edit a document' : 'add a source', old ? 'Saved.' : `Added "${d.title.trim()}".`, (t) => {
      const placeId = placeFor(t, d.place.name, d.place.at), date = dateFrom(d.date, old?.date);
      const { date: _d, placeId: _p, author: _a, repository: _r, url: _u, note: _n, ...keep } = old ?? { id, files: [], added: nowIso(), title: '', kind: d.kind, people: [] };
      t.docs[id] = {
        ...keep, title: d.title.trim(), kind: d.kind, people: d.people, ...(date && { date }), ...(placeId && { placeId }),
        ...(d.author.trim() && { author: d.author.trim() }), ...(d.repository.trim() && { repository: d.repository.trim() }), ...(d.url.trim() && { url: d.url.trim() }), ...(d.note.trim() && { note: d.note.trim() }),
      };
      tidyPlaces(t);
    });
    done();
  };
  return (
    <Modal title={old ? 'Document details' : 'Add a source without a scan'} onClose={done} onSubmit={submit}
      footer={<><Button onClick={done}>Cancel</Button><Button kind="solid" type="submit" disabled={!d.title.trim() || badUrl}>Save</Button></>}
    >
      <Field label="Title"><input id="doc-title" type="text" data-autofocus={!old || undefined} value={d.title} onChange={(e) => put({ title: e.target.value })} /></Field>
      <Field label="Kind"><select id="doc-kind" value={d.kind} onChange={(e) => put({ kind: e.target.value as DocKind })}>{Object.entries(DOC_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <PeopleInput id="doc-people" label="Who it's about" value={d.people} onChange={(people) => put({ people })} />
      <div className="two">
        <DateInput id="doc-date" label="Date on it" value={d.date} onChange={(date) => put({ date })} />
        <PlaceInput id="doc-place" value={d.place} onChange={(place) => put({ place })} />
      </div>
      <div className="two">
        <Field label="Made by" optional><input id="doc-author" type="text" placeholder="Parish, office or writer" value={d.author} onChange={(e) => put({ author: e.target.value })} /></Field>
        <Field label="Where it's kept" optional><input id="doc-repository" type="text" placeholder="Archive, website or person" value={d.repository} onChange={(e) => put({ repository: e.target.value })} /></Field>
      </div>
      <Field label="Link" optional hint={badUrl ? 'Links start with https://' : undefined} bad={badUrl}><input id="doc-url" type="url" inputMode="url" value={d.url} onChange={(e) => put({ url: e.target.value })} /></Field>
      <Field label="Note" optional><textarea id="doc-note" rows={3} value={d.note} onChange={(e) => put({ note: e.target.value })} /></Field>
    </Modal>
  );
}

export function PlaceSheet({ sheet }: { sheet: Of<'place'> }) {
  const tree = useTree();
  const p = tree.places[sheet.place];
  const [d, set, clear] = useDraft(JSON.stringify(sheet), () => ({ name: p?.name ?? '', spot: { name: p?.now ?? '', ...(p?.lat !== undefined && { at: { lat: p.lat, lon: p.lon, via: p.via } }) } as PlaceValue }));
  const done = () => { clear(); closeSheet(); };
  if (!p) return null;
  const submit = () => {
    if (!d.name.trim()) return;
    save('edit a place', 'Saved.', (t) => {
      const x = t.places[p.id];
      x.name = d.name.trim();
      if (d.spot.at?.lat !== undefined && d.spot.at.lat !== p.lat) {
        Object.assign(x, { lat: d.spot.at.lat, lon: d.spot.at.lon, via: 'index' });
        delete x.guess;
      }
      if (d.spot.name.trim() && d.spot.name.trim() !== x.name) x.now = d.spot.name.trim();
      else delete x.now;
      if (x.guess) delete x.guess;
    });
    done();
  };
  return (
    <Modal title="Edit place" onClose={done} onSubmit={submit} footer={<><Button onClick={done}>Cancel</Button><Button kind="solid" type="submit" disabled={!d.name.trim()}>Save</Button></>}>
      <Field label="Name, as the records give it"><input id="place-name" type="text" value={d.name} onChange={(e) => set((o) => ({ ...o, name: e.target.value }))} /></Field>
      <PlaceInput id="place-now" label="Where that is today" value={d.spot} onChange={(spot) => set((o) => ({ ...o, spot }))} />
      <p className="quiet">{p.lat === undefined && !d.spot.at ? "This place isn't on the map yet. Pick a match above, or drop a pin on the map." : p.guess ? 'Several places share this name, so the largest was picked. Choose another above if that is wrong.' : 'Saving a different match moves its pin.'}</p>
    </Modal>
  );
}

export function MergeSheet({ sheet }: { sheet: Of<'merge'> }) {
  const tree = useTree();
  const p = tree.people[sheet.person];
  const [text, setText] = useState('');
  const [other, setOther] = useState<ID>();
  const alike = useMemo(() => Object.values(tree.people).filter((x) => x.id !== p.id && x.names.some((n) => p.names.some((m) => {
    const [a, b] = [words(n.given ?? '')[0], words(m.given ?? '')[0]];
    return a && b && givenNamesMatch(a, b) && words(n.surname ?? '').join() === words(m.surname ?? '').join();
  }))).slice(0, 6).map((x) => x.id), [tree, p]);
  const choices = (text.trim() ? findPeople(tree, text, 8, [p.id]) : alike).map((id) => personChoice(tree, id));
  const o = other ? tree.people[other] : undefined;
  const clash = o && (wouldLoop(tree, p.id, o.id) || wouldLoop(tree, o.id, p.id));
  const submit = () => {
    if (!o || clash) return;
    save('merge two people', `Joined two entries for ${displayName(p)}.`, (t) => mergePeople(t, o.id, p.id));
    closeSheet();
  };
  const facts = (id: ID) => {
    const x = tree.people[id], up = parentsOf(tree, id);
    return [lifespan(x), placeName(tree, x.events[0]?.placeId), [up.father, up.mother].filter(Boolean).map((r) => displayName(tree.people[r!.id])).join(' and '), plural(x.events.length, 'fact')].filter(Boolean).join(' · ');
  };
  return (
    <Modal title="Join two entries for the same person" onClose={closeSheet} onSubmit={submit} footer={<><Button onClick={closeSheet}>Cancel</Button><Button kind="solid" type="submit" disabled={!o || clash}>Join them</Button></>}>
      <div className="picked"><Avatar id={p.id} size={40} /><span><b>{displayName(p)}</b><small>{facts(p.id)}</small></span></div>
      <p>is the same person as</p>
      {o ? (
        <div className="picked"><Avatar id={o.id} size={40} /><span><b>{displayName(o)}</b><small>{facts(o.id)}</small></span><Button onClick={() => setOther(undefined)}>Change</Button></div>
      ) : (
        <div className="field"><label className="field-label" htmlFor="merge-with">Name</label><Combo id="merge-with" text={text} onText={setText} choices={choices} onPick={setOther} placeholder="Type a name" /></div>
      )}
      {clash ? <p className="hint bad">One of them descends from the other, so they can't be the same person.</p> : <p className="quiet">Every name, fact, story and document from both is kept. You can undo this.</p>}
    </Modal>
  );
}

export function RemovePersonSheet({ sheet }: { sheet: Of<'remove-person'> }) {
  const tree = useTree();
  const p = tree.people[sheet.person];
  if (!p) return null;
  const only = Object.values(tree.docs).filter((d) => d.people.length === 1 && d.people[0] === p.id).length;
  const remove = () => {
    closeSheet();
    go({ person: undefined, center: undefined });
    save(`remove ${displayName(p)}`, `Removed ${displayName(p)}.`, (t) => { removePerson(t, p.id); tidyPlaces(t); });
  };
  return (
    <Modal title={`Remove ${displayName(p)}?`} onClose={closeSheet} footer={<><Button onClick={closeSheet}>Keep</Button><Button kind="bad" onClick={remove}>Remove</Button></>}>
      <p>This takes away their {plural(p.events.length, 'fact')}, {plural(p.notes?.length ?? 0, 'note')} and family links.{only ? ` ${plural(only, 'document')} about them ${only === 1 ? 'stays' : 'stay'} in Documents.` : ''}</p>
      <p className="quiet">You can undo it until you close the page.</p>
    </Modal>
  );
}

export function RemoveDocSheet({ sheet }: { sheet: Of<'remove-doc'> }) {
  const tree = useTree();
  const doc = tree.docs[sheet.doc];
  if (!doc) return null;
  const remove = () => {
    closeSheet();
    go({ doc: undefined });
    save(`remove "${doc.title}"`, `Removed "${doc.title}".`, (t) => { removeDoc(t, doc.id); tidyPlaces(t); });
  };
  return (
    <Modal title="Remove this document?" onClose={closeSheet} footer={<><Button onClick={closeSheet}>Keep</Button><Button kind="bad" onClick={remove}>Remove</Button></>}>
      <p>"{doc.title}" and its transcription will be removed, and facts that cite it will lose that support. The facts themselves stay.</p>
      <p className="quiet">You can undo it until you close the page.</p>
    </Modal>
  );
}
