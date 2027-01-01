import { Download, FileUp, ImageDown, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { savedKey, setKey } from '../ai/claude';
import { ChartOptions, generationsShown, useChartPrefs } from '../fan/FanView';
import { filesOf, makeBackup, restoreFiles } from '../files/backup';
import { saveFile } from '../files/save';
import { pickFiles, setPending, takeFiles, usePending, type PendingImport } from '../files/take';
import { exportGedcom } from '../gedcom/export';
import { findMatches, mergeTrees, type Match } from '../gedcom/merge';
import { lifespan, startPair } from '../model/kinship';
import { displayName } from '../model/names';
import type { ID } from '../model/types';
import { list } from '../narrative/compose';
import {
  AddPersonSheet, DocSheet, EventSheet, LinkSheet, MergeSheet, NamesSheet, PlaceSheet, QuestionSheet, RemoveDocSheet, RemovePersonSheet, StorySheet, Tick, offerUndo,
} from '../person/forms';
import { store, useTree } from '../store/store';
import { Button, Field, Modal, plural } from '../ui/kit';
import { Combo, findPeople } from '../ui/inputs';
import { addFiles } from '../files/intake';
import { Overview } from './Overview';
import { useRoute } from './route';
import { closeSheet, toast, useDraft, useUi, type Sheet } from './ui';

/** Shows whichever form or dialog is open. Rows can disappear while one is open, so each is checked first. */
export function Sheets() {
  const { sheet } = useUi();
  const tree = useTree();
  if (!sheet) return null;
  const gone = ('person' in sheet && sheet.person && !tree.people[sheet.person]) || ('family' in sheet && sheet.family && !tree.families[sheet.family])
    || ('of' in sheet && sheet.of && !tree.people[sheet.of]) || ('doc' in sheet && sheet.doc && !tree.docs[sheet.doc]) || ('other' in sheet && sheet.other && !tree.people[sheet.other]);
  return gone ? <Gone /> : <One key={JSON.stringify(sheet)} sheet={sheet} />;
}
function Gone() {
  useEffect(closeSheet, []);
  return null;
}

function One({ sheet }: { sheet: Sheet }) {
  switch (sheet.type) {
    case 'add-person': return <AddPersonSheet sheet={sheet} />;
    case 'names': return <NamesSheet sheet={sheet} />;
    case 'event': return <EventSheet sheet={sheet} />;
    case 'link': return <LinkSheet sheet={sheet} />;
    case 'story': return <StorySheet sheet={sheet} />;
    case 'question': return <QuestionSheet sheet={sheet} />;
    case 'doc': return <DocSheet sheet={sheet} />;
    case 'place': return <PlaceSheet sheet={sheet} />;
    case 'merge': return <MergeSheet sheet={sheet} />;
    case 'remove-person': return <RemovePersonSheet sheet={sheet} />;
    case 'remove-doc': return <RemoveDocSheet sheet={sheet} />;
    case 'gedcom': return <GedcomSheet />;
    case 'restore': return <RestoreSheet />;
    case 'data': return <DataSheet />;
    case 'title': return <TitleSheet />;
    case 'key': return <KeySheet />;
    case 'chart': return <ChartSheet />;
    case 'overview': return <OverviewSheet />;
  }
}

const OverviewSheet = () => {
  const tree = useTree();
  // Opening someone's profile from here puts the overview away.
  const { person } = useRoute();
  const [first] = useState(person);
  useEffect(() => {
    if (person !== first) closeSheet();
  }, [person, first]);
  return <Modal title={tree.meta.tree.title} onClose={closeSheet} wide><Overview /></Modal>;
};

function TitleSheet() {
  const tree = useTree();
  const [title, set, clear] = useDraft('title', () => tree.meta.tree.title);
  const done = () => { clear(); closeSheet(); };
  const submit = () => {
    if (!title.trim()) return;
    store().edit('rename the tree', (t) => void (t.meta.tree.title = title.trim()));
    done();
  };
  return (
    <Modal title="Rename this tree" onClose={done} onSubmit={submit} footer={<><Button onClick={done}>Cancel</Button><Button kind="solid" type="submit" disabled={!title.trim()}>Save</Button></>}>
      <Field label="Name"><input id="tree-title" type="text" data-autofocus value={title} onChange={(e) => set(e.target.value)} /></Field>
    </Modal>
  );
}

function ChartSheet() {
  const tree = useTree();
  const route = useRoute();
  const [prefs, setPrefs] = useChartPrefs();
  const center = route.center && tree.people[route.center] ? route.center : tree.meta.tree.rootId!;
  return (
    <Modal title="Chart" onClose={closeSheet} footer={<Button kind="solid" onClick={closeSheet}>Done</Button>}>
      <div className="stack"><ChartOptions prefs={prefs} setPrefs={setPrefs} gens={generationsShown(tree, center, prefs.gens)} pair={!route.center && !!startPair(tree)} /></div>
      <p className="quiet">A dashed outline means nobody has confirmed that person is the parent. Everyone beyond it is faded, because they depend on that link.</p>
      <Button icon={ImageDown} onClick={() => { closeSheet(); window.dispatchEvent(new Event('family-poster')); }}>Save the chart as a picture</Button>
    </Modal>
  );
}

/** Only on your own copy of the site. A Claude artifact uses the account of whoever is looking. */
function KeySheet() {
  const [value, setValue] = useState(savedKey());
  const [remember, setRemember] = useState(true);
  const submit = () => {
    setKey(value, remember);
    closeSheet();
    toast(value.trim() ? 'Claude can now read documents here.' : 'Key removed.');
  };
  return (
    <Modal title="Claude API key" onClose={closeSheet} onSubmit={submit} footer={<>{savedKey() && <Button kind="plain" icon={Trash2} className="push" onClick={() => { setKey('', false); closeSheet(); toast('Key removed.'); }}>Remove</Button>}<Button onClick={closeSheet}>Cancel</Button><Button kind="solid" type="submit">Save</Button></>}>
      <p>Claude reads handwriting, translates and writes life stories. On your own copy of this app that runs through your Anthropic account, which bills you for what you use.</p>
      <Field label="Key" hint="Create one at platform.claude.com. It goes only to api.anthropic.com."><input id="api-key" type="password" autoComplete="off" data-autofocus placeholder="sk-ant-…" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
      <Tick checked={remember} onChange={setRemember}>Remember it in this browser</Tick>
      <p className="quiet">Anyone who can use this browser profile could read a remembered key. Set a spending limit on it.</p>
    </Modal>
  );
}

const megabytes = (n: number) => (n < 1e5 ? 'under 0.1 MB' : n < 1e9 ? `${(n / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 })} MB` : `${(n / 1e9).toLocaleString('en-US', { maximumFractionDigits: 1 })} GB`);

function DataSheet() {
  const tree = useTree();
  const [busy, setBusy] = useState('');
  const [usage, setUsage] = useState<{ bytes: number; max?: number }>();
  useEffect(() => void store().backend.usage().then(setUsage, () => undefined), []);
  const files = filesOf(tree);
  const bytes = files.reduce((n, f) => n + f.size, 0);
  const day = new Date().toLocaleDateString('sv-SE');
  const name = tree.meta.tree.title;
  const zip = async (scans: boolean) => {
    setBusy('Packing…');
    try {
      const { blob, lost } = await makeBackup(tree, store().backend, scans, (i, n) => setBusy(`Packing scan ${i + 1} of ${n}…`));
      if (await saveFile(`${name} ${day}${scans || !files.length ? '' : ' without scans'}.zip`, blob)) {
        toast(lost.length ? `Saved, but ${plural(lost.length, 'scan')} couldn't be read and ${lost.length === 1 ? "isn't" : "aren't"} in it.` : 'Backup saved.', { bad: lost.length > 0 });
      }
    } catch {
      toast('The backup could not be made. If there are many scans, try it without them.', { bad: true });
    }
    setBusy('');
  };
  const ged = async () => {
    // The page a private artifact runs in can't save .ged files directly, so there it comes in a zip.
    if (__PAGE__) return zip(false);
    if (await saveFile(`${name}.ged`, new Blob([exportGedcom(tree)], { type: 'text/plain;charset=utf-8' }))) toast('GEDCOM saved.');
  };
  return (
    <Modal title="Back up or export" onClose={closeSheet}>
      <section className="give">
        <h3>Everything, as a backup</h3>
        <p>A zip with the whole tree, {files.length ? `${plural(files.length, 'scan')} (${megabytes(bytes)}), ` : ''}and a GEDCOM copy for other programs. Drop it on this page any time to put everything back.</p>
        <div className="row"><Button kind="solid" icon={Download} disabled={!!busy} onClick={() => void zip(true)}>{busy || 'Save a backup'}</Button></div>
      </section>
      <section className="give">
        <h3>For another genealogy program</h3>
        <p>GEDCOM is what Ancestry, MyHeritage, Gramps and the rest read. It carries people, facts, family links, places, sources and transcriptions, but not the pictures.{__PAGE__ ? ' It arrives inside a small zip, as family-tree.ged.' : ''}</p>
        <div className="row"><Button icon={Download} disabled={!!busy} onClick={() => void ged()}>Export GEDCOM</Button></div>
      </section>
      <section className="give">
        <h3>Put a backup back</h3>
        <div className="row"><Button icon={FileUp} onClick={() => void pickFiles('.zip,.json').then(takeFiles)}>Choose a backup</Button></div>
      </section>
      {usage && <p className="quiet">{usage.max ? `Using ${megabytes(usage.bytes)} of ${megabytes(usage.max)}.` : `Using ${megabytes(usage.bytes)}.`}{store().backend.kind === 'browser' ? ' Everything is kept in this browser only, so save a backup now and then.' : ''}</p>}
    </Modal>
  );
}

function RestoreSheet() {
  const { backup, busy, problem } = usePending();
  const tree = useTree();
  const [working, setWorking] = useState('');
  const done = () => { setPending({}); closeSheet(); };
  if (!backup) {
    return (
      <Modal title="Put a backup back" onClose={done} footer={<Button onClick={done}>Close</Button>}>
        {busy ? <p role="status">{busy}</p> : <p className={problem ? 'hint bad' : ''}>{problem ?? 'Choose a backup made by this app.'}</p>}
        {!busy && <Button icon={FileUp} onClick={() => void pickFiles('.zip,.json').then(takeFiles)}>Choose a file</Button>}
      </Modal>
    );
  }
  const { data } = backup;
  const count = (t: typeof tree) => `${plural(Object.keys(t.people).length, 'person', 'people')}, ${plural(Object.keys(t.docs).length, 'document')} and ${plural(Object.keys(t.stories).length, 'story', 'stories')}`;
  const here = Object.keys(tree.people).length;
  const run = async () => {
    setWorking('Putting it back…');
    try {
      const back = await restoreFiles(data, store().backend, (i, n) => setWorking(`Storing scan ${i + 1} of ${n}…`));
      // A backup from before there was a story has none to put back, and this one shouldn't be lost for it.
      const next = Object.keys(back.sagas).length ? back : { ...back, sagas: tree.sagas };
      store().commit('restore a backup', next);
      done();
      location.hash = '#tree';
      offerUndo(`Restored ${count(next)}.`);
    } catch (e) {
      setWorking('');
      setPending({ problem: (e as Error).message });
    }
  };
  return (
    <Modal title="Put this backup back?" onClose={done} footer={<><Button onClick={done}>Cancel</Button><Button kind={here ? 'bad' : 'solid'} disabled={!!working} onClick={() => void run()}>{working || (here ? 'Replace this tree' : 'Restore')}</Button></>}>
      <p><b>{data.tree.meta.tree.title}</b>{data.made ? `, saved ${new Date(data.made).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}: {count(data.tree)}.</p>
      {here > 0 && <p>It replaces what is here now: {count(tree)}. You can undo that until you close the page.</p>}
    </Modal>
  );
}

function GedcomSheet() {
  const { gedcom, busy, problem } = usePending();
  const done = () => { setPending({}); closeSheet(); };
  if (gedcom) return <ImportPreview key={gedcom.name} found={gedcom} onDone={done} />;
  return (
    <Modal title="Add a GEDCOM file" onClose={done} footer={<Button onClick={done}>Close</Button>}>
      {busy ? <p role="status">{busy}</p> : (
        <>
          {problem && <p className="hint bad">{problem}</p>}
          <p>GEDCOM is the file format family tree programs share. Ancestry has it under Tree settings, Export tree. MyHeritage has it under Manage trees, Export to GEDCOM. You'll see what's in the file before anything is added.</p>
          <Button kind="solid" icon={FileUp} onClick={() => void pickFiles('.ged,.gedcom,.gdz,.zip').then(takeFiles)}>Choose a file</Button>
          <p className="quiet">You can also drop the file anywhere on the page, together with its pictures.</p>
        </>
      )}
    </Modal>
  );
}

/** Shows what a file holds and who in it is already in the tree, before anything changes. */
function ImportPreview({ found, onDone }: { found: PendingImport; onDone: () => void }) {
  const tree = useTree();
  const { tree: file, report } = found;
  const empty = !Object.keys(tree.people).length;
  const matches = useMemo(() => findMatches(tree, file), [tree, file]);
  const [on, setOn] = useState(() => new Set(matches.filter((m) => m.likely).map((m) => m.from)));
  const [root, setRoot] = useState<ID | undefined>(file.meta.tree.rootId);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const n = (x: object) => Object.keys(x).length;
  const more = ([[n(file.families), 'family', 'families'], [n(file.places), 'place', 'places'], [n(file.docs), 'source', 'sources']] as const)
    .filter(([x]) => x > 0).map(([x, one, many]) => plural(x, one, many));
  const flip = (id: ID) => setOn((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const run = () => {
    setBusy(true);
    setTimeout(() => {
      const start = { ...file, meta: { tree: { ...file.meta.tree, ...(root && { rootId: root }) } } };
      const result = mergeTrees(tree, empty ? start : file, matches.filter((m) => on.has(m.from)));
      const next = empty ? { ...result.tree, meta: start.meta } : result.tree;
      store().commit(`import ${found.name}`, next);
      onDone();
      location.hash = '#tree';
      const { added, updated, conflicts } = result;
      offerUndo(`Added ${plural(added.people, 'person', 'people')}${updated ? ` and updated ${updated}` : ''}.${conflicts.length ? ` ${plural(conflicts.length, 'fact')} disagreed with yours. Both versions are kept.` : ''}`);
      if (found.scans.length) void addFiles(found.scans);
    }, 30);
  };
  return (
    <Modal title={`Add ${found.name}`} onClose={onDone} wide footer={<><Button onClick={onDone}>Cancel</Button><Button kind="solid" onClick={run} disabled={busy}>{busy ? 'Adding…' : empty ? 'Start the tree with this' : 'Add to my tree'}</Button></>}>
      <p><b>{plural(n(file.people), 'person', 'people')}</b>{more.length > 0 && ` with ${list(more)}`}, from {report.program}.</p>
      {empty ? (
        <div className="field">
          <label className="field-label" htmlFor="import-root">Whose tree is it?</label>
          <Combo id="import-root" text={text || (root ? displayName(file.people[root]) : '')} onText={(s) => { setText(s); setRoot(undefined); }}
            choices={findPeople(file, text, 8).map((id) => ({ key: id, value: id, label: displayName(file.people[id]), hint: lifespan(file.people[id]) }))} onPick={(id) => { setRoot(id); setText(displayName(file.people[id])); }} />
          <span className="hint">This person goes in the middle of the chart. You can change it later.</span>
        </div>
      ) : matches.length > 0 ? (
        <section>
          <h3>Already in your tree?</h3>
          <p className="quiet">Ticked pairs become one person. Everything recorded about both is kept.</p>
          <ul className="matches">{matches.slice(0, 200).map((m) => <Pair key={m.from} m={m} found={found} on={on.has(m.from)} flip={() => flip(m.from)} />)}</ul>
          {matches.length > 200 && <p className="quiet">{plural(matches.length - 200, 'less certain pair')} left out. You can join duplicates later from a profile.</p>}
        </section>
      ) : <p>Nobody in this file looks like someone you already have. They'll be added as a separate family until you link them.</p>}
      {report.missing.length > 0 && <p className="quiet">The file mentions {plural(report.missing.length, 'picture or document', 'pictures and documents')} it doesn't contain. Drop those files here later and each one goes to its place by file name.</p>}
      {report.notes.map((x) => <p key={x} className="quiet">{x}</p>)}
    </Modal>
  );
}

const sentence = (s: string) => s && `${s[0].toUpperCase()}${s.slice(1)}.`;
const reasons = ({ why, kin }: Match): string =>
  [sentence(list(why)), kin.length > 0 && sentence(`${list(kin.slice(0, 4))} ${kin.length > 1 ? 'match' : 'matches'} too`)].filter(Boolean).join(' ');

function Pair({ m, found, on, flip }: { m: Match; found: PendingImport; on: boolean; flip: () => void }) {
  const tree = useTree();
  const [a, b] = [found.tree.people[m.from], tree.people[m.to]];
  if (!a || !b) return null;
  return (
    <li>
      <label className="tick">
        <input type="checkbox" checked={on} onChange={flip} />
        <span><b>{displayName(a)}</b> {lifespan(a)} is <b>{displayName(b)}</b> {lifespan(b)}<small>{reasons(m)}</small></span>
      </label>
    </li>
  );
}
