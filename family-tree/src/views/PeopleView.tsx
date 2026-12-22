import { UserPlus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRoute } from '../app/route';
import { openSheet, useMedia, usePhone } from '../app/ui';
import { dateKey, formatDate, yearLabel } from '../model/dates';
import { ancestorDepths, birthLike, briefPlace, deathLike, indexOf, lifespan, livingState, placeName, relationLabel, type Line } from '../model/kinship';
import { displayName, fold, words } from '../model/names';
import type { ID, Tree } from '../model/types';
import { missingFacts } from '../narrative/compose';
import { useTree } from '../store/store';
import { Avatar, Button, canEdit, Empty, openPerson, plural } from '../ui/kit';

type Sort = 'close' | 'name' | 'born';
type Show = 'all' | 'direct' | 'gaps' | 'unsourced' | 'living';

const SHOW: Record<Show, string> = { all: 'Everyone', direct: 'Direct ancestors', gaps: 'Missing dates or places', unsourced: 'No document yet', living: 'Living or not stated' };

function rowsOf(tree: Tree, text: string, line: string, show: Show, sort: Sort): ID[] {
  const typed = words(text);
  const { lineOf, docsOf } = indexOf(tree);
  const depth = ancestorDepths(tree, tree.meta.tree.rootId!);
  const inLine = (l: Line | undefined) => !line || String(l) === line || (l === 'f' && (line === '0' || line === '1')) || (l === 'm' && (line === '2' || line === '3'));
  const kept = Object.values(tree.people).filter((p) => {
    if (!inLine(lineOf.get(p.id))) return false;
    if (show === 'direct' && !depth.has(p.id)) return false;
    if (show === 'gaps' && !missingFacts(tree, p.id).some((x) => x !== 'father' && x !== 'mother')) return false;
    if (show === 'unsourced' && docsOf.has(p.id)) return false;
    if (show === 'living' && livingState(p) === 'no') return false;
    if (!typed.length) return true;
    const have = [...p.names.flatMap((n) => words(`${n.given ?? ''} ${n.surname ?? ''} ${n.nick ?? ''}`)), ...p.events.flatMap((e) => words(placeName(tree, e.placeId))), yearLabel(birthLike(p)?.date)];
    return typed.every((w) => have.some((h) => h.startsWith(w)));
  });
  const name = (id: ID) => {
    const n = tree.people[id].names[0];
    return fold(`${n?.surname || '\uffff'} ${n?.given ?? ''}`);
  };
  const by: Record<Sort, (a: ID, b: ID) => number> = {
    name: (a, b) => (name(a) < name(b) ? -1 : 1),
    born: (a, b) => (dateKey(birthLike(tree.people[a])?.date) ?? Infinity) - (dateKey(birthLike(tree.people[b])?.date) ?? Infinity) || (name(a) < name(b) ? -1 : 1),
    close: (a, b) => (depth.get(a) ?? 99) - (depth.get(b) ?? 99) || (name(a) < name(b) ? -1 : 1),
  };
  return kept.map((p) => p.id).sort((a, b) => by[sort](a, b) || 0);
}

export function PeopleView() {
  const tree = useTree();
  const phone = usePhone();
  const { person } = useRoute();
  const [text, setText] = useState('');
  const [line, setLine] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [sort, setSort] = useState<Sort>('close');
  const rows = useMemo(() => rowsOf(tree, text, line, show, sort), [tree, text, line, show, sort]);
  const total = Object.keys(tree.people).length;
  const height = phone ? 68 : 56;
  const { box, from, to } = useWindow(rows.length, height);

  useEffect(() => {
    // Lets "copy as table" on the page's menu include rows that aren't on screen.
    const hear = (e: Event) => (e as CustomEvent<{ setRows?: (sel: string, rows: object[]) => void }>).detail?.setRows?.('#people-rows', rows.map((id) => cells(tree, id)));
    window.addEventListener('claude:export', hear);
    return () => window.removeEventListener('claude:export', hear);
  }, [rows, tree]);

  const lines = useMemo(() => [0, 1, 2, 3].map((n) => {
    const root = tree.meta.tree.rootId!;
    const up = [0, 0, 0, 0];
    const { lineOf } = indexOf(tree);
    // The grandparent is the closest ancestor in each line.
    for (const [id, d] of ancestorDepths(tree, root)) if (d === 2 && typeof lineOf.get(id) === 'number' && lineOf.get(id) === n && !up[n]) return { n, name: displayName(tree.people[id]) };
    return { n, name: ["Father's father", "Father's mother", "Mother's father", "Mother's mother"][n] };
  }), [tree]);

  const order = <label className="pick"><span className={phone ? 'sr' : ''}>Sort by</span><select id="people-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="close">Closest first</option><option value="name">Surname</option><option value="born">Birth</option></select></label>;
  return (
    <section className="view" aria-label="People">
      <div className="toolbar wrap">
        <input id="people-search" type="search" aria-label="Find in this list" placeholder="Name, place or year" value={text} onChange={(e) => setText(e.target.value)} />
        <label className="pick"><span className={phone ? 'sr' : ''}>Show</span><select id="people-show" value={show} onChange={(e) => setShow(e.target.value as Show)}>{Object.entries(SHOW).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="pick"><span className={phone ? 'sr' : ''}>Line</span><select id="people-line" value={line} onChange={(e) => setLine(e.target.value)}><option value="">All lines</option>{lines.map((l) => <option key={l.n} value={l.n}>{l.name}</option>)}</select></label>
        {!phone && order}
      </div>
      <div className="scroll" ref={box}>
        <div className="list-head">
          <h1 className="list-title">{rows.length === total ? plural(total, 'person', 'people') : `${rows.length.toLocaleString('en-US')} of ${plural(total, 'person', 'people')}`}</h1>
          {phone && order}
        </div>
        {!rows.length && <Empty title="Nobody matches" action={<Button onClick={() => { setText(''); setLine(''); setShow('all'); }}>Clear the filters</Button>} />}
        {rows.length > 0 && (
          <div id="people-rows" role="table" aria-label="People" aria-rowcount={rows.length} className="people">
            {!phone && <div role="row" className="people-row head"><span role="columnheader">Name</span><span role="columnheader">Relation</span><span role="columnheader">Born</span><span role="columnheader">Birthplace</span><span role="columnheader">Died</span><span role="columnheader">Documents</span></div>}
            <div style={{ height: from * height }} />
            {rows.slice(from, to).map((id, i) => <PersonRow key={id} id={id} at={from + i} phone={phone} on={id === person} height={height} />)}
            <div style={{ height: (rows.length - to) * height }} />
          </div>
        )}
        {canEdit() && <div className="row"><Button icon={UserPlus} onClick={() => openSheet({ type: 'add-person', ...(text.trim() && !rows.length && { name: text.trim() }) })}>Add a person</Button></div>}
      </div>
    </section>
  );
}

function cells(tree: Tree, id: ID) {
  const p = tree.people[id];
  const b = birthLike(p), d = deathLike(p);
  return {
    Name: displayName(p), Relation: relationLabel(tree, id), Born: formatDate(b?.date, 'short'), Birthplace: placeName(tree, b?.placeId),
    Died: formatDate(d?.date, 'short') || (livingState(p) === 'yes' ? 'living' : ''), Documents: String(indexOf(tree).docsOf.get(id)?.length ?? 0),
  };
}

function PersonRow({ id, at, phone, on, height }: { id: ID; at: number; phone: boolean; on: boolean; height: number }) {
  const tree = useTree();
  const c = cells(tree, id);
  const roomy = useMedia('(min-width: 1400px)');
  const open = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a')) e.preventDefault();
    openPerson(id);
  };
  const name = <a href={`#people-p-${id}`}><Avatar id={id} size={phone ? 42 : 36} /><b>{c.Name}</b></a>;
  return (
    <div role="row" aria-rowindex={at + 1} className={`people-row ${on ? 'on' : ''}`} style={{ height }} onClick={open}>
      {phone ? (
        <span role="cell"><a href={`#people-p-${id}`}><Avatar id={id} size={42} /><span><b>{c.Name}</b><small>{[c.Relation, lifespan(tree.people[id])].filter(Boolean).join(' · ')}</small></span></a></span>
      ) : (
        <><span role="cell">{name}</span><span role="cell">{c.Relation}</span><span role="cell">{c.Born || '–'}</span><span role="cell">{(roomy ? c.Birthplace : briefPlace(c.Birthplace)) || '–'}</span><span role="cell">{c.Died || '–'}</span><span role="cell">{c.Documents === '0' ? '–' : c.Documents}</span></>
      )}
    </div>
  );
}

/** Draws only the rows near the screen, so a tree of 20,000 people scrolls smoothly. */
export function useWindow(count: number, height: number) {
  const box = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ from: 0, to: 40 });
  useEffect(() => {
    const el = box.current!;
    const measure = () => {
      const from = Math.max(0, Math.floor(el.scrollTop / height) - 12);
      const to = Math.min(count, Math.ceil((el.scrollTop + el.clientHeight) / height) + 12);
      setRange((r) => (r.from === from && r.to === to ? r : { from, to }));
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      watch.disconnect();
    };
  }, [count, height]);
  return { box, from: Math.min(range.from, count), to: Math.min(Math.max(range.to, range.from), count) };
}
