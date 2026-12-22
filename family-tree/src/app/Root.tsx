import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from '../store/store';
import { Button } from '../ui/kit';
import { App } from './App';
import { openHome, openSample } from './open';
import { Toasts } from './Toasts';
import { Welcome } from './Welcome';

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
  const people = Object.keys(tree.people).length;
  if (phase === 'failed') {
    return (
      <Notice title="Your tree couldn't be loaded" say="Nothing has been lost. This is usually the connection.">
        <Button kind="solid" onClick={() => location.reload()}>Try again</Button>
        <Sample />
      </Notice>
    );
  }
  // A saved copy that looks empty might only be out of date, so wait for the real answer.
  if (phase === 'loading' || (!people && !confirmed)) return <Waiting />;
  return people ? <App /> : <Welcome />;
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
