import {
  ArrowUpToLine, BadgeQuestionMark, BookOpenText, Camera, ChevronLeft, CircleCheck, Combine, Crosshair, FileCheck2, FilePlus2, Pencil, Plus, Sparkles, Square, Trash2, UsersRound, X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ClaudeError, useClaude, type Claude } from '../ai/claude';
import { lifeStory } from '../ai/story';
import { go, useRoute } from '../app/route';
import { openSheet, toast, useDraft, useWide } from '../app/ui';
import { showInChart } from '../fan/FanView';
import { addFiles } from '../files/intake';
import { formatDate, yearLabel, isOpenEnded, yearsBetween } from '../model/dates';
import { DOC_KINDS, EVENTS, eventLabel } from '../model/events';
import {
  birthLike, childrenOf, eventsOf, indexOf, lifespan, livingState, parentRefs, parentsOf, partnersOf, placeName, relationLabel, siblingsOf, startPair, startPerson, type PlacedEvent,
} from '../model/kinship';
import { birthName, displayName, firstName, fullName } from '../model/names';
import { newId, nowIso, type EventType, type ID, type Person, type Question, type Story } from '../model/types';
import { composeLife, factsPrint, missingFacts } from '../narrative/compose';
import { store, useTree } from '../store/store';
import { lineFill } from '../theme';
import { Avatar, Button, canEdit, Empty, IconButton, Menu, openPerson, Dots } from '../ui/kit';
import { DocThumb } from '../docs/DocThumb';
import { save } from './forms';
import { MiniFan } from './MiniFan';

type Tab = 'life' | 'stories' | 'sources' | 'notes';

export function Profile({ id }: { id: ID }) {
  const tree = useTree();
  const wide = useWide();
  const tab: Tab = useRoute().tab ?? 'life';
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.closest('.panel, .cover')?.scrollTo(0, 0);
  }, [id]);
  const p = tree.people[id];
  if (!p) {
    return <div className="panel-in"><Empty title="This person isn't in the tree" action={<Button onClick={() => go({ person: undefined })}>Close</Button>}>They may have been removed or joined with another entry.</Empty></div>;
  }
  const stories = indexOf(tree).storiesOf.get(id) ?? [];
  const docs = indexOf(tree).docsOf.get(id) ?? [];
  const questions = Object.values(tree.questions).filter((q) => q.people.includes(id));
  const edit = canEdit();
  const up = parentsOf(tree, id);
  const maiden = birthName(p);
  const others = p.names.slice(1).filter((n) => n !== maiden);
  const tabs: [Tab, string, number][] = [['life', 'Life', 0], ['stories', 'Stories', stories.length], ['sources', 'Sources', docs.length], ['notes', 'Notes', (p.notes?.length ?? 0) + questions.filter((q) => !q.done).length]];

  return (
    <article className="panel-in profile" ref={top} aria-label={displayName(p)}>
      <div className="profile-bar">
        {wide ? <span /> : <Button kind="plain" icon={ChevronLeft} onClick={() => go({ person: undefined })}>Back</Button>}
        <div className="row">
          {edit && <IconButton label="Edit name and details" icon={Pencil} onClick={() => openSheet({ type: 'names', person: id })} />}
          <Menu label="More" icon={DotsIcon} items={[
            { label: 'Show in the chart', icon: Crosshair, run: () => showInChart(id) },
            { label: 'Center the chart here', icon: ArrowUpToLine, run: () => go({ view: 'tree', center: id === startPerson(tree) ? undefined : id, person: id, peek: true }) },
            edit && id !== startPerson(tree) && { label: 'Start the whole tree here', hint: 'Changes the four colored lines for everyone', icon: CircleCheck, run: () => save('change the starting person', `The tree now starts from ${firstName(p)}.`, (t) => { t.meta.tree.rootId = id; delete t.meta.tree.start; }) },
            edit && !!up.father && !!up.mother && !(id === tree.meta.tree.rootId && startPair(tree)) && { label: 'Start the tree from their parents', hint: 'Puts both parents in the middle, side by side', icon: UsersRound, run: () => save('change where the tree starts', `The tree now starts from ${firstName(tree.people[up.father!.id])} and ${firstName(tree.people[up.mother!.id])}.`, (t) => { t.meta.tree.rootId = id; t.meta.tree.start = 'parents'; }) },
            edit && { label: 'Join with a duplicate', icon: Combine, run: () => openSheet({ type: 'merge', person: id }) },
            edit && { label: 'Remove from the tree', icon: Trash2, bad: true, run: () => openSheet({ type: 'remove-person', person: id }) },
          ]} />
          {wide && <IconButton label="Close" icon={X} onClick={() => go({ person: undefined })} />}
        </div>
      </div>
      <header className="profile-head">
        <Portrait p={p} />
        <div>
          <h1>{displayName(p)}</h1>
          {maiden && <p>born {fullName({ given: maiden.given === p.names[0].given ? undefined : maiden.given, surname: maiden.surname })}{maiden.unsure && <Unsure />}</p>}
          {others.length > 0 && <p className="quiet">also {others.map((n) => (n.unsure ? 'maybe ' : '') + fullName(n)).join(', ')}</p>}
          <p className="quiet"><Dots of={[relationLabel(tree, id), lifespan(p) || (livingState(p) === 'yes' ? 'living' : '')]} /></p>
        </div>
        <MiniFan id={id} />
      </header>
      <div className="tabs" role="tablist" aria-label="Profile">
        {tabs.map(([t, label, n]) => (
          <button key={t} type="button" role="tab" id={`tab-${t}`} aria-selected={t === tab} aria-controls="tab-body" onClick={() => go({ tab: t === 'life' ? undefined : t }, 'replace')}>{label}{n > 0 && <small>{n}</small>}</button>
        ))}
      </div>
      <div role="tabpanel" id="tab-body" aria-labelledby={`tab-${tab}`} className="tab-body">
        {tab === 'life' && <Life p={p} />}
        {tab === 'stories' && <Stories id={id} stories={stories} />}
        {tab === 'sources' && <Sources p={p} />}
        {tab === 'notes' && <Notes p={p} questions={questions} />}
      </div>
    </article>
  );
}

const DotsIcon = ({ size = 20 }: { size?: number | string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
);

export const Unsure = ({ children = 'Not confirmed' }: { children?: ReactNode }) => <span className="tag"><BadgeQuestionMark size={14} aria-hidden />{children}</span>;

/** The portrait, which is also how you set one. */
function Portrait({ p }: { p: Person }) {
  const tree = useTree();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!store().backend.canUpload) return <Avatar id={p.id} size={76} />;
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const [doc] = await addFiles([file], { people: [p.id], kind: 'photo', title: `Photo of ${displayName(p)}`, portraitOf: p.id });
    setBusy(false);
    if (doc) toast(`Added a photo of ${firstName(p)}.`);
  };
  return (
    <button type="button" className="portrait" onClick={() => input.current?.click()} aria-label={p.portrait && tree.docs[p.portrait] ? 'Change photo' : 'Add a photo'} disabled={busy}>
      <Avatar id={p.id} size={76} />
      <i aria-hidden><Camera size={15} /></i>
      <input ref={input} id="portrait-file" type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
    </button>
  );
}

function Life({ p }: { p: Person }) {
  const tree = useTree();
  const events = eventsOf(tree, p.id);
  const edit = canEdit();
  const born = birthLike(p), dead = livingState(p) === 'no';
  const has = (t: EventType) => events.some((e) => e.event.type === t);
  const partners = partnersOf(tree, p.id);
  const ideas = ([
    !has('birth') && 'birth', dead && !has('death') && 'death', dead && !has('burial') && 'burial', partners.length > 0 && !has('marriage') && 'marriage',
    !has('occupation') && 'occupation', !has('residence') && 'residence',
  ] as (EventType | false)[]).filter((x): x is EventType => !!x).slice(0, 4);
  return (
    <>
      <LifeText id={p.id} />
      <section>
        <h2>Facts</h2>
        {events.length > 0 && <ol className="facts">{events.map((e) => <Fact key={e.event.id} at={e} who={p.id} born={born} />)}</ol>}
        {!events.length && !edit && <p className="quiet">No dates or places recorded yet.</p>}
        {edit && (
          <div className="ideas">
            {ideas.map((t) => <button key={t} type="button" className="chip add" onClick={() => openSheet({ type: 'event', person: p.id, as: t })}><Plus size={15} aria-hidden />{EVENTS[t].label}</button>)}
            <button type="button" className="chip add" onClick={() => openSheet({ type: 'event', person: p.id })}><Plus size={15} aria-hidden />{ideas.length ? 'Something else' : 'Add a fact'}</button>
          </div>
        )}
      </section>
      <FamilySection p={p} />
    </>
  );
}

function Fact({ at, who, born }: { at: PlacedEvent; who: ID; born: ReturnType<typeof birthLike> }) {
  const tree = useTree();
  const { event: e, familyId } = at;
  const line = indexOf(tree).lineOf.get(who);
  const other = at.people.find((x) => x !== who);
  const place = placeName(tree, e.placeId);
  const age = e !== born && e.date && born?.date && (e.type === 'death' || !isOpenEnded(e.date)) ? yearsBetween(born.date, e.date) : undefined;
  const docs = (e.cites ?? []).filter((c) => tree.docs[c.docId]);
  return (
    <li>
      <span className="year">{yearLabel(e.date) || '–'}</span>
      <i className="dot" style={{ background: e.unsure ? 'transparent' : lineFill(line), borderColor: e.unsure ? 'var(--ink)' : 'transparent' }} />
      <div>
        <b>{eventLabel(e)}{familyId && other ? <> with <a href={`#tree-p-${other}`} onClick={(x) => { x.preventDefault(); openPerson(other); }}>{displayName(tree.people[other])}</a></> : ''}</b>
        {e.unsure && <Unsure />}
        {e.detail && <span>{e.detail}</span>}
        <span className="quiet">{[formatDate(e.date) || 'Date not known', age && age.years > 0 && age.years < 120 && `${age.exact ? '' : 'about '}${age.years} years old`].filter(Boolean).join(', ')}</span>
        {place && <a className="quiet" href="#map" onClick={(x) => { x.preventDefault(); go({ view: 'map', person: who, peek: true }); }}>{place}</a>}
        {e.note && <span className="note-line">{e.note}</span>}
        {docs.map((c) => (
          <a key={c.docId} className="cite" href={`#documents-d-${c.docId}`} onClick={(x) => { x.preventDefault(); go({ view: 'documents', doc: c.docId }); }}>
            <FileCheck2 size={15} aria-hidden /><span>{tree.docs[c.docId].title}{c.page ? `, ${c.page}` : ''}{c.quote && <q>{c.quote}</q>}</span>
          </a>
        ))}
      </div>
      {canEdit() && <IconButton label={`Edit ${eventLabel(e).toLowerCase()}`} icon={Pencil} size={16} onClick={() => openSheet({ type: 'event', ...(familyId ? { family: familyId } : { person: who }), event: e.id })} />}
    </li>
  );
}

function FamilySection({ p }: { p: Person }) {
  const tree = useTree();
  const edit = canEdit();
  const refs = parentRefs(tree, p.id);
  const parents = parentsOf(tree, p.id);
  const partners = partnersOf(tree, p.id);
  const siblings = siblingsOf(tree, p.id);
  const kids = childrenOf(tree, p.id);
  const kindOf = (r: (typeof refs)[number]) => ({ birth: '', adopted: 'adoptive ', foster: 'foster ', step: 'step' })[r.kind];
  const add = (rel: 'father' | 'mother' | 'partner' | 'child' | 'sibling', label: string) => (
    <button key={rel} type="button" className="chip add" onClick={() => openSheet({ type: 'add-person', rel, of: p.id })}><Plus size={15} aria-hidden />{label}</button>
  );
  return (
    <section>
      <h2>Family</h2>
      {refs.length > 0 && <Group title="Parents">{refs.map((r) => <Relative key={r.id} id={r.id} say={`${kindOf(r)}${tree.people[r.id].sex === 'M' ? 'father' : tree.people[r.id].sex === 'F' ? 'mother' : 'parent'}`} unsure={r.unsure} link={{ of: p.id, rel: 'parent' }} />)}</Group>}
      {partners.length > 0 && <Group title={partners.length > 1 ? 'Partners' : 'Partner'}>{partners.map((x) => <Relative key={x.id} id={x.id} say={marriageLine(tree.families[x.familyId].events)} link={{ of: p.id, rel: 'partner' }} />)}</Group>}
      {kids.length > 0 && <Group title="Children">{kids.map((c) => <Relative key={c} id={c} unsure={parentRefs(tree, c).some((r) => r.id === p.id && r.unsure)} say={partners.length > 1 ? otherParent(c) : ''} link={{ of: p.id, rel: 'child' }} />)}</Group>}
      {siblings.length > 0 && <Group title="Brothers and sisters">{siblings.map((s) => <Relative key={s.id} id={s.id} say={s.half ? 'half-sibling' : ''} />)}</Group>}
      {!refs.length && !partners.length && !kids.length && !siblings.length && !edit && <p className="quiet">No relatives linked yet.</p>}
      {edit && <div className="ideas">{!parents.father && add('father', 'Father')}{!parents.mother && add('mother', 'Mother')}{add('partner', 'Partner')}{add('child', 'Child')}{add('sibling', 'Sibling')}</div>}
    </section>
  );
  function otherParent(c: ID) {
    const o = parentRefs(tree, c).find((r) => r.id !== p.id);
    return o ? `with ${firstName(tree.people[o.id])}` : '';
  }
}

const marriageLine = (events: { type: EventType; date?: Parameters<typeof formatDate>[0] }[]): string => {
  const wed = events.find((e) => e.type === 'marriage'), split = events.find((e) => e.type === 'divorce');
  return [wed && `married${wed.date ? ` ${yearLabel(wed.date)}` : ''}`, split && `divorced${split.date ? ` ${yearLabel(split.date)}` : ''}`].filter(Boolean).join(', ');
};

const Group = ({ title, children }: { title: string; children: ReactNode }) => <div className="group"><h3>{title}</h3><ul>{children}</ul></div>;

function Relative({ id, say, unsure, link }: { id: ID; say?: string; unsure?: boolean; link?: { of: ID; rel: 'parent' | 'partner' | 'child' } }) {
  const tree = useTree();
  const p = tree.people[id];
  return (
    <li>
      <button type="button" className="person-row" onClick={() => openPerson(id)}>
        <Avatar id={id} size={40} />
        <span><b>{displayName(p)}</b><small><Dots of={[say, lifespan(p)]} /></small></span>
        {unsure && <Unsure />}
      </button>
      {link && canEdit() && <IconButton label={`Edit the link to ${displayName(p)}`} icon={Pencil} size={16} onClick={() => openSheet({ type: 'link', person: link.of, other: id, rel: link.rel })} />}
    </li>
  );
}

/** The life summary: composed from facts, or a story someone or Claude has written from them. */
function LifeText({ id }: { id: ID }) {
  const tree = useTree();
  const claude = useClaude();
  const kept = tree.narratives[id];
  const plain = useMemo(() => composeLife(tree, id), [tree, id]);
  const print = useMemo(() => factsPrint(tree, id), [tree, id]);
  const missing = missingFacts(tree, id);
  const [draft, setDraft, clear] = useDraft<string | null>(`narrative-${id}`, () => null);
  const { sofar, run, stop } = useWriting();
  const edit = canEdit();
  const name = firstName(tree.people[id]);
  const stale = kept && kept.basis !== print;

  const write = (c: Claude) => run((signal, onText) => lifeStory(c, tree, id, signal, onText), (text) => {
    save(`write ${name}'s story`, 'Saved. Check it against what you know.', (t) => void (t.narratives[id] = { id, text, by: 'claude', basis: print, at: nowIso() }));
  });
  const keep = () => {
    const text = draft?.trim();
    save(text ? `edit ${name}'s story` : `remove ${name}'s story`, 'Saved.', (t) => {
      if (text) t.narratives[id] = { id, text, by: 'you', basis: print, at: nowIso() };
      else delete t.narratives[id];
    });
    clear();
    setDraft(null);
    clear();
  };

  if (draft !== null) {
    return (
      <section className="life-text">
        <textarea id="life-edit" aria-label={`${name}'s story`} rows={12} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <p className="quiet">Leave it empty to go back to the summary made from the facts.</p>
        <div className="row"><Button kind="solid" onClick={keep}>Save</Button><Button onClick={() => { setDraft(null); clear(); }}>Cancel</Button></div>
      </section>
    );
  }
  if (sofar !== undefined) {
    return (
      <section className="life-text" aria-busy>
        {sofar ? sofar.split(/\n{2,}/).map((x, i) => <p key={i}>{x}</p>) : <p className="quiet">Thinking about what's recorded for {name}…</p>}
        <div className="row"><Button icon={Square} onClick={stop}>Stop</Button></div>
      </section>
    );
  }
  const text = kept ? kept.text.split(/\n{2,}/) : plain;
  return (
    <section className="life-text">
      {text.map((x, i) => <p key={i}>{x}</p>)}
      {!kept && missing.length > 0 && <p className="quiet">Still missing: {missing.join(', ')}.</p>}
      {kept && <p className="quiet">{kept.by === 'claude' ? "Written by Claude from this profile's facts." : 'Written by the family.'}{stale ? ' Facts have changed since.' : ''}</p>}
      {edit && (
        <div className="row">
          {claude && <Button icon={Sparkles} onClick={() => write(claude)}>{kept ? 'Write it again with Claude' : 'Write this up with Claude'}</Button>}
          {claude === null && !__PAGE__ && <Button icon={Sparkles} onClick={() => openSheet({ type: 'key' })}>Write this up with Claude</Button>}
          <Button kind="plain" icon={Pencil} onClick={() => setDraft(text.join('\n\n'))}>{kept ? 'Edit' : 'Write your own'}</Button>
        </div>
      )}
    </section>
  );
}

/** Runs one piece of writing at a time, showing the text as it arrives. */
export function useWriting() {
  const [sofar, setSofar] = useState<string>();
  const control = useRef<AbortController>(null);
  useEffect(() => () => control.current?.abort(), []);
  const run = async (ask: (signal: AbortSignal, onText: (s: string) => void) => Promise<string>, done: (text: string) => void) => {
    const mine = (control.current = new AbortController());
    setSofar('');
    try {
      const text = await ask(mine.signal, setSofar);
      if (text) done(text);
    } catch (e) {
      const err = e instanceof ClaudeError ? e : new ClaudeError('offline');
      if (err.kind !== 'stopped') toast(err.message, { bad: true });
    } finally {
      if (control.current === mine) setSofar(undefined);
    }
  };
  return { sofar, run, stop: () => { control.current?.abort(); setSofar(undefined); } };
}

function Stories({ id, stories }: { id: ID; stories: Story[] }) {
  const tree = useTree();
  const name = firstName(tree.people[id]);
  const write = canEdit() && <Button icon={BookOpenText} kind={stories.length ? 'line' : 'solid'} onClick={() => openSheet({ type: 'story', person: id })}>Write down a story</Button>;
  if (!stories.length) return <Empty title={`No stories about ${name} yet`} action={write}>What do people remember? A habit, a saying, how they met someone. Note who told it.</Empty>;
  return (
    <>
      {stories.map((s) => <StoryCard key={s.id} s={s} />)}
      {write && <div className="row">{write}</div>}
    </>
  );
}

export function StoryCard({ s }: { s: Story }) {
  const tree = useTree();
  const more = [s.teller && `told by ${s.teller}`, formatDate(s.date), placeName(tree, s.placeId)].filter(Boolean);
  return (
    <article className="story">
      <header><h3>{s.title}</h3>{canEdit() && <IconButton label="Edit story" icon={Pencil} size={16} onClick={() => openSheet({ type: 'story', story: s.id })} />}</header>
      {s.text.split(/\n+/).map((x, i) => <p key={i}>{x}</p>)}
      {more.length > 0 && <p className="quiet"><Dots of={more} /></p>}
    </article>
  );
}

const proofSummary = (all: number, bare: string[]): string => {
  if (!bare.length) return all === 1 ? 'The one fact here is backed by a document.' : 'Every fact here is backed by a document.';
  if (bare.length === all) return all === 1 ? `The one fact here, ${bare[0]}, has no document yet.` : `None of the ${all} facts here has a document yet.`;
  return `${bare.length} of ${all} facts ${bare.length === 1 ? 'has' : 'have'} no document yet: ${[...new Set(bare)].slice(0, 5).join(', ')}.`;
};

function Sources({ p }: { p: Person }) {
  const tree = useTree();
  const docs = indexOf(tree).docsOf.get(p.id) ?? [];
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const facts = eventsOf(tree, p.id);
  const bare = facts.filter(({ event: e }) => !e.cites?.length);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const added = await addFiles([...files], { people: [p.id] });
    setBusy(false);
    if (added.length === 1) go({ view: 'documents', doc: added[0] });
  };
  const add = canEdit() && (
    <div className="row">
      {store().backend.canUpload && <Button kind={docs.length ? 'line' : 'solid'} icon={FilePlus2} disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Adding…' : 'Add scans or photos'}</Button>}
      <Button kind={docs.length ? 'plain' : 'line'} onClick={() => openSheet({ type: 'doc', person: p.id })}>Add a source without a scan</Button>
      <input ref={input} id="source-files" type="file" multiple accept="image/*,application/pdf,.tif,.tiff,.heic" hidden onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} />
    </div>
  );
  return (
    <>
      {docs.length ? (
        <ul className="doc-list">
          {docs.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => go({ view: 'documents', doc: d.id })}>
                <DocThumb doc={d} />
                <span><b>{d.title}</b><small><Dots of={[DOC_KINDS[d.kind], formatDate(d.date)]} /></small></span>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty title={`No documents for ${firstName(p)} yet`}>Certificates, census pages, letters, photos. Each one can back up facts on this profile.</Empty>}
      {add}
      {facts.length > 0 && <p className="quiet">{proofSummary(facts.length, bare.map((b) => eventLabel(b.event).toLowerCase()))}</p>}
    </>
  );
}

function Notes({ p, questions }: { p: Person; questions: Question[] }) {
  const [text, setText, clear] = useDraft(`note-${p.id}`, () => '');
  const [editing, setEditing] = useState<ID>();
  const edit = canEdit();
  const add = () => {
    if (!text.trim()) return;
    save('add a note', 'Note added.', (t) => {
      const x = t.people[p.id];
      if (editing) x.notes = x.notes?.map((n) => (n.id === editing ? { ...n, text: text.trim(), at: nowIso() } : n));
      else x.notes = [...(x.notes ?? []), { id: newId('n'), text: text.trim(), at: nowIso() }];
    });
    setText('');
    clear();
    setEditing(undefined);
  };
  return (
    <>
      <section>
        <h2>Notes</h2>
        {(p.notes ?? []).map((n) => (
          <div key={n.id} className="note">
            <p>{n.text}</p>
            {edit && (
              <span className="row">
                <IconButton label="Edit note" icon={Pencil} size={16} onClick={() => { setEditing(n.id); setText(n.text); }} />
                <IconButton label="Remove note" icon={Trash2} size={16} onClick={() => save('remove a note', 'Note removed.', (t) => {
                  const x = t.people[p.id];
                  x.notes = x.notes?.filter((o) => o.id !== n.id);
                  if (!x.notes?.length) delete x.notes;
                })} />
              </span>
            )}
          </div>
        ))}
        {!p.notes?.length && !edit && <p className="quiet">No notes yet.</p>}
        {edit && (
          <div className="note-new">
            <textarea id="note-text" aria-label="Note" rows={3} placeholder="Research so far, hunches, where records are kept" value={text} onChange={(e) => setText(e.target.value)} />
            <div className="row"><Button kind="solid" disabled={!text.trim()} onClick={add}>{editing ? 'Save note' : 'Add note'}</Button>{editing && <Button onClick={() => { setEditing(undefined); setText(''); clear(); }}>Cancel</Button>}</div>
          </div>
        )}
      </section>
      {(edit || questions.length > 0) && (
        <section>
          <h2>Still to find out</h2>
          <QuestionList list={questions} />
          {edit && <div className="ideas"><button type="button" className="chip add" onClick={() => openSheet({ type: 'question', person: p.id })}><Plus size={15} aria-hidden />Question</button></div>}
        </section>
      )}
    </>
  );
}

export function QuestionList({ list, people }: { list: Question[]; people?: boolean }) {
  const tree = useTree();
  if (!list.length) return <p className="quiet">Nothing open.</p>;
  const sorted = [...list].sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.added.localeCompare(b.added));
  return (
    <ul className="questions">
      {sorted.map((q) => (
        <li key={q.id} className={q.done ? 'done' : ''}>
          <button type="button" onClick={() => (canEdit() ? openSheet({ type: 'question', question: q.id }) : q.people[0] && openPerson(q.people[0]))}>
            {q.done ? <CircleCheck size={19} aria-hidden /> : <BadgeQuestionMark size={19} aria-hidden />}
            <span><b>{q.text}</b>{q.answer ? <small>{q.answer}</small> : q.why && <small>{q.why}</small>}{people && q.people.length > 0 && <small>{q.people.filter((x) => tree.people[x]).map((x) => displayName(tree.people[x])).join(', ')}</small>}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
