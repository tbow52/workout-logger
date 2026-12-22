import {
  ArrowRight, Check, ChevronLeft, ChevronRight, CircleAlert, Copy, Ellipsis, ExternalLink, FilePlus2, FileUp, Languages, Pencil, ScanText, Square, Trash2, UserRound,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useClaude, type Claude } from '../ai/claude';
import { go } from '../app/route';
import { openSheet, toast, useDraft, usePhone, usePref } from '../app/ui';
import { addFiles } from '../files/intake';
import { openPdf, pageText } from '../files/pdf';
import { saveFile } from '../files/save';
import { pickFiles, SCANS } from '../files/take';
import { formatDate, parseDate } from '../model/dates';
import { DOC_KINDS, EVENTS, eventLabel } from '../model/events';
import { allEvents, lifespan, parentsOf, placeName, relationLabel, type PlacedEvent } from '../model/kinship';
import { displayName, firstName, fold, fullName } from '../model/names';
import { textId, type Doc, type Finding, type ID, type PageText, type Tree } from '../model/types';
import { save } from '../person/forms';
import { linkParent, linkPartner, setParentUnsure } from '../store/actions';
import { store, useTree } from '../store/store';
import { Avatar, Button, canEdit, copyText, IconButton, Menu, openPerson, plural, Segmented, Dots } from '../ui/kit';
import { Combo, findPeople, personChoice } from '../ui/inputs';
import {
  acceptFinding, applyName, doubtSettled, effectOf, isFact, likelyPeople, matchPeople, nameNews, openFindings, skipFinding, tiedTo, tieOf, type Tie, type Who,
} from './findings';
import { keepText, pagesOf, readPages, stopReading, useReading, useTrouble, workOnText } from './reading';
import { Stage } from './Stage';

type Tab = 'text' | 'facts' | 'about';

/** A scan next to its words. */
export function Viewer({ doc }: { doc: Doc }) {
  const tree = useTree();
  const phone = usePhone();
  const pages = useMemo(() => pagesOf(doc), [doc]);
  const [at, setAt] = useState(0);
  const now = pages[Math.min(at, pages.length - 1)];
  // An imported source can bring its text without a scan.
  const words = now ?? (tree.texts[textId(doc.id, 0, 1)] && { file: 0, page: 1 });
  const facts = openFindings(doc).length;
  const [tab, setTab] = useState<Tab>(words ? 'text' : 'about');
  const edit = canEdit();
  const file = now && doc.files[now.file];
  const isPicture = !!file?.type.startsWith('image/');
  useEffect(() => {
    if (at >= pages.length) setAt(Math.max(0, pages.length - 1));
  }, [at, pages.length]);

  const tabs: [Tab, string, number][] = [...(words ? [['text', 'Text', 0] as [Tab, string, number]] : []), ['facts', 'Facts found', facts], ['about', 'Details', 0]];
  const portrait = (p: ID) => save('set a portrait', `This is now ${firstName(tree.people[p])}'s picture.`, (t) => void (t.people[p].portrait = doc.id));
  return (
    <section className="view viewer" aria-label={doc.title}>
      <div className="viewer-bar">
        <IconButton label="Back to all documents" icon={ChevronLeft} onClick={() => go({ doc: undefined })} />
        <div className="viewer-title"><h1>{doc.title}</h1><small>{[DOC_KINDS[doc.kind], formatDate(doc.date), placeName(tree, doc.placeId)].filter(Boolean).join(' · ')}</small></div>
        {pages.length > 1 && (
          <div className="stepper" role="group" aria-label="Page">
            <IconButton label="Previous page" icon={ChevronLeft} disabled={at === 0} onClick={() => setAt(at - 1)} />
            <span aria-live="polite">{at + 1} of {pages.length}</span>
            <IconButton label="Next page" icon={ChevronRight} disabled={at >= pages.length - 1} onClick={() => setAt(at + 1)} />
          </div>
        )}
        <Menu label="More" icon={Ellipsis} items={[
          edit && { label: 'Edit details', icon: Pencil, run: () => openSheet({ type: 'doc', doc: doc.id }) },
          edit && store().backend.canUpload && { label: doc.files.length ? 'Add more pages' : 'Add the scan', icon: FilePlus2, run: () => void pickFiles(SCANS).then((f) => (f.length ? addFiles(f, { into: doc.id }) : [])) },
          ...(edit && isPicture ? doc.people.slice(0, 5).map((p) => ({ label: `Use as ${firstName(tree.people[p])}'s picture`, icon: UserRound, run: () => portrait(p) })) : []),
          !!file && { label: 'Save a copy of this file', icon: FileUp, run: () => void store().backend.readFile(file.key).then((b) => saveFile(/\.\w+$/.test(file.name) ? file.name.replace(/\.(tiff?|heic|heif|bmp)$/i, '.jpg') : `${file.name}.jpg`, b), () => toast("That scan couldn't be read.", { bad: true })) },
          edit && { label: 'Remove', icon: Trash2, bad: true, run: () => openSheet({ type: 'remove-doc', doc: doc.id }) },
        ]} />
      </div>
      <div className="viewer-body">
        {now ? <Stage doc={doc} file={now.file} page={now.page} title={`${doc.title}${pages.length > 1 ? `, page ${at + 1}` : ''}`} /> : !phone && <div className="stage none"><p className="quiet">There's no scan of this source yet.</p></div>}
        <div className="viewer-side">
          <div className="tabs" role="tablist" aria-label="About this document">
            {tabs.map(([t, label, n]) => <button key={t} type="button" role="tab" id={`doc-tab-${t}`} aria-selected={t === tab} aria-controls="doc-body" onClick={() => setTab(t)}>{label}{n > 0 && <small>{n}</small>}</button>)}
          </div>
          <div role="tabpanel" id="doc-body" aria-labelledby={`doc-tab-${tab}`} className="viewer-text">
            {tab === 'text' && words && <TextTab key={`${words.file}.${words.page}`} doc={doc} file={words.file} page={words.page} pages={pages} onFacts={() => setTab('facts')} />}
            {tab === 'facts' && <FactsTab doc={doc} />}
            {tab === 'about' && <AboutTab doc={doc} />}
          </div>
        </div>
      </div>
    </section>
  );
}

function TextTab({ doc, file, page, pages, onFacts }: { doc: Doc; file: number; page: number; pages: { file: number; page: number }[]; onFacts: () => void }) {
  const tree = useTree();
  const claude = useClaude();
  const job = useReading();
  const id = textId(doc.id, file, page);
  const kept = tree.texts[id];
  const [view, setView] = usePref<'english' | 'original' | 'both'>('text-view', 'english');
  const [draft, setDraft, clear] = useDraft<{ original: string; english: string } | null>(`text-${id}`, () => null);
  const inside = useTextInside(doc, file, page, !kept);
  const edit = canEdit();
  const mine = job?.docId === doc.id;
  const unread = pages.filter((p) => !tree.texts[textId(doc.id, p.file, p.page)]);
  const failed = useTrouble();
  const trouble = failed?.docId === doc.id && failed.file === file && failed.page === page && <p className="doubts" role="alert"><CircleAlert size={18} aria-hidden /><span>{failed.text}</span></p>;

  if (mine && job.todo[0]?.file === file && job.todo[0]?.page === page) return <Working job={job} />;
  if (draft) {
    const done = () => { setDraft(null); clear(); };
    const keep = () => {
      if (!draft.original.trim() && !draft.english.trim()) {
        if (kept) save('remove a transcription', 'Removed.', (t) => void delete t.texts[id]);
      } else {
        const { id: _i, at: _a, english: _e, ...rest } = kept ?? ({ docId: doc.id, file, page } as PageText);
        keepText(store(), { ...rest, original: draft.original.trim(), ...(draft.english.trim() && { english: draft.english.trim() }), by: 'you' });
        toast('Saved.');
      }
      done();
    };
    return (
      <div className="text-edit">
        <label className="field"><span className="field-label">What it says</span><textarea id="text-original" className="record" rows={12} value={draft.original} onChange={(e) => setDraft({ ...draft, original: e.target.value })} /></label>
        <label className="field"><span className="field-label">In English <span className="quiet">(optional)</span></span><textarea id="text-english" className="record" rows={8} value={draft.english} onChange={(e) => setDraft({ ...draft, english: e.target.value })} /></label>
        <div className="row"><Button kind="solid" onClick={keep}>Save</Button><Button onClick={done}>Cancel</Button></div>
      </div>
    );
  }
  const type = () => setDraft({ original: kept?.original ?? inside ?? '', english: kept?.english ?? '' });
  if (!kept) {
    return (
      <div className="unread">
        {mine ? <p className="quiet">Other pages are being read. This one {job.todo.some((t) => t.file === file && t.page === page) ? 'is in line.' : 'isn\'t in line.'}</p> : (
          <>
            <h2>{inside ? 'This page already holds its text' : 'Not transcribed yet'}</h2>
            {trouble}
            <ReadButtons doc={doc} file={file} page={page} claude={claude} inside={inside} unread={unread.length > 1 ? unread : undefined} />
            {edit && <div className="row"><Button icon={Pencil} onClick={type}>Type it myself</Button></div>}
          </>
        )}
        {inside && <Words text={inside} />}
      </div>
    );
  }
  const shown = kept.english ? view : 'original';
  const facts = openFindings(doc).length;
  const say = { claude: 'Read by Claude', ocr: 'Read by text recognition', pdf: 'Taken from the PDF', you: 'Typed by the family', import: 'From the file you imported' }[kept.by];
  return (
    <div className="transcript">
      {trouble}
      <p className="quiet">{[[kept.language, kept.script?.toLowerCase()].filter(Boolean).join(', '), say].filter(Boolean).join('. ')}.</p>
      {kept.doubts && <p className="doubts"><CircleAlert size={18} aria-hidden /><span>{kept.doubts}</span></p>}
      {kept.english && <Segmented label="Show" value={view} onChange={setView} options={[{ value: 'english', label: 'English' }, { value: 'original', label: 'Original' }, { value: 'both', label: 'Both' }]} />}
      {shown !== 'original' && <Words text={kept.english!} title={shown === 'both' ? 'English' : undefined} />}
      {shown !== 'english' && <Words text={kept.original} title={shown === 'both' ? 'Original' : undefined} lang />}
      <p className="quiet">{/\[(\?|illegible)\]/.test(kept.original) ? 'Marked words are uncertain or unreadable. ' : ''}{doc.files.length > 0 && 'Check names and dates against the scan before relying on them.'}</p>
      {facts > 0 && <Button kind="solid" icon={ArrowRight} onClick={onFacts}>Check {plural(facts, 'fact')} found here</Button>}
      <div className="row">
        <Button icon={Copy} onClick={() => void copyText([shown !== 'original' && kept.english, shown !== 'english' && kept.original].filter(Boolean).join('\n\n')).then((ok) => toast(ok ? 'Copied.' : "This page isn't allowed to copy. Select the text instead.", { bad: !ok }))}>Copy</Button>
        {edit && <Button icon={Pencil} onClick={type}>Correct it</Button>}
        {edit && claude && !mine && (kept.by === 'claude' && doc.files.length > 0
          ? <Button kind="plain" icon={ScanText} onClick={() => void readPages(claude, doc.id, [{ file, page }])}>Read it again</Button>
          : <Button kind="plain" icon={Languages} onClick={() => void workOnText(claude, doc.id, file, page, kept.original)}>Translate and find facts</Button>)}
      </div>
      {edit && claude && !mine && unread.length > 0 && <Button icon={ScanText} onClick={() => void readPages(claude, doc.id, unread)}>Read the other {plural(unread.length, 'page')}</Button>}
    </div>
  );
}

function ReadButtons({ doc, file, page, claude, inside, unread }: { doc: Doc; file: number; page: number; claude: Claude | null | undefined; inside?: string; unread?: { file: number; page: number }[] }) {
  if (!canEdit()) return <p className="quiet">Nobody has transcribed this page.</p>;
  const reads = claude && claude.pictures > 0;
  return (
    <>
      {inside ? <p>Claude can translate it if needed and pick out the names, dates and places.</p> : <p>Claude can transcribe print or handwriting in most languages, translate it into English, and pick out names, dates and places. It takes up to two minutes a page, and you can carry on elsewhere meanwhile.</p>}
      <div className="row">
        {inside && claude && <Button kind="solid" icon={Languages} onClick={() => void workOnText(claude, doc.id, file, page, inside)}>Translate and find facts</Button>}
        {inside && <Button onClick={() => { keepText(store(), { docId: doc.id, file, page, original: inside, by: 'pdf' }); toast('Saved with the document.'); }}>Keep the text as it is</Button>}
        {!inside && reads && <Button kind="solid" icon={ScanText} onClick={() => void readPages(claude, doc.id, [{ file, page }])}>Read with Claude</Button>}
        {!inside && reads && unread && <Button onClick={() => void readPages(claude, doc.id, unread)}>Read all {unread.length} pages</Button>}
        {!__PAGE__ && claude === null && <Button kind="solid" icon={ScanText} onClick={() => openSheet({ type: 'key' })}>Set up reading with Claude</Button>}
        {!__PAGE__ && !inside && <Button onClick={() => void readPages(null, doc.id, [{ file, page }])}>Read printed text offline</Button>}
      </div>
      {claude === undefined && <p className="quiet">Checking whether Claude is available…</p>}
      {__PAGE__ && claude === null && <p className="quiet">Claude isn't switched on for this page, so reading isn't available. Reload to be asked again.</p>}
      {claude && !reads && !inside && <p className="quiet">Claude can't look at pictures on this page. You can type or paste the text, and Claude can work from that.</p>}
      {!__PAGE__ && !inside && <p className="quiet">Offline reading handles clear English or German print. It can't read handwriting.</p>}
    </>
  );
}

function Working({ job }: { job: NonNullable<ReturnType<typeof useReading>> }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((now - job.since) / 1000));
  return (
    <div className="unread" role="status">
      <h2>{job.total > 1 ? `Reading page ${job.total - job.todo.length + 1} of ${job.total}` : 'Reading this page'}</h2>
      <p>{job.via === 'claude' ? 'Claude is working through the writing. Dense or faded pages take longest.' : 'Recognizing printed text in this browser.'}</p>
      <p className="quiet" aria-hidden>{s < 60 ? plural(s, 'second') : `${Math.floor(s / 60)} min ${s % 60} s`}</p>
      <div className="row"><Button icon={Square} onClick={stopReading}>Stop</Button></div>
    </div>
  );
}

/** Record text, with doubtful words marked so they catch the eye. */
export function Words({ text, title, lang }: { text: string; title?: string; lang?: boolean }) {
  return (
    <div className="words">
      {title && <h3>{title}</h3>}
      {text.split(/\n{2,}/).map((para, i) => (
        <p key={i} translate={lang ? 'no' : undefined}>
          {para.split(/(\S+ ?\[\?\]|\[illegible\])/g).map((bit, j) => (j % 2 ? <mark key={j}>{bit}</mark> : bit))}
        </p>
      ))}
    </div>
  );
}

/** Many PDFs from archives and newspapers already carry their text. */
function useTextInside(doc: Doc, file: number, page: number, wanted: boolean): string | undefined {
  const [text, setText] = useState<string>();
  const f = doc.files[file];
  useEffect(() => {
    if (!wanted || f?.type !== 'application/pdf') return;
    let live = true;
    void (async () => {
      const pdf = await openPdf(await store().backend.readFile(f.key));
      const found = await pageText(pdf, page);
      void pdf.loadingTask.destroy();
      if (live && found.length > 60) setText(found);
    })().catch(() => undefined);
    return () => void (live = false);
  }, [f?.key, f?.type, page, wanted]);
  return text;
}

/** What a reading found, one person at a time. Nothing goes on a profile until someone says so. */
function FactsTab({ doc }: { doc: Doc }) {
  const tree = useTree();
  const [who, setWho] = useState<Who>({});
  const open = openFindings(doc);
  const groups = useMemo(() => {
    const out = new Map<string, Finding[]>();
    for (const f of open) out.set(fold(f.person), [...(out.get(fold(f.person)) ?? []), f]);
    return [...out];
  }, [doc]);
  const cited = useMemo(() => allEvents(tree).filter((e) => e.event.cites?.some((c) => c.docId === doc.id)), [tree, doc.id]);
  /** Who each name turned out to be, including ones already dealt with. */
  const settled = useMemo(() => matchPeople(tree, doc, who), [tree, doc, who]);
  if (!groups.length) {
    return (
      <div className="unread">
        <h2>{cited.length ? `${plural(cited.length, 'fact')} on profiles from this document` : 'Nothing found yet'}</h2>
        {cited.length ? <Cited list={cited} /> : <p className="quiet">{Object.values(tree.texts).some((t) => t.docId === doc.id && t.by === 'claude') ? 'Claude found no names with dates or places here.' : 'Facts appear here once Claude has read the text.'}</p>}
        {canEdit() && <p className="quiet">You can also open a profile, add a fact, and pick this document as its source.</p>}
      </div>
    );
  }
  return (
    <div className="found">
      <p className="quiet">Read from the page, not proven. Compare each with the scan before adding it.</p>
      {groups.map(([key, list]) => <Found key={key} doc={doc} list={list} to={settled[key]} onWho={(id) => setWho({ ...who, [key]: id })} settled={settled} />)}
      {cited.length > 0 && <section><h2>Already on profiles</h2><Cited list={cited} /></section>}
    </div>
  );
}

function Found({ doc, list, to, onWho, settled }: { doc: Doc; list: Finding[]; to?: ID | 'new' | ''; onWho: (id: ID | 'new' | '') => void; settled: Who }) {
  const tree = useTree();
  const [off, setOff] = useState(() => new Set(list.filter((f) => !f.sure).map((f) => f.id)));
  const [text, setText] = useState('');
  /** Ticks someone has changed. The rest follow what seems likely. */
  const [ticks, setTicks] = useState<{ link?: boolean; doubt?: boolean; name?: boolean }>({});
  const name = list[0].person;
  const sure = list.every((f) => f.sure);
  const relation = list.find((f) => f.relation)?.relation;
  const tie = tieOf(relation);
  const otherId = tiedTo(tree, settled, fold(name), tie);
  const picked = to && to !== 'new' ? tree.people[to] : undefined;
  const linkable = tie && otherId && otherId !== to && !linked(tree, tie, to, otherId);
  const doubt = picked && doubtSettled(tree, tie, picked.id, otherId);
  const news = picked && nameNews(picked, name);
  const facts = list.filter(isFact), named = list.filter((f) => !isFact(f));
  const use = facts.filter((f) => !off.has(f.id));
  const on = { link: !!linkable && (ticks.link ?? true), doubt: !!doubt && (ticks.doubt ?? sure), name: !!news && (ticks.name ?? (news.kind === 'backs' ? sure : news.likely)) };
  const edit = canEdit();
  const flip = (id: ID) => setOff((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const say = (id: ID | undefined) => firstName(tree.people[id ?? '']);
  const add = () => {
    const done = use.length ? `Added ${plural(use.length, 'fact')} to ${picked ? displayName(picked) : name}.` : picked ? `Saved for ${displayName(picked)}.` : `Added ${name}.`;
    save(`add facts from "${doc.title}"`, done, (t) => {
      let id = to as ID | 'new';
      for (const f of [...named, ...use]) id = acceptFinding(t, doc.id, f.id, id) ?? id;
      // With every fact unticked, someone new can still be worth adding for the family link.
      if (id === 'new') id = acceptFinding(t, doc.id, facts[0].id, 'new', true)!;
      for (const f of facts) if (off.has(f.id)) skipFinding(t, doc.id, f.id, id);
      if (news && on.name) applyName(t, doc.id, id, news, sure);
      if (doubt && on.doubt) setParentUnsure(t, doubt.child, doubt.parent, false);
      if (!linkable || !on.link) return;
      if (tie.rel === 'child') linkParent(t, id, otherId, { unsure: !sure });
      else if (tie.rel === 'partner') linkPartner(t, id, otherId);
      else {
        if (t.people[id].sex === 'U') t.people[id].sex = tie.rel === 'father' ? 'M' : tie.rel === 'mother' ? 'F' : 'U';
        linkParent(t, otherId, id, { unsure: !sure });
      }
    });
  };
  const skip = () => save('skip facts', 'Skipped.', (t) => list.forEach((f) => skipFinding(t, doc.id, f.id)));
  const ready = !!to && (use.length > 0 || on.link || on.doubt || on.name || named.length > 0);
  return (
    <section className="found-who">
      <h2>{name}</h2>
      {relation && <p className="quiet">{relation}</p>}
      {named.map((f) => f.quote && <q key={f.id} translate="no">{f.quote}</q>)}
      {!sure && !facts.length && <p className="quiet">Rests on a word that's hard to read.</p>}
      {facts.length > 0 && <ul>
        {facts.map((f) => {
          const effect = picked && effectOf(tree, doc, f, picked.id);
          return (
            <li key={f.id}>
              <Tick on={!off.has(f.id)} flip={() => flip(f.id)} disabled={!edit}>
                <b>{f.type === 'other' && f.label ? f.label : EVENTS[f.type].label}</b> {[formatDate(parseDate(f.date)), f.place, f.detail].filter(Boolean).join(', ')}
                {f.quote && <q translate="no">{f.quote}</q>}
                {!f.sure && <small>Rests on a word that's hard to read. It will be marked as not confirmed.</small>}
                {effect?.kind === 'backs' && <small>{firstName(picked)}'s profile already says this. Adding it makes this document the source.</small>}
                {effect?.kind === 'differs' && <small>{firstName(picked)}'s profile says {effect.from}. Both are kept, this one marked as not confirmed.</small>}
              </Tick>
            </li>
          );
        })}
      </ul>}
      {edit && (
        <>
          <div className="field">
            <label className="field-label" htmlFor={`who-${list[0].id}`}>Who is this?</label>
            {picked || to === 'new' ? (
              <div className="picked">
                {picked ? <Avatar id={picked.id} size={38} /> : <span className="avatar blank" aria-hidden>+</span>}
                <span><b>{picked ? displayName(picked) : `${name}, as a new person`}</b>{picked && <small><Dots of={[lifespan(picked), relationLabel(tree, picked.id)]} /></small>}</span>
                <Button onClick={() => { onWho(''); setText(''); }}>Change</Button>
              </div>
            ) : (
              <Combo id={`who-${list[0].id}`} text={text} onText={setText} placeholder="Find in your tree"
                choices={[...(text.trim() ? findPeople(tree, text, 6) : likelyPeople(tree, name, doc.people)).map((p) => personChoice(tree, p) as { key: string; value: ID | 'new'; label: ReactNode; hint?: ReactNode }), { key: 'new', value: 'new' as const, label: `Add ${name} as a new person` }]}
                onPick={onWho} />
            )}
          </div>
          {news && (
            <Tick on={on.name} flip={() => setTicks({ ...ticks, name: !on.name })}>
              {news.kind === 'backs' ? `This confirms the name ${fullName(news.name)}` : `Also add the name ${fullName(news.name)}${news.name.kind === 'birth' ? ' as the name at birth' : news.name.kind === 'other' ? ' as another spelling' : ''}`}
            </Tick>
          )}
          {doubt && <Tick on={on.doubt} flip={() => setTicks({ ...ticks, doubt: !on.doubt })}>This confirms that {say(doubt.parent)} is {say(doubt.child)}'s {tree.people[doubt.parent].sex === 'M' ? 'father' : tree.people[doubt.parent].sex === 'F' ? 'mother' : 'parent'}</Tick>}
          {linkable && <Tick on={on.link} flip={() => setTicks({ ...ticks, link: !on.link })}>Also link as {say(otherId)}'s {tie.rel}</Tick>}
          <div className="row">
            <Button kind="solid" icon={Check} disabled={!ready} onClick={add}>{use.length ? `Add ${plural(use.length, 'fact')}` : picked ? 'Confirm' : 'Add'}</Button>
            <Button kind="plain" onClick={skip}>Skip</Button>
          </div>
        </>
      )}
    </section>
  );
}

const Tick = ({ on, flip, disabled, children }: { on: boolean; flip: () => void; disabled?: boolean; children: ReactNode }) => (
  <label className="tick"><input type="checkbox" checked={on} disabled={disabled} onChange={flip} /><span>{children}</span></label>
);

/** Whether a link exists already, or its place is taken by someone else. */
function linked(tree: Tree, tie: Tie, a: ID | 'new' | '' | undefined, b: ID): boolean {
  const child = tie.rel === 'child' ? a : b, parent = tie.rel === 'child' ? b : a;
  if (tie.rel === 'partner') return !!a && a !== 'new' && Object.values(tree.families).some((f) => f.partners.includes(a) && f.partners.includes(b));
  if (!child || child === 'new') return false;
  const up = parentsOf(tree, child);
  if (up.father?.id === parent || up.mother?.id === parent) return true;
  if (tie.rel === 'father') return !!up.father;
  if (tie.rel === 'mother') return !!up.mother;
  return !!up.father && !!up.mother;
}

function Cited({ list }: { list: PlacedEvent[] }) {
  const tree = useTree();
  return (
    <ul className="cited">
      {list.map(({ event: e, people }) => (
        <li key={e.id}>
          <button type="button" className="person-row" onClick={() => people[0] && openPerson(people[0])}>
            {people[0] && <Avatar id={people[0]} size={36} />}
            <span><b>{people.map((p) => displayName(tree.people[p])).join(' and ')}</b><small>{[eventLabel(e), e.detail, formatDate(e.date), placeName(tree, e.placeId)].filter(Boolean).join(', ')}</small></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function AboutTab({ doc }: { doc: Doc }) {
  const tree = useTree();
  const cited = useMemo(() => allEvents(tree).filter((e) => e.event.cites?.some((c) => c.docId === doc.id)), [tree, doc.id]);
  const rows: [string, ReactNode][] = [
    ['Kind', DOC_KINDS[doc.kind]], ['Date', formatDate(doc.date)], ['Place', placeName(tree, doc.placeId)], ['Made by', doc.author], ['Published', doc.publication], ['Kept at', doc.repository],
    ['Link', doc.url && /^https:\/\//i.test(doc.url) ? <a href={doc.url} target="_blank" rel="noreferrer">{new URL(doc.url).hostname} <ExternalLink size={14} aria-hidden /></a> : doc.url], ['Note', doc.note],
    ['Files', doc.files.map((f) => f.name).join(', ')], ['Not added yet', doc.missing?.join(', ')],
  ];
  return (
    <div className="about">
      <dl>{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {canEdit() && <div className="row"><Button icon={Pencil} onClick={() => openSheet({ type: 'doc', doc: doc.id })}>Edit details</Button></div>}
      {doc.people.length > 0 && (
        <section><h2>People</h2><ul>{doc.people.filter((p) => tree.people[p]).map((p) => (
          <li key={p}><button type="button" className="person-row" onClick={() => openPerson(p)}><Avatar id={p} size={38} /><span><b>{displayName(tree.people[p])}</b><small><Dots of={[lifespan(tree.people[p]), relationLabel(tree, p)]} /></small></span></button></li>
        ))}</ul></section>
      )}
      {cited.length > 0 && <section><h2>Facts this backs up</h2><Cited list={cited} /></section>}
    </div>
  );
}
