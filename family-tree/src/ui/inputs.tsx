import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { formatDate, parseDate } from '../model/dates';
import { displayName, fold, words } from '../model/names';
import { lifespan, relationship } from '../model/kinship';
import type { DateValue, ID, Place, Tree } from '../model/types';
import { places, type PlaceHit } from '../places';
import { useTree } from '../store/store';
import { Avatar } from './kit';

export interface Choice<T> {
  key: string;
  value: T;
  label: ReactNode;
  hint?: ReactNode;
}

/** A text box with suggestions. Anything typed is allowed; picking a suggestion is a shortcut. */
export function Combo<T>({ text, onText, choices, onPick, id, placeholder, label, autoFocus, onBlur, invalid, replace }: {
  text: string; onText: (s: string) => void; choices: Choice<T>[]; onPick: (v: T) => void; id?: string;
  placeholder?: string; label?: string; autoFocus?: boolean; onBlur?: () => void; invalid?: boolean;
  /** Selects what's there on entry, so typing starts over. */
  replace?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const list = useId();
  const shown = open && choices.length > 0;
  const pick = (c: Choice<T>) => {
    onPick(c.value);
    setOpen(false);
    setAt(-1);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      setAt((n) => (choices.length ? (n + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length : -1));
    } else if (e.key === 'Enter' && shown && at >= 0) {
      e.preventDefault();
      pick(choices[at]);
    } else if (e.key === 'Escape' && shown) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };
  return (
    <span className="combo">
      <input
        id={id} type="text" role="combobox" aria-expanded={shown} aria-controls={list} aria-autocomplete="list" aria-label={label}
        aria-activedescendant={shown && at >= 0 ? `${list}-${at}` : undefined} aria-invalid={invalid || undefined}
        autoComplete="off" autoCorrect="off" spellCheck={false} placeholder={placeholder} value={text} data-autofocus={autoFocus || undefined}
        onChange={(e) => { onText(e.target.value); setOpen(true); setAt(-1); }}
        onFocus={(e) => { setOpen(true); if (replace) e.target.select(); }} onBlur={() => { setOpen(false); onBlur?.(); }} onKeyDown={keys}
      />
      {shown && (
        <span className="combo-list" role="listbox" id={list}>
          {choices.map((c, i) => (
            <span
              key={c.key} role="option" id={`${list}-${i}`} aria-selected={i === at} className={i === at ? 'on' : ''}
              onPointerDown={(e) => { e.preventDefault(); pick(c); }} onPointerEnter={() => setAt(i)}
            >
              <span>{c.label}</span>{c.hint && <small>{c.hint}</small>}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

/** Takes dates as people write them and shows how each one was read. */
export function DateInput({ value, onChange, label = 'Date', id, placeholder = '12 March 1845, about 1850, before 1900' }: {
  value: string; onChange: (s: string) => void; label?: string; id?: string; placeholder?: string;
}) {
  const read = parseDate(value);
  const shown = formatDate(read);
  const vague = read && !read.a;
  const same = fold(shown).replace(/\W/g, '') === fold(value).replace(/\W/g, '');
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input id={id} type="text" inputMode="text" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      {value.trim() && (vague || !same) && <span className="hint">{vague ? "Not a date I can place, so it's kept as you wrote it" : read?.text ? `Kept as written, sorted under ${read.a!.y}` : shown}</span>}
    </label>
  );
}

/** The text to put in a date box so that editing starts from what is stored. */
export function dateText(d: DateValue | undefined): string {
  if (!d) return '';
  return formatDate(d).replace(' (Julian calendar)', '').replace(/ \((calculated|estimated)\)/, '');
}
/** Keeps details the text box can't show, such as the calendar, when the text wasn't changed. */
export const dateFrom = (text: string, before: DateValue | undefined): DateValue | undefined =>
  text.trim() === dateText(before) ? before : parseDate(text);

export interface PlaceValue {
  name: string;
  at?: Pick<Place, 'lat' | 'lon' | 'via' | 'now' | 'guess'>;
}
const fromHit = (h: PlaceHit): PlaceValue => ({ name: h.label, at: { lat: h.lat, lon: h.lon, via: h.via, ...(h.guess && { guess: true }) } });

export function PlaceInput({ value, onChange, label = 'Place', id, placeholder = 'Town, county, state or country' }: {
  value: PlaceValue; onChange: (v: PlaceValue) => void; label?: string; id?: string; placeholder?: string;
}) {
  const tree = useTree();
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const turn = useRef(0);
  useEffect(() => {
    const mine = ++turn.current;
    const text = value.name.trim();
    if (text.length < 2 || value.at) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => {
      places().then((p) => p.search(text)).then((h) => mine === turn.current && setHits(h), () => undefined);
    }, 90);
    return () => clearTimeout(t);
  }, [value]);
  const typed = words(value.name);
  const mine = value.at || !typed.length ? [] : Object.values(tree.places).filter((p) => {
    const have = words(p.name);
    return typed.every((w) => have.some((h) => h.startsWith(w)));
  }).slice(0, 4);
  const known = new Set(mine.map((p) => fold(p.name)));
  const choices: Choice<PlaceValue>[] = [
    ...mine.map((p) => ({ key: p.id, value: { name: p.name, at: { lat: p.lat, lon: p.lon, via: p.via, now: p.now, guess: p.guess } }, label: p.name, hint: 'In your tree' })),
    ...hits.filter((h) => !known.has(fold(h.label))).slice(0, 7).map((h) => ({ key: `${h.label}${h.lat}`, value: fromHit(h), label: h.label })),
  ];
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <Combo id={id} text={value.name} placeholder={placeholder} choices={choices} onPick={onChange} onText={(name) => onChange({ name })} />
    </label>
  );
}

export const placeValue = (tree: Tree, id: ID | undefined): PlaceValue => {
  const p = id ? tree.places[id] : undefined;
  return p ? { name: p.name, at: { lat: p.lat, lon: p.lon, via: p.via, now: p.now, guess: p.guess } } : { name: '' };
};

/** People whose name has every typed word in it, closest matches first. */
export function findPeople(tree: Tree, text: string, limit = 8, skip: ID[] = []): ID[] {
  const typed = words(text);
  if (!typed.length) return [];
  const hidden = new Set(skip);
  const found: { id: ID; rank: number }[] = [];
  for (const p of Object.values(tree.people)) {
    if (hidden.has(p.id)) continue;
    let rank = 9;
    p.names.forEach((n, i) => {
      const have = words(`${n.prefix ?? ''} ${n.given ?? ''} ${n.nick ?? ''} ${n.surname ?? ''} ${n.suffix ?? ''}`);
      if (!typed.every((w) => have.some((h) => h.startsWith(w)))) return;
      const exact = typed.filter((w) => have.includes(w)).length;
      rank = Math.min(rank, (i ? 1 : 0) + (have[0]?.startsWith(typed[0]) ? 0 : 0.5) + (typed.length - exact) * 0.25);
    });
    if (rank < 9) found.push({ id: p.id, rank });
  }
  return found.sort((a, b) => a.rank - b.rank || displayName(tree.people[a.id]).localeCompare(displayName(tree.people[b.id]))).slice(0, limit).map((x) => x.id);
}

export function personChoice(tree: Tree, id: ID): Choice<ID> {
  const p = tree.people[id];
  const root = tree.meta.tree.rootId;
  const more = [lifespan(p), root && relationship(tree, root, id)].filter(Boolean).join(' · ');
  return { key: id, value: id, label: <span className="with-avatar"><Avatar id={id} size={28} />{displayName(p)}</span>, hint: more };
}

/** Chooses one person already in the tree. */
export function PersonInput({ value, onChange, label, id }: { value: ID; onChange: (v: ID) => void; label: string; id?: string }) {
  const tree = useTree();
  const [text, setText] = useState<string>();
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <Combo
        id={id} text={text ?? displayName(tree.people[value])} placeholder="Type a name" replace onText={setText} onBlur={() => setText(undefined)}
        choices={text?.trim() ? findPeople(tree, text).map((p) => personChoice(tree, p)) : []}
        onPick={(p) => { onChange(p); setText(undefined); }}
      />
    </label>
  );
}

/** Chooses people already in the tree, shown as removable chips. */
export function PeopleInput({ value, onChange, label = 'People', id }: { value: ID[]; onChange: (v: ID[]) => void; label?: string; id?: string }) {
  const tree = useTree();
  const [text, setText] = useState('');
  const own = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id ?? own}>{label}</label>
      {value.length > 0 && (
        <span className="chips">
          {value.filter((p) => tree.people[p]).map((p) => (
            <button key={p} type="button" className="chip" onClick={() => onChange(value.filter((x) => x !== p))} aria-label={`Remove ${displayName(tree.people[p])}`}>
              {displayName(tree.people[p])}<span aria-hidden>×</span>
            </button>
          ))}
        </span>
      )}
      <Combo
        id={id ?? own} text={text} placeholder={value.length ? 'Add another person' : 'Type a name'} onText={setText}
        choices={findPeople(tree, text, 8, value).map((p) => personChoice(tree, p))}
        onPick={(p) => { onChange([...value, p]); setText(''); }}
      />
    </div>
  );
}
