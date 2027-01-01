import {
  BookOpenText, ChartGantt, Ellipsis, FileDown, FileUp, Images, KeyRound, MapPin, Pencil, Plus, Redo2, Search as SearchIcon, TreePine, Undo2, UserPlus, Users, ScrollText, X,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { FanView } from '../fan/FanView';
import { DropZone } from '../files/DropZone';
import { useIntake } from '../files/intake';
import { pickFiles, SCANS, takeFiles } from '../files/take';
import { Peek } from '../person/Peek';
import { Profile } from '../person/Profile';
import { undoStep } from '../person/forms';
import { useLocateEverything } from '../places/locateAll';
import { store, useStore } from '../store/store';
import { forgetStory, openStory, resumeStory, sagaOf, useStory } from '../story/open';
import { Button, canEdit, IconButton, Menu, plural, type Icon } from '../ui/kit';
import { PeopleView } from '../views/PeopleView';
import { isSample, leaveSample, openSample } from './open';
import { Overview, openQuestions } from './Overview';
import { go, useRoute, type View } from './route';
import { Search } from './Search';
import { Sheets } from './Sheets';
import { dropOldOffers, openSheet, showSearch, usePhone, useUi, useWide } from './ui';

const DocumentsView = lazy(() => import('../docs/DocumentsView'));
const TimelineView = lazy(() => import('../views/TimelineView'));
const MapView = lazy(() => import('../map/MapView'));

const FanIcon: Icon = ({ size = 20, strokeWidth = 1.9 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" aria-hidden>
    <path d="M2 18a10 10 0 0 1 20 0h-6.5a3.5 3.5 0 0 0-7 0zM12 8v6.5M4.93 10.93l4.6 4.6M19.07 10.93l-4.6 4.6" />
  </svg>
);
const TABS: { view: View; label: string; icon: Icon }[] = [
  { view: 'tree', label: 'Tree', icon: FanIcon },
  { view: 'people', label: 'People', icon: Users },
  { view: 'documents', label: 'Documents', icon: ScrollText },
  { view: 'timeline', label: 'Timeline', icon: ChartGantt },
  { view: 'map', label: 'Map', icon: MapPin },
];

export function App() {
  const { tree, step } = useStore();
  const { view, person, peek, doc } = useRoute();
  const phone = usePhone();
  const wide = useWide();
  const { search } = useUi();
  const { show } = useStory();
  useLocateEverything();
  useShortcuts();
  useEffect(() => dropOldOffers(step), [step]);
  useEffect(() => {
    document.title = tree.meta.tree.title;
  }, [tree.meta.tree.title]);

  const reading = view === 'documents' && !!doc;
  const open = person && !peek && !reading ? person : undefined;
  return (
    <div className="app">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to the content</a>
      <Header phone={phone} />
      {isSample() && (
        <div className="banner">
          <span>{phone ? 'A made-up family for trying things out. Nothing here is saved.' : 'This is a made-up family for trying things out. Nothing you change here is saved.'}</span>
          <Button onClick={leaveSample}>Back to my tree</Button>
        </div>
      )}
      {show === 'away' && (
        <div className="banner returns">
          <Button icon={BookOpenText} onClick={resumeStory}>Back to the story</Button>
          <IconButton label="Stay here" icon={X} onClick={forgetStory} />
        </div>
      )}
      <div className="body">
        <main id="main" tabIndex={-1}>
          <Suspense fallback={<p className="loading quiet">Loading…</p>}>
            {view === 'tree' && <FanView />}
            {view === 'people' && <PeopleView />}
            {view === 'documents' && <DocumentsView />}
            {view === 'timeline' && <TimelineView />}
            {view === 'map' && <MapView />}
          </Suspense>
          {view === 'tree' && !wide && <OverviewBar hidden={phone && !!person} />}
        </main>
        {wide && !reading && (person ? <aside className="panel" aria-label="Profile"><Profile id={person} key={person} /></aside>
          : view === 'tree' && <aside className="panel" aria-label="Overview"><Overview /></aside>)}
        {(phone || (!wide && view === 'map')) && person && peek && !reading && tree.people[person] && <Peek id={person} />}
        {!wide && open && <Cover phone={phone}><Profile id={open} key={open} /></Cover>}
      </div>
      {phone && <TabBar />}
      <Progress />
      {search && <Search />}
      <Sheets />
      <DropZone />
    </div>
  );
}

function Header({ phone }: { phone: boolean }) {
  const { tree, canUndo, canRedo } = useStore();
  const { view } = useRoute();
  const edit = canEdit();
  const upload = store().backend.canUpload;
  const saga = sagaOf(tree);
  const add = (kind: 'solid' | undefined) => edit && (
    <Menu
      label="Add" icon={Plus} kind={kind} text={phone ? undefined : 'Add'}
      items={[
        { label: 'Person', icon: UserPlus, run: () => openSheet({ type: 'add-person' }) },
        upload && { label: 'Documents or photos', hint: 'Pictures, PDFs or TIFFs', icon: Images, run: () => void pickFiles(SCANS).then(takeFiles) },
        { label: 'Story', icon: BookOpenText, run: () => openSheet({ type: 'story' }) },
        { label: 'GEDCOM file', hint: 'From Ancestry, MyHeritage and others', icon: FileUp, run: () => openSheet({ type: 'gedcom' }) },
      ]}
    />
  );
  return (
    <header className="top">
      <div className="top-title"><b>{tree.meta.tree.title}</b><SaveState /></div>
      {!phone && (
        <nav aria-label="Main">
          {TABS.map((t) => <Tab key={t.view} {...t} on={t.view === view} />)}
        </nav>
      )}
      <div className="top-tools">
        <IconButton label="Search (press /)" icon={SearchIcon} onClick={() => showSearch(true)} />
        {!phone && edit && <IconButton label={canUndo ? `Undo ${canUndo}` : 'Nothing to undo'} icon={Undo2} disabled={!canUndo} onClick={undoStep} />}
        {add('solid')}
        <Menu
          label="More" icon={Ellipsis}
          items={[
            saga && { label: 'The family story', hint: 'Watch it or read it', icon: BookOpenText, run: () => openStory(saga) },
            phone && edit && !!canUndo && { label: 'Undo', hint: canUndo, icon: Undo2, run: undoStep },
            !!canRedo && { label: 'Redo', hint: canRedo, icon: Redo2, run: () => void store().redo() },
            edit && { label: 'Back up or export', icon: FileDown, run: () => openSheet({ type: 'data' }) },
            edit && { label: 'Rename this tree', icon: Pencil, run: () => openSheet({ type: 'title' }) },
            !__PAGE__ && { label: 'Claude API key', icon: KeyRound, run: () => openSheet({ type: 'key' }) },
            isSample() ? { label: 'Back to my tree', icon: TreePine, run: leaveSample } : edit && { label: 'Open the sample family', hint: 'Your own tree stays as it is', icon: TreePine, run: () => void openSample() },
          ]}
        />
      </div>
    </header>
  );
}

const Tab = ({ view, label, icon: I, on }: { view: View; label: string; icon: Icon; on: boolean }) => (
  <a href={`#${view}`} aria-current={on ? 'page' : undefined} onClick={(e) => {
    if (e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    go(on ? { view, doc: undefined, person: undefined } : { view });
  }}>
    <I size={20} strokeWidth={on ? 2.2 : 1.8} aria-hidden /><span>{label}</span>
  </a>
);

const TabBar = () => {
  const { view } = useRoute();
  return <nav className="tabbar" aria-label="Main">{TABS.map((t) => <Tab key={t.view} {...t} on={t.view === view} />)}</nav>;
};

/** Says something only when there is something to say: while saving, or when saving isn't working. */
function SaveState() {
  const { save, phase } = useStore();
  const text = save === 'saved' || phase !== 'ready' || isSample() ? '' : {
    saving: 'Saving…', waiting: "Not saved yet. Trying again.", offline: "Not saved yet. You're offline.", full: 'Not saved: storage is full',
    readonly: "You can look but not edit", lost: 'Not saved. Reload the page.', 'too-big': 'Not saved: that entry is too long',
  }[save];
  return <small role="status" className={save === 'saving' ? '' : 'bad'}>{text}</small>;
}

function OverviewBar({ hidden }: { hidden: boolean }) {
  const { tree } = useStore();
  const n = Object.keys(tree.people).length, q = openQuestions(tree).length;
  return (
    <button type="button" className="overview-bar" style={hidden ? { visibility: 'hidden' } : undefined} onClick={() => openSheet({ type: 'overview' })}>
      <span><b>{canEdit() ? 'Fill in what you know' : 'About this tree'}</b><small>{[plural(n, 'person', 'people'), canEdit() && q > 0 && plural(q, 'open question')].filter(Boolean).join(', ')}</small></span>
      <span className="btn line" aria-hidden>Open</span>
    </button>
  );
}

/** On narrower screens the profile slides over the view. Escape puts it away. */
function Cover({ children, phone }: { children: ReactNode; phone: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return (
    <aside className={`cover ${phone ? 'full' : ''}`} aria-label="Profile" ref={box} tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape') go({ person: undefined }); }}>
      {children}
    </aside>
  );
}

function Progress() {
  const p = useIntake();
  if (!p) return null;
  return (
    <div className="progress" role="status">
      <span>Adding {p.total > 1 ? `${p.done + 1} of ${p.total}: ` : ''}{p.name}</span>
      <progress max={p.total} value={p.done + 0.5} />
    </div>
  );
}

function useShortcuts() {
  useEffect(() => {
    const hear = (e: KeyboardEvent) => {
      // The story has keys of its own.
      if (document.querySelector('.saga:not(.leaving)')) return;
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');
      const mod = e.metaKey || e.ctrlKey;
      if ((mod && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !mod)) {
        e.preventDefault();
        showSearch(true);
      } else if (mod && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        if (e.shiftKey) store().redo();
        else undoStep();
      }
    };
    window.addEventListener('keydown', hear);
    return () => window.removeEventListener('keydown', hear);
  }, []);
}

