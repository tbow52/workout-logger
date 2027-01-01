import { ChevronLeft, MapPin, MapPinned, Pencil, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { go } from '../app/route';
import { openSheet, usePhone } from '../app/ui';
import { allEvents, datedRange, indexOf, shortPlace } from '../model/kinship';
import { yearLabel } from '../model/dates';
import { displayName } from '../model/names';
import { happened } from '../model/phrases';
import type { ID } from '../model/types';
import { useTree } from '../store/store';
import { lineFill } from '../theme';
import { Button, canEdit, IconButton, openPerson, plural } from '../ui/kit';

/** What happened in a place, beside the map. When several places share a mark, it lists them first. */
export function PlaceCard({ ids, onPick, onPin, onClose }: { ids: ID[]; onPick: (ids: ID[]) => void; onPin: (id: ID) => void; onClose: () => void }) {
  const tree = useTree();
  const known = ids.filter((id) => tree.places[id]);
  const [from, setFrom] = useState<ID[]>();
  const id = known[0];
  if (!id) return null;
  if (known.length > 1) {
    return (
      <aside className="place-card" aria-label="Places">
        <header><h2>{plural(known.length, 'place')} here</h2><IconButton label="Close" icon={X} onClick={onClose} /></header>
        <ul className="place-names">
          {known.map((x) => <li key={x}><button type="button" className="person-row" onClick={() => { setFrom(known); onPick([x]); }}><MapPin size={18} aria-hidden /><span><b>{shortPlace(tree.places[x].name)}</b><small>{tree.places[x].name.split(',').slice(1).join(',').trim()}</small></span></button></li>)}
        </ul>
      </aside>
    );
  }
  return <OnePlace key={id} id={id} onPin={onPin} onClose={onClose} onBack={from?.includes(id) ? () => onPick(from) : undefined} />;
}

function OnePlace({ id, onPin, onClose, onBack }: { id: ID; onPin: (id: ID) => void; onClose: () => void; onBack?: (() => void) | undefined }) {
  const tree = useTree();
  const phone = usePhone();
  const place = tree.places[id];
  const { lineOf } = indexOf(tree);
  const [shown, setShown] = useState(40);
  const events = useMemo(() => allEvents(tree).filter(({ event }) => event.placeId === id), [tree, id]);
  const docs = Object.values(tree.docs).filter((d) => d.placeId === id);
  const people = new Set(events.flatMap((e) => e.people));
  const years = datedRange(events.map((e) => e.event));
  const [first, ...rest] = place.name.split(',').map((s) => s.trim());
  return (
    <aside className="place-card" aria-label={place.name}>
      <header>
        {onBack && <IconButton label="Back to the places here" icon={ChevronLeft} onClick={onBack} />}
        <div>
          <h2>{first}</h2>
          {rest.length > 0 && <p>{rest.join(', ')}</p>}
        </div>
        <IconButton label="Close" icon={X} onClick={onClose} />
      </header>
      {place.now && <p className="quiet">Now {place.now}</p>}
      <p className="quiet">{[people.size > 0 && plural(people.size, 'person', 'people'), years && (years[0] === years[1] ? String(years[0]) : `${years[0]} to ${years[1]}`)].filter(Boolean).join(', ') || 'No events here'}</p>
      {place.lat === undefined ? <p className="hint">This place isn't on the map yet.</p>
        : place.via === 'region' ? <p className="hint">Only a region is named, so this mark is in the middle of it.</p>
          : place.via === 'pin' && !rest.length ? <p className="hint">Only {first} is named. This mark was put where it most likely means, which is a guess.</p>
          : place.guess ? <p className="hint">More than one place has this name. The mark is on the largest.</p> : null}
      {canEdit() && (
        <div className="row">
          <Button icon={MapPinned} onClick={() => onPin(id)}>{place.lat === undefined ? 'Put it on the map' : 'Move the mark'}</Button>
          <Button kind="plain" icon={Pencil} onClick={() => openSheet({ type: 'place', place: id })}>Edit</Button>
        </div>
      )}
      <ul className="place-events">
        {events.slice(0, shown).map(({ event: e, people: who }) => {
          const { words, label } = happened(e);
          return (
            <li key={`${who[0]}${e.id}`}>
              <button type="button" onClick={() => (phone ? go({ person: who[0], peek: true }) : openPerson(who[0]))}>
                <span className="year">{yearLabel(e.date).replace(/^(before|after) /, (x) => (x[0] === 'b' ? '<' : '>')) || '–'}</span>
                <i className="dot" style={{ background: lineFill(lineOf.get(who[0])) }} />
                <span><b>{who.map((p) => displayName(tree.people[p])).join(' and ')}</b> {words && e.type !== 'residence' ? words : e.type === 'residence' ? 'lived here' : `: ${label}`}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {events.length > shown && <Button onClick={() => setShown(shown + 200)}>Show {Math.min(200, events.length - shown)} more</Button>}
      {docs.length > 0 && <p className="quiet">{plural(docs.length, 'document')} from here: {docs.map((d, i) => <span key={d.id}>{i > 0 && ', '}<a href={`#documents-d-${d.id}`} onClick={(e) => { e.preventDefault(); go({ view: 'documents', doc: d.id }); }}>{d.title}</a></span>)}</p>}
    </aside>
  );
}
