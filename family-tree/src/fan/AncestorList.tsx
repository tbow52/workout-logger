import { useMemo } from 'react';
import { openSheet } from '../app/ui';
import { birthLike, lifespan, placeName, relationLabel, relationship, startName } from '../model/kinship';
import { displayName } from '../model/names';
import type { ID } from '../model/types';
import { useTree } from '../store/store';
import { Avatar, canEdit, openPerson, plural } from '../ui/kit';
import { namesOf, repeatText } from './draw';
import { buildFan, type Slot } from './layout';

export const generationName = (g: number, many = true): string => {
  const s = many ? 's' : '';
  if (g === 0) return 'Starting person';
  if (g === 1) return `Parent${s}`;
  if (g === 2) return `Grandparent${s}`;
  if (g === 3) return `Great-grandparent${s}`;
  const n = g - 2;
  const t = n % 100;
  const ord = t >= 11 && t <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${ord} great-grandparent${s}`;
};

/** The same ancestors as the chart, as text: easier with a screen reader, and quick to scan for gaps. */
export function AncestorList({ center, gens, pair }: { center: ID; gens: number; pair: boolean }) {
  const tree = useTree();
  const fan = useMemo(() => buildFan(tree, center, gens, pair), [tree, center, gens, pair]);
  return (
    <div className="page ancestors">
      {fan.rows.map((row, g) => {
        const slots = [...row.values()].sort((a, b) => a.i - b.i);
        const known = slots.filter((s) => s.id);
        const again = slots.filter((s) => s.again);
        const open = slots.filter((s) => !s.id && !s.again);
        const twice = fan.filled[g] - known.length;
        if (!slots.length) return null;
        return (
          <section key={g}>
            <h2>{pair && g === 1 ? startName(tree) : generationName(g - (pair ? 1 : 0))}{g > (pair ? 1 : 0) && <span className="quiet"> {fan.filled[g].toLocaleString('en-US')} of {(2 ** g).toLocaleString('en-US')} known{twice > 0 && `, ${twice.toLocaleString('en-US')} already listed`}</span>}</h2>
            <ul className="person-grid">
              {known.map((s) => <Known key={s.i} slot={s} />)}
              {canEdit() && open.slice(0, 40).map((s) => (
                <li key={s.i}>
                  <button type="button" className="person-row add" onClick={() => openSheet({ type: 'add-person', rel: s.as, of: s.child })}>
                    <span className="avatar blank" aria-hidden>+</span>
                    <span><b>Add {s.as}</b><small>of {displayName(tree.people[s.child!])}</small></span>
                  </button>
                </li>
              ))}
            </ul>
            {again.map((s) => <p key={s.i} className="quiet">{repeatText(tree, s.again!.side)}: {namesOf(tree, s.again!)}.</p>)}
            {open.length > 40 && <p className="quiet">{plural(open.length - 40, 'more parent')} not known in this generation.</p>}
          </section>
        );
      })}
    </div>
  );

  function Known({ slot }: { slot: Slot }) {
    const p = tree.people[slot.id!];
    const link = pair ? relationLabel(tree, p.id) : relationship(tree, center, p.id);
    // The label from a couple already says "maybe".
    const more = [link === 'you' ? '' : slot.doubt && !pair ? `maybe ${link}` : link, lifespan(p), placeName(tree, birthLike(p)?.placeId)];
    return (
      <li>
        <button type="button" className="person-row" onClick={() => openPerson(p.id)}>
          <Avatar id={p.id} size={40} />
          <span><b>{displayName(p)}</b><small>{more.filter(Boolean).join(' · ')}</small></span>
        </button>
      </li>
    );
  }
}
