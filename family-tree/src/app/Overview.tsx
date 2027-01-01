import { BookOpenText, Check, ChevronDown, CircleAlert, Plus, Sparkles, Square } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useClaude } from '../ai/claude';
import { lineStory } from '../ai/story';
import { generationName } from '../fan/AncestorList';
import { knownDepth } from '../fan/layout';
import { issuesOf } from '../model/checks';
import { parseDate } from '../model/dates';
import { ancestorDepths, birthLike, deathLike, livingState, parentsOf, relationLabel, sideNames, startDepths, startPair } from '../model/kinship';
import { displayName, firstName } from '../model/names';
import { nowIso, type ID, type Question, type Tree } from '../model/types';
import { composeLine, factsPrint, list } from '../narrative/compose';
import { placeFor, setFact } from '../store/actions';
import { QuestionList, Unsure, useWriting } from '../person/Profile';
import { save } from '../person/forms';
import { store, useTree } from '../store/store';
import { openStory, sagaOf } from '../story/open';
import { lineFill, STRONG } from '../theme';
import { Avatar, Button, canEdit, openPerson, plural } from '../ui/kit';
import { DateInput, PlaceInput, type PlaceValue } from '../ui/inputs';
import { closeSheet, openSheet, useDraft } from './ui';

export const openQuestions = (tree: Tree): Question[] => Object.values(tree.questions).filter((q) => !q.done);

/** Where the tree stands and what to do next. Sits beside the chart when nobody is selected. */
export function Overview() {
  const tree = useTree();
  const root = tree.meta.tree.rootId!;
  const people = Object.values(tree.people);
  const depth = useMemo(() => knownDepth(tree, root) - (startPair(tree) ? 1 : 0), [tree, root]);
  const questions = Object.values(tree.questions);
  const issues = issuesOf(tree), saga = sagaOf(tree);
  const [all, setAll] = useState(false);
  return (
    <div className="panel-in overview">
      <header>
        <h1><span>{plural(people.length, 'person', 'people')},</span> <span>{plural(depth, 'generation')} back</span></h1>
        {canEdit() && <p>{nextStep(tree, depth)}</p>}
        {saga && <div className="row"><Button icon={BookOpenText} onClick={() => { closeSheet(); openStory(saga); }}>The family story</Button></div>}
      </header>
      {canEdit() && <QuickFacts />}
      <Generations depth={depth} />
      <section>
        <h2>The four lines</h2>
        <Lines />
      </section>
      {issues.length > 0 && (
        <section>
          <h2>Worth checking</h2>
          <p className="quiet">These can't be right as entered, so a date or a link is probably wrong.</p>
          <ul className="issues">
            {issues.slice(0, all ? 200 : 5).map((i) => <li key={i.key}><button type="button" onClick={() => openPerson(i.people[0])}><CircleAlert size={18} aria-hidden /><span>{i.text}</span></button></li>)}
          </ul>
          {issues.length > 5 && !all && <Button kind="plain" onClick={() => setAll(true)}>Show all {issues.length}</Button>}
        </section>
      )}
      {(canEdit() || questions.length > 0) && (
        <section>
          <h2>Still to find out</h2>
          {questions.length > 0 ? <QuestionList list={questions} people /> : <p className="quiet">Keep a list of what you'd like to confirm, so it doesn't get lost.</p>}
          {canEdit() && <div className="ideas"><button type="button" className="chip add" onClick={() => openSheet({ type: 'question' })}><Plus size={15} aria-hidden />Question</button></div>}
        </section>
      )}
    </div>
  );
}

/** One plain sentence about the most useful thing to do now. */
export function nextStep(tree: Tree, depth: number): string {
  const direct = [...startDepths(tree).keys()].map((id) => tree.people[id]);
  const undated = direct.filter((p) => !birthLike(p)?.date), unplaced = direct.filter((p) => !birthLike(p)?.placeId);
  if (undated.length === direct.length) return 'No birth dates or birthplaces yet. Archives are searched by name, date and place, so those come first.';
  if (undated.length + unplaced.length > direct.length / 2) return `${plural(undated.length, 'ancestor')} without a birth date and ${unplaced.length} without a birthplace. Filling those in is what lets you search the archives.`;
  if (!Object.keys(tree.docs).length) return 'The names and dates are in, but nothing has a document behind it yet. A birth or marriage certificate often names the next generation.';
  const gap = [...startDepths(tree)].find(([id, d]) => d < Math.max(depth, 1) && (!parentsOf(tree, id).father || !parentsOf(tree, id).mother));
  if (gap) {
    const up = parentsOf(tree, gap[0]);
    const lost = [!up.father && 'father', !up.mother && 'mother'].filter((x): x is string => !!x);
    return `The nearest gap is ${displayName(tree.people[gap[0]])}'s ${list(lost)}.`;
  }
  return `Every ancestor is known back ${plural(depth, 'generation')}.`;
}

interface Facts {
  born: string;
  place: PlaceValue;
  living: '' | 'yes' | 'no';
  died: string;
  deathPlace: PlaceValue;
}
const lacks = (tree: Tree, id: ID): boolean => {
  const p = tree.people[id], b = birthLike(p), l = livingState(p);
  return !b?.date || !b?.placeId || l === 'unknown' || (l === 'no' && !deathLike(p)?.date);
};

/** Asks for the basics one person at a time, starting with the closest, so a tree fills in from memory. */
export function QuickFacts() {
  const tree = useTree();
  const [skipped, setSkipped] = useState<ID[]>([]);
  const [done, setDone] = useState(0);
  const line = useMemo(() => [...startDepths(tree).keys()].filter((id) => lacks(tree, id)), [tree]);
  const left = line.filter((id) => !skipped.includes(id));
  const id = left[0];
  if (!id) {
    if (!skipped.length || !line.length) return done ? <p className="quick-done"><Check size={18} aria-hidden /> That's everyone filled in.</p> : null;
    return <p className="quick-done">You skipped {plural(skipped.length, 'person', 'people')}. <button type="button" className="link" onClick={() => setSkipped([])}>Go through them again</button></p>;
  }
  return (
    <QuickForm key={id} id={id} at={done + skipped.length + 1} of={done + skipped.length + left.length}
      onSkip={() => setSkipped([...skipped, id])}
      onSaved={(complete) => { setDone(done + (complete ? 1 : 0)); if (!complete) setSkipped([...skipped, id]); }} />
  );
}

function QuickForm({ id, at, of, onSkip, onSaved }: { id: ID; at: number; of: number; onSkip: () => void; onSaved: (complete: boolean) => void }) {
  const tree = useTree();
  const p = tree.people[id];
  const [d, set, clear] = useDraft<Facts>(`quick-${id}`, () => ({ born: '', place: { name: '' }, living: '', died: '', deathPlace: { name: '' } }));
  const put = (patch: Partial<Facts>) => set((old) => ({ ...old, ...patch }));
  const b = birthLike(p), l = livingState(p), dead = l === 'no' || d.living === 'no', death = deathLike(p);
  const some = d.born.trim() || d.place.name.trim() || d.living || d.died.trim() || d.deathPlace.name.trim();
  const submit = () => {
    if (!some) return;
    const before = tree;
    save(`add facts about ${firstName(p)}`, `Saved for ${firstName(p)}.`, (t) => {
      const where = placeFor(t, d.place.name, d.place.at);
      const born = parseDate(d.born);
      if (born || where) setFact(t, id, 'birth', { ...(born && { date: born }), ...(where && { placeId: where }) });
      if (d.living) t.people[id].living = d.living;
      const there = placeFor(t, d.deathPlace.name, d.deathPlace.at);
      const died = parseDate(d.died);
      if (dead && (died || there)) setFact(t, id, 'death', { ...(died && { date: died }), ...(there && { placeId: there }) });
    });
    clear();
    if (store().state.tree !== before) onSaved(!lacks(store().state.tree, id));
  };
  return (
    <form className="quick" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="quick-who">
        <Avatar id={id} size={44} />
        <span><button type="button" className="link" onClick={() => openPerson(id)}><b>{displayName(p)}</b></button><small>{relationLabel(tree, id)}</small></span>
        <small className="quiet">{at} of {of}</small>
      </div>
      {!b?.date && <DateInput id="quick-born" label="Born" placeholder="12 March 1945, or about 1945" value={d.born} onChange={(born) => put({ born })} />}
      {!b?.placeId && <PlaceInput id="quick-place" label="Birthplace" value={d.place} onChange={(place) => put({ place })} />}
      {l === 'unknown' && (
        <fieldset className="field ask">
          <legend className="field-label">Still living?</legend>
          <div className="ideas">
            {(['yes', 'no'] as const).map((v) => (
              <button key={v} type="button" className={`chip ${d.living === v ? 'on' : ''}`} aria-pressed={d.living === v} onClick={() => put({ living: d.living === v ? '' : v })}>{v === 'yes' ? 'Yes' : 'No'}</button>
            ))}
          </div>
        </fieldset>
      )}
      {dead && !death?.date && <DateInput id="quick-died" label="Died" placeholder="Year is enough" value={d.died} onChange={(died) => put({ died })} />}
      {dead && !death?.placeId && <PlaceInput id="quick-death-place" label="Place of death" value={d.deathPlace} onChange={(deathPlace) => put({ deathPlace })} />}
      <div className="row"><Button kind="solid" type="submit" disabled={!some}>Save and next</Button><Button kind="plain" onClick={onSkip}>Skip</Button></div>
    </form>
  );
}

/** How much of each generation is known, split by grandparent line. */
function Generations({ depth }: { depth: number }) {
  const tree = useTree();
  const root = tree.meta.tree.rootId!;
  // The starting couple aren't a generation back, so their row is left out.
  const pair = startPair(tree) ? 1 : 0;
  const rows = useMemo(() => {
    const out: { g: number; known: number; parts: number[] }[] = [];
    let level: { id: ID; i: number }[] = [{ id: root, i: 0 }];
    for (let g = 1; g <= Math.min(12, depth + pair + 1); g++) {
      const next: typeof level = [];
      for (const x of level) {
        const up = parentsOf(tree, x.id);
        if (up.father) next.push({ id: up.father.id, i: x.i * 2 });
        if (up.mother) next.push({ id: up.mother.id, i: x.i * 2 + 1 });
      }
      const parts = g === 1 ? [0, 0, 0, 0] : [0, 1, 2, 3].map((n) => next.filter((x) => x.i >> (g - 2) === n).length / 2 ** (g - 2));
      if (g === 1) for (const x of next) parts[x.i * 2] = parts[x.i * 2 + 1] = 1;
      out.push({ g, known: next.length, parts });
      level = next;
    }
    return out.slice(pair);
  }, [tree, root, depth, pair]);
  return (
    <section>
      <h2>Known in each generation</h2>
      <table className="gens">
        <tbody>
          {rows.map(({ g, known, parts }) => (
            <tr key={g}>
              <th scope="row">{generationName(g - pair)}</th>
              <td className="gen-bar" aria-hidden>{parts.map((x, n) => <i key={n}><b style={{ width: `${Math.max(x * 100, x ? 6 : 0)}%`, background: STRONG[n] }} /></i>)}</td>
              <td>{known.toLocaleString('en-US')} of {(2 ** g).toLocaleString('en-US')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Lines() {
  const tree = useTree();
  const up = parentsOf(tree, tree.meta.tree.rootId!);
  const f = up.father && parentsOf(tree, up.father.id), m = up.mother && parentsOf(tree, up.mother.id);
  const ends = [f?.father, f?.mother, m?.father, m?.mother];
  const child = [up.father, up.father, up.mother, up.mother];
  const side = sideNames(tree);
  return (
    <ul className="lines">
      {ends.map((ref, n) => (
        <li key={n}>
          <i className="dot" style={{ background: lineFill(n as 0) }} />
          {ref ? <LineStory id={ref.id} unsure={ref.unsure} side={side[n]} /> : (
            <div><b>{side[n]}</b><p className="quiet">Not known yet.</p>
              {canEdit() && child[n] && <div className="ideas"><button type="button" className="chip add" onClick={() => openSheet({ type: 'add-person', rel: n % 2 ? 'mother' : 'father', of: child[n]!.id })}><Plus size={15} aria-hidden />Add</button></div>}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function LineStory({ id, unsure, side }: { id: ID; unsure: boolean; side: string }) {
  const tree = useTree();
  const claude = useClaude();
  const key = `line${id}`;
  const kept = tree.narratives[key];
  const [open, setOpen] = useState(false);
  const plain = useMemo(() => composeLine(tree, id), [tree, id]);
  const line = useMemo(() => [...ancestorDepths(tree, id).keys()], [tree, id]);
  const print = useMemo(() => line.slice(0, 400).map((x) => factsPrint(tree, x)).join('').slice(0, 2000), [tree, line]);
  const { sofar, run, stop } = useWriting();
  const p = tree.people[id];
  const text = sofar !== undefined ? sofar.split(/\n{2,}/) : kept ? kept.text.split(/\n{2,}/) : plain;
  const write = () => claude && void run((signal, onText) => lineStory(claude, tree, line, displayName(p), signal, onText), (words) => {
    save(`write the story of ${displayName(p)}'s line`, 'Saved. Check it against what you know.', (t) => void (t.narratives[key] = { id: key, text: words, by: 'claude', basis: print, at: nowIso() }));
    setOpen(true);
  });
  const shown = open || sofar !== undefined ? text : text.slice(0, 1);
  return (
    <div>
      <button type="button" className="link" onClick={() => { closeSheet(); openPerson(id); }}><b>{displayName(p)}</b></button>{unsure && <Unsure />}
      <small className="quiet">{side}</small>
      {shown.map((x, i) => <p key={i} className={!open && kept && sofar === undefined ? 'clip' : ''}>{x}</p>)}
      {sofar === '' && <p className="quiet">Thinking…</p>}
      {kept && open && sofar === undefined && <p className="quiet">Written by Claude from the recorded facts.{kept.basis !== print ? ' Facts have changed since.' : ''}</p>}
      <div className="row tight">
        {sofar !== undefined ? <Button icon={Square} onClick={stop}>Stop</Button> : (
          <>
            {(text.length > 1 || kept) && <button type="button" className="link" onClick={() => setOpen(!open)}>{open ? 'Less' : 'More'} <ChevronDown size={15} aria-hidden style={{ transform: open ? 'rotate(180deg)' : undefined }} /></button>}
            {claude && canEdit() && line.length > 2 && (open || !kept) && <button type="button" className="link" onClick={write}><Sparkles size={15} aria-hidden />{kept ? 'Write it again' : 'Write this up with Claude'}</button>}
          </>
        )}
      </div>
    </div>
  );
}
