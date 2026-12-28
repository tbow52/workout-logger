import { BookOpenText, FileText, Globe } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { QuickFacts } from '../app/Overview';
import { go, useRoute } from '../app/route';
import { usePhone, usePref } from '../app/ui';
import { PersonTip, Tip } from '../fan/FanView';
import { yearFraction, today } from '../model/dates';
import { lifespan, relationLabel, startPair } from '../model/kinship';
import { displayName } from '../model/names';
import type { ID } from '../model/types';
import { useTree } from '../store/store';
import { INK, lineFill, NEUTRAL, partColors, STRONG, TINTS, useDark } from '../theme';
import { Button, canEdit, Empty, openPerson, PersonLink, plural, Segmented } from '../ui/kit';
import { textWidth, useRows, useWidth } from '../ui/window';
import { decadeOf, decades, lives, timelineRows, WARS, WHAT, type Life, type Row, type What } from './timeline';
import { LineKey, lineNames, WhoPick, type Who } from './who';

interface Prefs {
  as: 'events' | 'lives';
  who: Who;
  what: What;
  world: boolean;
}

export default function TimelineView() {
  const phone = usePhone();
  const [prefs, setPrefs] = usePref<Prefs>('timeline', { as: 'events', who: 'all', what: 'all', world: true });
  const put = (patch: Partial<Prefs>) => setPrefs({ ...prefs, ...patch });
  const quiet = phone ? 'sr' : '';
  return (
    <section className="view" aria-label="Timeline">
      <div className="toolbar wrap">
        <Segmented label="Show" value={prefs.as} onChange={(as) => put({ as })} options={[{ value: 'events', label: 'Events' }, { value: 'lives', label: 'Lives' }]} />
        <label className="tick world"><input id="time-world" type="checkbox" checked={prefs.world} onChange={(e) => put({ world: e.target.checked })} />{prefs.as === 'lives' ? 'Wars' : 'World events'}</label>
        <WhoPick id="time-who" value={prefs.who} onChange={(who) => put({ who })} quiet={quiet} />
        {prefs.as === 'events' && (
          <label className="pick"><span className={quiet}>Events</span>
            <select id="time-what" value={prefs.what} onChange={(e) => put({ what: e.target.value as What })}>{Object.entries(WHAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
        )}
      </div>
      {prefs.as === 'lives' ? <Lives who={prefs.who} wars={prefs.world} /> : <Events {...prefs} onClear={() => put({ who: 'all', what: 'all' })} />}
    </section>
  );
}

/** Shown until the first date goes in: the same short form as on the chart, so there's something to do. */
function NoDates({ filtered, onClear }: { filtered: boolean; onClear?: () => void }) {
  if (filtered) return <div className="page"><Empty title="Nothing matches" action={<Button onClick={onClear}>Show every event</Button>} /></div>;
  return (
    <div className="page first">
      <h1>No dates yet</h1>
      <p>One birth year is enough to start the timeline. A rough one, such as about 1945, works too.</p>
      {canEdit() && <QuickFacts />}
    </div>
  );
}

type Item = { type: 'head'; text: string; count: string; decade?: number } | { type: 'row'; row: Row };

/** Room for "your 10th great-grandmother", or for "maybe Kristina's 9th great-grandmother" when a couple is the start. */
const RELATION = 226, NAMED_RELATION = 296;

function Events({ who, what, world, onClear }: Prefs & { onClear: () => void }) {
  const tree = useTree();
  const phone = usePhone();
  const { person } = useRoute();
  const { dated, undated } = useMemo(() => timelineRows(tree, who, what, world), [tree, who, what, world]);
  const bins = useMemo(() => decades(dated), [dated]);
  const [area, width] = useWidth<HTMLDivElement>();
  const relation = startPair(tree) ? NAMED_RELATION : RELATION;

  const items = useMemo(() => {
    const out: Item[] = [];
    const totals = new Map(bins.map((b) => [b.decade, b.total]));
    let open: number | undefined;
    for (const row of dated) {
      const decade = decadeOf(row.year!);
      if (decade !== open) out.push({ type: 'head', text: `${decade}s`, count: totals.get(decade) ? plural(totals.get(decade)!, 'event') : '', decade });
      open = decade;
      out.push({ type: 'row', row });
    }
    if (undated.length) out.push({ type: 'head', text: 'No date yet', count: plural(undated.length, 'event') }, ...undated.map((row): Item => ({ type: 'row', row })));
    return out;
  }, [dated, undated, bins]);

  // Long names and places take a second line, so heights are worked out before anything is drawn.
  const columns = width >= 880;
  const heights = useMemo(() => {
    // The same sums as .time-row.columns in the styles.
    const shared = width - 176 - relation;
    const room = columns ? shared * 0.55 : Math.max(160, width - (phone ? 30 : 144));
    return items.map((it) => {
      if (it.type === 'head') return 64;
      if (it.row.type === 'world') return columns ? 34 : 38;
      const words = `${it.row.type === 'event' ? it.row.people.map((p) => displayName(tree.people[p])).join(' and ') : ''} ${it.row.what}`;
      const lines = textWidth(words, 16, 600) > room ? 2 : 1;
      if (columns) return Math.max(lines, textWidth([it.row.place, it.row.rest].filter(Boolean).join(' · '), 16) > shared * 0.45 ? 2 : 1) * 22 + 16;
      return 20 + 22 * lines + 20 * small(it.row, phone, it.row.about).length;
    });
  }, [items, width, columns, phone, tree, relation]);
  const { box, from, to, at, tops, total, scrollTo } = useRows(heights);

  // A new filter starts from the top.
  const key = `${who}${what}`;
  const last = useRef(key);
  useEffect(() => {
    if (last.current !== key) box.current?.scrollTo({ top: 0 });
    last.current = key;
  }, [key, box]);

  useEffect(() => {
    const hear = (e: Event) => (e as CustomEvent<{ setRows?: (sel: string, rows: object[]) => void }>).detail?.setRows?.('#time-rows', [...dated, ...undated].map((r) => ({
      Date: r.when, Who: r.people.map((p) => displayName(tree.people[p])).join(' and '), What: r.what.replace(/^: /, ''), Place: r.place ?? '', Details: r.rest ?? '', Relation: r.about ? relationLabel(tree, r.about) : '',
    })));
    window.addEventListener('claude:export', hear);
    return () => window.removeEventListener('claude:export', hear);
  }, [dated, undated, tree]);

  if (!dated.length) return <NoDates filtered={(who !== 'all' || what !== 'all') && timelineRows(tree, 'all', 'all', false).dated.length > 0} onClear={onClear} />;
  let now: number | undefined;
  for (let i = Math.min(at, items.length - 1); i >= 0 && now === undefined; i--) {
    const it = items[i];
    if (it.type === 'head') now = it.decade ?? bins.at(-1)!.decade;
  }
  const jump = (decade: number) => {
    const i = items.findIndex((it) => it.type === 'head' && (it.decade ?? Infinity) >= decade);
    if (i >= 0) scrollTo(i);
  };
  return (
    <>
      <Decades bins={bins} now={now ?? bins[0].decade} onPick={jump} />
      <div className="scroll times" ref={box}>
        <div ref={area} style={{ '--relation': `${relation}px` } as React.CSSProperties}>
          <div id="time-rows" role="list" aria-label="Events" style={{ height: total, position: 'relative' }}>
            <div style={{ transform: `translateY(${tops[from]}px)` }}>
              {items.slice(from, to).map((it, i) => {
                const style = { height: heights[from + i] };
                return it.type === 'head'
                  ? <div key={it.text} className="time-head" style={style} role="listitem"><h2>{it.text}</h2>{it.count && <span className="quiet">{it.count}</span>}</div>
                  : <EventRow key={it.row.key} row={it.row} columns={columns} phone={phone} style={style} on={!!person && it.row.people.includes(person)} />;
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** The small type under an event: when and where it was, then any detail and who they are to you. */
const small = (r: Row, phone: boolean, relation: string | undefined): string[] =>
  [[phone && (r.when || 'no date'), r.place], [r.rest, relation]].map((x) => x.filter(Boolean).join(' · ')).filter(Boolean);

function EventRow({ row, columns, phone, style, on }: { row: Row; columns: boolean; phone: boolean; style: React.CSSProperties; on: boolean }) {
  const tree = useTree();
  if (row.type === 'world') {
    return <div className="time-row world" role="listitem" style={style}><span className="when">{row.when}</span><Globe size={14} strokeWidth={1.8} aria-label="World event" /><span className="quiet">{row.what}</span></div>;
  }
  const relation = row.about && relationLabel(tree, row.about);
  const open = () => {
    if (row.doc) go({ view: 'documents', doc: row.doc });
    else if (row.people[0]) openPerson(row.people[0], row.type === 'story' ? 'stories' : undefined);
  };
  return (
    <div className={`time-row ${columns ? 'columns' : ''} ${on ? 'on' : ''}`} role="listitem" style={style} onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) open(); }}>
      <span className="when">{row.when || 'no date'}</span>
      {row.type === 'event' ? <i className="dot" style={{ background: lineFill(row.line) }} /> : row.type === 'story' ? <BookOpenText size={16} aria-label="Story" /> : <FileText size={16} aria-label="Document" />}
      <span className="what">
        <span>
          {row.type === 'event' ? row.people.map((p, i) => <span key={p}>{i > 0 && ' and '}<PersonLink id={p} /></span>) : <button type="button" className="link" onClick={open}><b>{row.what}</b></button>}
          {row.type === 'event' && (row.what.startsWith(':') ? row.what : ` ${row.what}`)}
          {row.unsure && <em> (not confirmed)</em>}
        </span>
        {!columns && small(row, phone, relation).map((x, i) => <small key={i}>{x}</small>)}
      </span>
      {columns && <span className="where"><span>{[row.place, row.rest].filter(Boolean).join(' · ')}</span></span>}
      {columns && <span className="rel quiet">{relation}</span>}
    </div>
  );
}

/** How the family's events spread over the decades. Click or drag along it to move through the list. */
function Decades({ bins, now, onPick }: { bins: ReturnType<typeof decades>; now: number; onPick: (decade: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const phone = usePhone();
  const dark = useDark();
  const [over, setOver] = useState<number>();
  const H = phone ? 46 : 60;
  const colors = partColors(dark ? 'dark' : 'light');
  const step = w / bins.length;
  const top = Math.max(...bins.map((b) => b.total));
  const shown = bins.find((b) => b.decade === over);
  const all = bins.reduce((n, b) => n + b.total, 0);
  const under = (e: React.PointerEvent) => bins[Math.min(bins.length - 1, Math.max(0, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / step)))].decade;
  const every = [10, 20, 50, 100, 200].find((n) => (step * n) / 10 >= 52) ?? 500;
  const gap = step > 9 ? 2 : 1;
  return (
    <div className="decades">
      <div className="decades-top"><p>{shown ? <><b>{shown.decade}s</b> <span className="quiet">{shown.total ? plural(shown.total, 'event') : 'nothing recorded'}</span></> : <><b>{plural(all, 'event')}</b> <span className="quiet">over {plural(bins.length, 'decade')}</span></>}</p><LineKey /></div>
      <div ref={ref}>
        {w > 0 && (
          <svg
            width={w} height={H + 20} role="slider" tabIndex={0} aria-label="Decade" aria-valuemin={bins[0].decade} aria-valuemax={bins.at(-1)!.decade} aria-valuenow={now} aria-valuetext={`${now}s, ${plural(bins.find((b) => b.decade === now)?.total ?? 0, 'event')}`}
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setOver(under(e)); onPick(under(e)); }}
            onPointerMove={(e) => { const d = under(e); setOver(d); if (e.buttons) onPick(d); }}
            onPointerUp={(e) => { if (e.pointerType !== 'mouse') setOver(undefined); }} onPointerLeave={() => setOver(undefined)} onPointerCancel={() => setOver(undefined)}
            onKeyDown={(e) => {
              const go = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10, PageDown: -50, PageUp: 50, Home: -1e5, End: 1e5 }[e.key];
              if (!go) return;
              e.preventDefault();
              onPick(Math.min(bins.at(-1)!.decade, Math.max(bins[0].decade, now + go)));
            }}
          >
            <rect className="decade-now" x={((now - bins[0].decade) / 10) * step} width={step} height={H} />
            {over !== undefined && over !== now && <rect className="decade-over" x={((over - bins[0].decade) / 10) * step} width={step} height={H} />}
            {bins.map((b, i) => {
              let y = H;
              return b.parts.map((n, l) => {
                if (!n) return null;
                const h = Math.max(1.5, (n / top) * (H - 4));
                y -= h;
                return <rect key={`${b.decade}${l}`} x={i * step + gap / 2} y={y} width={Math.max(1, step - gap)} height={Math.max(1, h - (h > 4 ? 1 : 0))} fill={colors[l]} />;
              });
            })}
            <line x1={0} x2={w} y1={H + 0.5} y2={H + 0.5} />
            {bins.map((b, i) => b.decade % every === 0 && i * step < w - 34 && <text key={b.decade} x={i * step + 1} y={H + 15}>{b.decade}</text>)}
          </svg>
        )}
      </div>
    </div>
  );
}

/** One bar for each life, from birth to death, so it's plain who was alive at the same time. */
function Lives({ who, wars }: { who: Who; wars: boolean }) {
  const tree = useTree();
  const phone = usePhone();
  const dark = useDark();
  const { person } = useRoute();
  const present = yearFraction(today())!;
  const { groups, undated } = useMemo(() => lives(tree, who, present), [tree, who, present]);
  const names = useMemo(() => lineNames(tree), [tree]);
  const [area, width] = useWidth<HTMLDivElement>();
  const [over, setOver] = useState<{ id: ID; from: number; to: number; x: number; y: number }>();
  const tall = phone ? 38 : 30;

  type LifeItem = { type: 'head'; line?: number; count: number } | { type: 'life'; life: Life };
  const items = useMemo(() => groups.flatMap((g): LifeItem[] => [
    ...(g.line !== undefined ? [{ type: 'head' as const, line: g.line, count: g.people.length }] : []), ...g.people.map((life) => ({ type: 'life' as const, life })),
  ]), [groups]);
  const heights = useMemo(() => items.map((it) => (it.type === 'head' ? 54 : tall)), [items, tall]);
  const { box, from, to, tops, total } = useRows(heights);
  if (!items.length) return <NoDates filtered={who !== 'all' && undated.length < Object.keys(tree.people).length && lives(tree, 'all', present).groups.length > 0} />;

  let [start, end] = [Infinity, -Infinity];
  for (const it of items) if (it.type === 'life') [start, end] = [Math.min(start, it.life.from), Math.max(end, it.life.to)];
  [start, end] = [Math.floor(start / 10) * 10, Math.max(Math.ceil(end / 10) * 10, start + 20)];
  const x = (year: number) => 2 + ((year - start) / (end - start)) * (width - 4);
  const every = [10, 20, 50, 100, 200].find((n) => (n / (end - start)) * width >= 56) ?? 500;
  const ticks: number[] = [];
  for (let y = Math.ceil(start / every) * every; y <= end - every * 0.3; y += every) ticks.push(y);

  // A band is drawn only when its name fits above it, so none goes unexplained.
  const bands: { from: number; to: number; name: string; at: number }[] = [];
  let free = 0;
  for (const [a, b, name] of wars && !phone ? WARS : []) {
    const wide = textWidth(name, 13);
    const at = (x(a) + x(b + 1)) / 2 - wide / 2;
    if (a < start || b > end || at < free || at + wide > width) continue;
    bands.push({ from: a, to: b + 1, name, at });
    free = at + wide + 10;
  }
  const mode = dark ? 'dark' : 'light';
  return (
    <div className="scroll lives" ref={box}>
      <div className="axis" style={{ height: bands.length ? 44 : 26 }}>
        {bands.map((b) => <span key={b.name} className="war" style={{ left: b.at }}>{b.name}</span>)}
        {ticks.map((y) => <span key={y} style={{ left: x(y), bottom: 3 }}>{y}</span>)}
      </div>
      <div ref={area} className="lives-in" style={{ height: total }} onPointerLeave={() => setOver(undefined)}>
        {width > 0 && (
          <>
            {bands.map((b) => <i key={b.name} className="band" style={{ left: x(b.from), width: x(b.to) - x(b.from) }} />)}
            {ticks.map((y) => <i key={y} className="tickline" style={{ left: x(y) }} />)}
            {over && <i className="band over" style={{ left: x(over.from), width: x(over.to) - x(over.from) }} />}
            {items.slice(from, to).map((it, i) => {
              const top = tops[from + i];
              if (it.type === 'head') return <h2 key={`h${it.line}`} className="life-head" style={{ top }}><i className="dot" style={{ background: STRONG[it.line!] }} />{names[it.line!]}'s line<span className="quiet">{plural(it.count, 'person', 'people')}</span></h2>;
              const { life } = it;
              const [a, b] = [x(life.from), Math.max(x(life.to), x(life.from) + 5)];
              const step = life.depth === undefined ? 4 : Math.min(10, Math.max(0, life.depth - 2));
              const line = life.line;
              const fill = line === 'self' ? INK[mode].ink : line === 'f' || line === 'm' ? lineFill(line) : (typeof line === 'number' ? TINTS[mode][line] : NEUTRAL[mode])[life.depth === undefined && line !== undefined && typeof line !== 'number' ? 1 : step];
              const strong = line === 'self' || line === 'f' || line === 'm' || step === 0;
              const name = displayName(tree.people[life.id]);
              const wide = textWidth(name, 14, 560) + 14;
              const inside = b - a >= wide;
              const right = !inside && b + wide < width;
              return (
                <button
                  key={life.id} type="button" className={`life ${life.id === person ? 'on' : ''}`} style={{ top, height: tall }} aria-label={[name, relationLabel(tree, life.id), lifespan(tree.people[life.id])].filter(Boolean).join(', ')} onClick={() => (phone ? go({ person: life.id, peek: true }) : openPerson(life.id))}
                  onPointerEnter={(e) => { if (e.pointerType === 'mouse') { const r = box.current!.getBoundingClientRect(); setOver({ id: life.id, from: life.from, to: life.to, x: e.clientX - r.left, y: e.clientY - r.top + box.current!.scrollTop }); } }}
                >
                  <i style={{ left: a, width: b - a, background: fill, ...(life.openEnd && { maskImage: 'linear-gradient(90deg,#000 55%,transparent)' }), ...(life.openStart && { maskImage: 'linear-gradient(270deg,#000 55%,transparent)' }) }} />
                  <span style={{ ...(inside || right ? { left: inside ? a + 7 : b + 6 } : { right: width - a + 6 }), ...(inside && { color: line === 'self' ? INK[mode].bg : strong || dark ? '#fff' : INK.light.ink }) }}>{name}</span>
                </button>
              );
            })}
          </>
        )}
      </div>
      {over && !phone && <Tip x={over.x} y={over.y + 14} w={width + 24} h={(box.current?.scrollTop ?? 0) + (box.current?.clientHeight ?? 0)}><PersonTip id={over.id} /></Tip>}
      {undated.length > 0 && (
        <div className="undated">
          <h2>{plural(undated.length, 'person', 'people')} without any dates</h2>
          <p className="chips">{undated.slice(0, 30).map((id) => <PersonLink key={id} id={id} className="chip" />)}</p>
          {undated.length > 30 && <p className="quiet">and {undated.length - 30} more</p>}
        </div>
      )}
    </div>
  );
}
