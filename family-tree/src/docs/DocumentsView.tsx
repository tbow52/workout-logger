import { FilePlus2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { go, useRoute } from '../app/route';
import { openSheet, usePhone } from '../app/ui';
import { pickFiles, SCANS, takeFiles } from '../files/take';
import { dateKey, formatDate } from '../model/dates';
import { DOC_KINDS } from '../model/events';
import { displayName, fold, words } from '../model/names';
import { placeName } from '../model/kinship';
import type { Doc, DocKind, ID, Tree } from '../model/types';
import { store, useTree } from '../store/store';
import { Button, canEdit, Empty, plural, Dots } from '../ui/kit';
import { DocThumb } from './DocThumb';
import { openFindings } from './findings';
import { pagesOf, useReading } from './reading';
import { Viewer } from './Viewer';

type Show = 'all' | 'unread' | 'review';

export default function DocumentsView() {
  const tree = useTree();
  const { doc } = useRoute();
  return doc && tree.docs[doc] ? <Viewer key={doc} doc={tree.docs[doc]} /> : <Gallery />;
}

const textsOf = (tree: Tree): Map<ID, string> => {
  const out = new Map<ID, string>();
  for (const t of Object.values(tree.texts)) out.set(t.docId, `${out.get(t.docId) ?? ''}\n${t.original}\n${t.english ?? ''}`);
  return out;
};

function Gallery() {
  const tree = useTree();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<DocKind | ''>('');
  const [show, setShow] = useState<Show>('all');
  const phone = usePhone();
  const texts = useMemo(() => textsOf(tree), [tree.texts]);
  const all = Object.values(tree.docs);
  const kinds = [...new Set(all.map((d) => d.kind))];
  const missing = [...new Set(all.flatMap((d) => d.missing ?? []))];
  const list = useMemo(() => {
    const typed = words(text), said = fold(text.trim());
    return Object.values(tree.docs).filter((d) => {
      if (kind && d.kind !== kind) return false;
      if (show === 'unread' && (texts.has(d.id) || !d.files.length)) return false;
      if (show === 'review' && !openFindings(d).length) return false;
      if (!typed.length) return true;
      const have = words(`${d.title} ${DOC_KINDS[d.kind]} ${placeName(tree, d.placeId)} ${d.people.map((p) => displayName(tree.people[p])).join(' ')} ${formatDate(d.date)}`);
      return typed.every((w) => have.some((h) => h.startsWith(w))) || (said.length > 2 && fold(texts.get(d.id) ?? '').includes(said));
    }).sort((a, b) => (a.files.length ? 0 : 1) - (b.files.length ? 0 : 1) || (dateKey(a.date) ?? Infinity) - (dateKey(b.date) ?? Infinity) || a.title.localeCompare(b.title));
  }, [tree, texts, text, kind, show]);
  const add = canEdit() && store().backend.canUpload && <Button kind="solid" icon={FilePlus2} onClick={() => void pickFiles(SCANS).then(takeFiles)}>{phone && Object.keys(tree.docs).length ? 'Add' : 'Add scans or photos'}</Button>;
  const bare = canEdit() && <Button onClick={() => openSheet({ type: 'doc' })}>Add a source without a scan</Button>;

  if (!all.length) {
    return (
      <section className="view" aria-label="Documents">
        <div className="scroll">
          <div className="first">
            <h1>Drop in old records</h1>
            <p>Certificates, church books, census pages, letters, photos. Pictures, PDFs and TIFFs all work, and a phone photo of a page is fine if the writing is sharp.</p>
            <p>Claude can then transcribe the page, handwriting included, translate it into English, and pick out names, dates and places. You decide which of those go on someone's profile, and each one keeps a link back to its page.</p>
            <div className="row">{add}{bare}</div>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="view" aria-label="Documents">
      <div className="toolbar wrap">
        <input id="docs-search" type="search" aria-label="Find a document" placeholder="Title, person, or words on the page" value={text} onChange={(e) => setText(e.target.value)} />
        {kinds.length > 1 && <label className="pick"><span className="sr">Kind</span><select id="docs-kind" value={kind} onChange={(e) => setKind(e.target.value as DocKind | '')}><option value="">All kinds</option>{kinds.map((k) => <option key={k} value={k}>{DOC_KINDS[k]}</option>)}</select></label>}
        <label className="pick"><span className="sr">Show</span><select id="docs-show" value={show} onChange={(e) => setShow(e.target.value as Show)}><option value="all">Read or not</option><option value="unread">Not read yet</option><option value="review">Facts to check</option></select></label>
        {!phone && <><span className="grow" />{add}</>}
      </div>
      <div className="scroll">
        <div className="list-head">
          <h1 className="list-title">{list.length === all.length ? plural(all.length, 'document') : `${list.length} of ${plural(all.length, 'document')}`}</h1>
          {phone && add}
        </div>
        {!list.length && <Empty title="No document matches" action={<Button onClick={() => { setText(''); setKind(''); setShow('all'); }}>Clear the filters</Button>} />}
        <ul className="gallery">{list.map((d) => <Card key={d.id} doc={d} read={texts.has(d.id)} />)}</ul>
        {missing.length > 0 && (
          <details className="missing">
            <summary>{plural(missing.length, 'file')} mentioned in your GEDCOM {missing.length === 1 ? "hasn't" : "haven't"} been added yet</summary>
            <p className="quiet">Drop them on this page. Each one goes to its place by file name.</p>
            <ul>{missing.slice(0, 200).map((m) => <li key={m}>{m}</li>)}</ul>
          </details>
        )}
        {bare && <div className="row">{bare}</div>}
      </div>
    </section>
  );
}

function Card({ doc: d, read }: { doc: Doc; read: boolean }) {
  const tree = useTree();
  const job = useReading();
  const open = openFindings(d).length;
  const pages = pagesOf(d).length;
  const state = job?.docId === d.id ? 'Being read…' : open ? `${plural(open, 'fact')} to check` : read ? 'Transcribed' : d.files.length ? '' : 'No scan';
  return (
    <li>
      <a href={`#documents-d-${d.id}`} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go({ view: 'documents', doc: d.id }); }}>
        <DocThumb doc={d} />
        <b>{d.title}</b>
        <small><Dots of={[DOC_KINDS[d.kind], formatDate(d.date, 'short'), pages > 1 && plural(pages, 'page')]} /></small>
        {(state || d.people.length > 0) && <small><Dots of={[state, d.people.slice(0, 2).map((p) => displayName(tree.people[p])).join(', ') + (d.people.length > 2 ? ` and ${d.people.length - 2} more` : '')]} /></small>}
      </a>
    </li>
  );
}
