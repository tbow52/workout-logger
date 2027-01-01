import { FileUp } from 'lucide-react';
import { useState } from 'react';
import { DropZone } from '../files/DropZone';
import { pickFiles, takeFiles } from '../files/take';
import { addPerson } from '../store/actions';
import { store } from '../store/store';
import { Button, canEdit, Field } from '../ui/kit';
import { openSample } from './open';
import { Sheets } from './Sheets';

/** What a brand new tree shows. */
export function Welcome() {
  const [given, setGiven] = useState('');
  const [surname, setSurname] = useState('');
  const begin = () => {
    if (!given.trim() && !surname.trim()) return;
    store().edit('start the tree', (t) => {
      const name = { ...(given.trim() && { given: given.trim() }), ...(surname.trim() && { surname: surname.trim() }) };
      addPerson(t, { name, living: 'yes' });
      t.meta.tree.title = surname.trim() ? `${surname.trim()} family tree` : 'Family tree';
    });
  };
  if (store().backend.asking) return null;
  if (!canEdit()) return <div className="notice"><h1>This tree is empty</h1><p>Whoever it belongs to hasn't added anyone yet.</p></div>;
  return (
    <main className="welcome">
      <h1>Start your family tree</h1>
      <p>Begin with yourself. Parents, grandparents and everyone before them fan out from there.</p>
      <form onSubmit={(e) => { e.preventDefault(); begin(); }}>
        <div className="two">
          <Field label="Your given names"><input id="start-given" type="text" autoComplete="given-name" value={given} onChange={(e) => setGiven(e.target.value)} /></Field>
          <Field label="Your surname"><input id="start-surname" type="text" autoComplete="family-name" value={surname} onChange={(e) => setSurname(e.target.value)} /></Field>
        </div>
        <Button kind="solid" type="submit" disabled={!given.trim() && !surname.trim()}>Start the tree</Button>
      </form>
      <h2>Already have a tree somewhere?</h2>
      <p>Export it as a GEDCOM file and drop it here, or pick it from your device. A backup from this app works too.</p>
      <div className="row">
        <Button icon={FileUp} onClick={() => void pickFiles('.ged,.gedcom,.zip,.gdz,.json').then(takeFiles)}>Choose a file</Button>
        <Button kind="plain" onClick={() => void openSample()}>Look at a sample family first</Button>
      </div>
      <DropZone />
      <Sheets />
    </main>
  );
}
