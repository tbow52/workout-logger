import { MapPinned } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { openSheet, usePhone } from '../app/ui';
import { allEvents, datedRange, indexOf, shortPlace } from '../model/kinship';
import { fold, words } from '../model/names';
import type { ID, Tree } from '../model/types';
import { useTree } from '../store/store';
import { countLine, partColors, useDark } from '../theme';
import { Button, canEdit, Empty, plural } from '../ui/kit';
import { useRows } from '../ui/window';
import { chooser, type Who } from '../views/who';

interface Listed {
  id: ID;
  people: number;
  parts: number[];
  years?: [number, number] | undefined;
}

/** Every place used in the tree, with how many people it holds. Places without a position come first. */
function listPlaces(tree: Tree, who: Who): { lost: Listed[]; found: Listed[] } {
  const wanted = chooser(tree, who);
  const { lineOf } = indexOf(tree);
  const at = new Map<ID, { people: Set<ID>; events: { date?: object }[] }>();
  for (const { event, people } of allEvents(tree)) {
    if (!event.placeId || !tree.places[event.placeId] || !people.some(wanted)) continue;
    let row = at.get(event.placeId);
    if (!row) at.set(event.placeId, (row = { people: new Set(), events: [] }));
    people.filter(wanted).forEach((p) => row.people.add(p));
    row.events.push(event);
  }
  if (who === 'all') for (const id of Object.keys(tree.places)) if (!at.has(id)) at.set(id, { people: new Set(), events: [] });
  const rows = [...at].map(([id, { people, events }]): Listed => {
    const parts = [0, 0, 0, 0, 0, 0];
    for (const p of people) countLine(parts, lineOf.get(p));
    return { id, people: people.size, parts, years: datedRange(events) };
  }).sort((a, b) => b.people - a.people || tree.places[a.id].name.localeCompare(tree.places[b.id].name));
  return { lost: rows.filter((r) => tree.places[r.id].lat === undefined), found: rows.filter((r) => tree.places[r.id].lat !== undefined) };
}

export function PlaceList({ who, onOpen, onPin }: { who: Who; onOpen: (id: ID) => void; onPin: (id: ID) => void }) {
  const tree = useTree();
  const phone = usePhone();
  const colors = partColors(useDark() ? 'dark' : 'light');
  const [text, setText] = useState('');
  const { lost, found } = useMemo(() => listPlaces(tree, who), [tree, who]);
  type Item = { type: 'head'; text: string } | { type: 'row'; row: Listed; lost: boolean };
  const items = useMemo(() => {
    const typed = words(text);
    const fits = (r: Listed) => {
      const have = fold(`${tree.places[r.id].name} ${tree.places[r.id].now ?? ''}`);
      return typed.every((w) => have.includes(w));
    };
    const a = lost.filter(fits), b = found.filter(fits);
    return [
      ...(a.length ? [{ type: 'head', text: `Not on the map yet` } as Item, ...a.map((row): Item => ({ type: 'row', row, lost: true }))] : []),
      ...(b.length ? [...(a.length ? [{ type: 'head', text: 'On the map' } as Item] : []), ...b.map((row): Item => ({ type: 'row', row, lost: false }))] : []),
    ];
  }, [tree, lost, found, text]);
  const heights = useMemo(() => items.map((i) => (i.type === 'head' ? 58 : 60)), [items]);
  const { box, from, to, tops, total } = useRows(heights);
  const most = Math.max(1, ...found.map((r) => r.people));
  useEffect(() => {
    const hear = (e: Event) => (e as CustomEvent<{ setRows?: (sel: string, rows: object[]) => void }>).detail?.setRows?.('#place-rows', [...lost, ...found].map((r) => ({
      Place: tree.places[r.id].name, 'Name today': tree.places[r.id].now ?? '', People: r.people, From: r.years?.[0] ?? '', To: r.years?.[1] ?? '', Latitude: tree.places[r.id].lat ?? '', Longitude: tree.places[r.id].lon ?? '',
    })));
    window.addEventListener('claude:export', hear);
    return () => window.removeEventListener('claude:export', hear);
  }, [lost, found, tree]);
  return (
    <>
      <div className="place-find">
        <input id="place-find" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Find a place" aria-label="Find a place" />
        <span className="quiet">{plural(lost.length + found.length, 'place')}</span>
      </div>
      <div className="scroll" ref={box}>
        {!items.length && <Empty title={text ? `No place matches “${text.trim()}”` : 'No places for these people yet'} />}
        <div id="place-rows" role="list" aria-label="Places" style={{ height: total }}>
          <div style={{ transform: `translateY(${tops[from]}px)` }}>
            {items.slice(from, to).map((it) => {
              if (it.type === 'head') return <div key={it.text} className="time-head" style={{ height: 58 }} role="listitem"><h2>{it.text}</h2></div>;
              const { row } = it;
              const p = tree.places[row.id];
              const [years] = [row.years ? (row.years[0] === row.years[1] ? String(row.years[0]) : `${row.years[0]}–${row.years[1]}`) : ''];
              return (
                <div key={row.id} className="place-row" style={{ height: 60 }} role="listitem">
                  <button type="button" onClick={() => (it.lost ? openSheet({ type: 'place', place: row.id }) : onOpen(row.id))}>
                    <span><b>{shortPlace(p.name)}</b><small>{p.name.split(',').slice(1).join(',').trim() || p.now}</small></span>
                    <span className="place-count">{plural(row.people, 'person', 'people')}<small>{years}</small></span>
                    {!phone && !it.lost && <span className="place-bar" aria-hidden><i style={{ width: `${Math.max(1.5, (row.people / most) * 100)}%` }}>{row.parts.map((n, i) => n > 0 && <b key={i} style={{ flex: n, background: colors[i] }} />)}</i></span>}
                  </button>
                  {it.lost && canEdit() && <Button icon={MapPinned} onClick={() => onPin(row.id)}>{phone ? 'Place it' : 'Put it on the map'}</Button>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
