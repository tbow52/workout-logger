import { BookOpenText, FileText, MapPin, Search as Glass, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { DOC_KINDS } from '../model/events';
import { allEvents, lifespan, relationLabel } from '../model/kinship';
import { displayName, fold, words } from '../model/names';
import type { Tree } from '../model/types';
import { useTree } from '../store/store';
import { Avatar, canEdit, openPerson, plural, type Icon } from '../ui/kit';
import { findPeople } from '../ui/inputs';
import { go, route } from './route';
import { openSheet, showSearch } from './ui';

interface Hit {
  key: string;
  group: string;
  label: string;
  hint?: string;
  person?: string;
  icon?: Icon;
  run: () => void;
}

/** The words around a match, so you can see why something was found. */
function around(text: string, typed: string): string {
  const at = fold(text).indexOf(fold(typed));
  if (at < 0) return '';
  const from = Math.max(0, at - 40);
  return `${from ? '…' : ''}${text.slice(from, at + typed.length + 60).replace(/\s+/g, ' ')}…`;
}

function find(tree: Tree, text: string): Hit[] {
  const typed = words(text);
  if (!typed.length) return [];
  const fits = (s: string) => {
    const have = words(s);
    return typed.every((w) => have.some((h) => h.startsWith(w)));
  };
  const said = fold(text.trim());
  const out: Hit[] = findPeople(tree, text, 7).map((id) => ({
    key: id, group: 'People', label: displayName(tree.people[id]), hint: [lifespan(tree.people[id]), relationLabel(tree, id)].filter(Boolean).join(' · '), person: id, run: () => openPerson(id),
  }));
  const pages = Object.values(tree.texts);
  const docs = Object.values(tree.docs).flatMap((d) => {
    const inTitle = fits(d.title);
    const page = inTitle || said.length < 3 ? undefined : pages.find((p) => p.docId === d.id && (fold(p.original).includes(said) || fold(p.english ?? '').includes(said)));
    if (!inTitle && !page) return [];
    const quote = page && (around(page.english ?? '', text.trim()) || around(page.original, text.trim()));
    return [{ d, inTitle, hint: quote || DOC_KINDS[d.kind] }];
  }).sort((a, b) => Number(b.inTitle) - Number(a.inTitle)).slice(0, 6);
  for (const { d, hint } of docs) out.push({ key: d.id, group: 'Documents', label: d.title, hint, icon: FileText, run: () => go({ view: 'documents', doc: d.id }) });
  for (const s of Object.values(tree.stories).filter((x) => fits(x.title) || (said.length > 2 && fold(x.text).includes(said))).slice(0, 4)) {
    out.push({ key: s.id, group: 'Stories', label: s.title, hint: around(s.text, text.trim()) || s.text.slice(0, 80), icon: BookOpenText, run: () => (s.people[0] && tree.people[s.people[0]] ? openPerson(s.people[0]) : openSheet({ type: 'story', story: s.id })) });
  }
  const places = Object.values(tree.places).filter((p) => fits(p.name)).slice(0, 4);
  if (places.length) {
    const events = allEvents(tree);
    for (const p of places) {
      const n = events.filter((e) => e.event.placeId === p.id).length;
      out.push({ key: p.id, group: 'Places', label: p.name, hint: plural(n, 'event'), icon: MapPin, run: () => { go({ view: 'map' }); setTimeout(() => window.dispatchEvent(new CustomEvent('family-place', { detail: p.id })), 300); } });
    }
  }
  if (canEdit() && text.trim().length > 1) out.push({ key: 'new', group: '', label: `Add "${text.trim()}" as a new person`, icon: UserPlus, run: () => openSheet({ type: 'add-person', name: text.trim() }) });
  return out;
}

export function Search() {
  const tree = useTree();
  const box = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const hits = useMemo(() => find(tree, text), [tree, text]);
  useEffect(() => {
    const d = box.current!;
    d.showModal();
    d.querySelector('input')?.focus();
    return () => d.close();
  }, []);
  const close = () => showSearch(false);
  const run = (h: Hit | undefined) => {
    if (!h) return;
    close();
    // The profile opens beside the view you're in, except over a document.
    if (h.person && route().doc) go({ doc: undefined }, 'replace');
    h.run();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setAt((n) => (n + 1) % Math.max(1, hits.length));
    else if (e.key === 'ArrowUp') setAt((n) => (n - 1 + hits.length) % Math.max(1, hits.length));
    else if (e.key === 'Enter') run(hits[at]);
    else return;
    e.preventDefault();
  };
  return (
    <dialog className="search" ref={box} aria-label="Search" onCancel={(e) => { e.preventDefault(); close(); }} onPointerDown={(e) => { if (e.target === box.current) close(); }}>
      <div className="search-in">
        <label className="search-box">
          <Glass size={20} aria-hidden />
          <input id="search" type="search" role="combobox" aria-expanded={hits.length > 0} aria-controls="search-hits" aria-activedescendant={hits[at] ? `hit-${at}` : undefined}
            aria-label="Search people, documents, places and stories" placeholder="Name, place, or words in a document" autoComplete="off" autoCorrect="off" spellCheck={false}
            value={text} onChange={(e) => { setText(e.target.value); setAt(0); }} onKeyDown={keys} />
          <button type="button" className="btn plain" onClick={close}>Close</button>
        </label>
        <div id="search-hits" role="listbox" aria-label="Results">
          {hits.map((h, i) => (
            <div key={h.key}>
              {h.group && h.group !== hits[i - 1]?.group && <h3>{h.group}</h3>}
              <div role="option" id={`hit-${i}`} aria-selected={i === at} className={`hit ${i === at ? 'on' : ''}`} onClick={() => run(h)} onPointerMove={() => setAt(i)}>
                {h.person ? <Avatar id={h.person} size={34} /> : h.icon && <span className="hit-icon"><h.icon size={18} aria-hidden /></span>}
                <span><b>{h.label}</b>{h.hint && <small>{h.hint}</small>}</span>
              </div>
            </div>
          ))}
          {text.trim() && !hits.length && <p className="quiet">Nothing found.</p>}
        </div>
      </div>
    </dialog>
  );
}
