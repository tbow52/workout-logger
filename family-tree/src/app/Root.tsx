import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../store/store';
import { forgetStory, mayOpen, openAtStart, sagaOf, useStory } from '../story/open';
import { Button } from '../ui/kit';
import { App } from './App';
import { isSample, openHome, openSample } from './open';
import { Toasts } from './Toasts';
import { toast } from './ui';
import { Welcome } from './Welcome';

const StoryView = lazy(() => import('../story/StoryView'));

const opening = openHome();

/** Waits for the tree, and says so when that takes long or fails. */
export function Root() {
  const [open, setOpen] = useState<boolean>();
  useEffect(() => void opening.then(setOpen), []);
  if (open === undefined) return <Waiting />;
  if (!open) {
    return (
      <Notice title="Your tree can't be opened here" say="This page isn't allowed to use its storage. Reload it, and if you're asked whether it may keep data, choose to allow it.">
        <Button kind="solid" onClick={() => location.reload()}>Reload</Button>
        <Sample onOpen={() => setOpen(true)} />
      </Notice>
    );
  }
  return <><Opened /><Toasts /></>;
}

function Opened() {
  const { phase, confirmed, tree } = useStore();
  const { show } = useStory();
  const people = Object.keys(tree.people).length, saga = sagaOf(tree);
  // On a first visit the story comes before the tree. A copy saved before there was one can't say, so
  // the real answer gets a moment to arrive.
  const there = phase === 'ready' && people > 0;
  const [late, setLate] = useState(false), [decided, setDecided] = useState(false);
  const sure = there && (!!saga || confirmed || late || !mayOpen());
  useEffect(() => {
    if (!there || sure) return;
    const t = setTimeout(() => setLate(true), 2500);
    return () => clearTimeout(t);
  }, [there, sure]);
  useLayoutEffect(() => {
    if (!sure || decided) return;
    openAtStart(saga, isSample());
    setDecided(true);
  }, [sure, decided]);
  const telling = saga && (show === 'yes' || show === 'leaving');
  // The tree waits to be drawn until the story makes way for it, and then it stays.
  const drawn = useRef(false);
  if (decided && !(telling && show === 'yes')) drawn.current = true;
  if (phase === 'failed') {
    return (
      <Notice title="Your tree couldn't be loaded" say="Nothing has been lost. This is usually the connection.">
        <Button kind="solid" onClick={() => location.reload()}>Try again</Button>
        {!__VIEW__ && <Sample />}
      </Notice>
    );
  }
  // A saved copy that looks empty might only be out of date, so wait for the real answer.
  if (phase === 'loading' || (!people && !confirmed)) return <Waiting />;
  if (!people) return <Welcome />;
  if (!decided) return <Waiting />;
  return (
    <>
      {drawn.current && <div className="under" inert={!!telling}><App /></div>}
      {telling && <OrTheTree><Suspense fallback={<Waiting />}><StoryView saga={saga} /></Suspense></OrTheTree>}
    </>
  );
}

/** If the story can't be shown, nobody should be kept from the tree behind it. */
class OrTheTree extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override componentDidCatch() {
    forgetStory();
    toast("The story couldn't be opened. Reload the page to try again.", { bad: true });
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

const Sample = ({ onOpen }: { onOpen?: () => void }) => {
  const [busy, setBusy] = useState(false);
  return <Button disabled={busy} onClick={() => { setBusy(true); void openSample().then((ok) => (ok ? onOpen?.() : setBusy(false))); }}>{busy ? 'Opening…' : 'Look at the sample family'}</Button>;
};

function Waiting() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(t);
  }, []);
  return slow ? (
    <Notice title="Still opening your tree" say="The connection is slow. You can keep waiting, or try again.">
      <Button kind="solid" onClick={() => location.reload()}>Try again</Button>
    </Notice>
  ) : <div className="notice" role="status"><p className="quiet">Opening your family tree…</p></div>;
}

const Notice = ({ title, say, children }: { title: string; say: string; children: ReactNode }) => (
  <div className="notice"><h1>{title}</h1><p>{say}</p><div className="row">{children}</div></div>
);
