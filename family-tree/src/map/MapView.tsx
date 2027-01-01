import { select } from 'd3-selection';
import 'd3-transition';
import { zoom as d3zoom, zoomIdentity, type D3ZoomEvent, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { Maximize, Minus, Pause, Play, Plus } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { QuickFacts } from '../app/Overview';
import { go, useRoute } from '../app/route';
import { usePhone, usePref } from '../app/ui';
import { Tip } from '../fan/FanView';
import { today, yearOf } from '../model/dates';
import { allEvents, datedRange, eventsOf, indexOf, shortPlace } from '../model/kinship';
import { displayName } from '../model/names';
import type { ID } from '../model/types';
import { save } from '../person/forms';
import { useTree } from '../store/store';
import { calm, useDark } from '../theme';
import { useGiveBack } from '../ui/canvas';
import { Button, canEdit, IconButton, plural, Segmented } from '../ui/kit';
import { TYPES, WHAT, type What } from '../views/timeline';
import { chooser, LineKey, WhoPick, type Who } from '../views/who';
import { flows, gather, journeys, spotsIn, spotsOf, stopsOf, type Mark } from './marks';
import { paintLand, paintMarks, type Scene, type Trip } from './paint';
import { PlaceCard } from './PlaceCard';
import { PlaceList } from './PlaceList';
import { loadCounties, loadDetail, loadWorld, SIZE, toEarth, toMap, worldNow } from './world';

interface Prefs {
  as: 'map' | 'list';
  who: Who;
  what: What;
  moves: boolean;
}
const CLOSEST = 260;

export default function MapView() {
  const tree = useTree();
  const phone = usePhone();
  const [prefs, setPrefs] = usePref<Prefs>('map', { as: 'map', who: 'all', what: 'all', moves: true });
  const put = (patch: Partial<Prefs>) => setPrefs({ ...prefs, ...patch });
  // One open place is part of the address. Several under one mark are not.
  const { place } = useRoute();
  const [several, setSeveral] = useState<ID[]>();
  const chosen = useMemo(() => several ?? (place && tree.places[place] ? [place] : undefined), [several, place, tree.places]);
  const setChosen = useCallback((ids: ID[] | undefined) => {
    setSeveral(ids && ids.length > 1 ? ids : undefined);
    go({ place: ids?.length === 1 ? ids[0] : undefined });
  }, []);
  const [placing, setPlacing] = useState<ID>();
  const [year, setYear] = useState<number>();
  const places = Object.values(tree.places);
  const quiet = phone ? 'sr' : '';
  const as = placing ? 'map' : prefs.as;
  const pin = (id: ID) => {
    setPlacing(id);
    setChosen(undefined);
  };
  if (!places.length) {
    return (
      <section className="view" aria-label="Map">
        <div className="page first">
          <h1>No places yet</h1>
          <p>One birthplace is enough to start the map. A town, a county or just a country all work, and old names are matched to where they are today.</p>
          {canEdit() && <QuickFacts />}
        </div>
      </section>
    );
  }
  return (
    <section className="view" aria-label="Map">
      <div className="toolbar wrap">
        <Segmented label="Show places as" value={as} onChange={(v) => { setPlacing(undefined); put({ as: v }); }} options={[{ value: 'map', label: 'Map' }, { value: 'list', label: 'List' }]} />
        {as === 'map' && <label className="tick world"><input id="map-moves" type="checkbox" checked={prefs.moves} onChange={(e) => put({ moves: e.target.checked })} />Moves</label>}
        <WhoPick id="map-who" value={prefs.who} onChange={(who) => put({ who })} quiet={quiet} />
        {as === 'map' && (
          <label className="pick"><span className={quiet}>Events</span>
            <select id="map-what" value={year === undefined ? prefs.what : 'all'} disabled={year !== undefined} onChange={(e) => put({ what: e.target.value as What })}>
              {Object.entries(WHAT).filter(([k]) => k !== 'story').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        )}
      </div>
      {as === 'list' ? <PlaceList who={prefs.who} onPin={pin} onOpen={(id) => { setChosen([id]); put({ as: 'map' }); }} />
        : <Atlas prefs={prefs} chosen={chosen} setChosen={setChosen} placing={placing} setPlacing={setPlacing} year={year} setYear={setYear} />}
    </section>
  );
}

function Atlas({ prefs, chosen, setChosen, placing, setPlacing, year, setYear }: {
  prefs: Prefs; chosen?: ID[] | undefined; setChosen: (ids: ID[] | undefined) => void; placing?: ID | undefined; setPlacing: (id: ID | undefined) => void;
  year?: number | undefined; setYear: (y: number | undefined) => void;
}) {
  const tree = useTree();
  const phone = usePhone();
  const dark = useDark();
  const { person } = useRoute();
  const box = useRef<HTMLDivElement>(null);
  const land = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  useGiveBack(land);
  useGiveBack(top);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [level, setLevel] = useState(0);
  const [, setLoaded] = useState(0);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<{ mark: Mark; x: number; y: number }>();
  const transform = useRef<ZoomTransform>(zoomIdentity);
  const zoom = useRef<ZoomBehavior<HTMLCanvasElement, unknown>>(null);

  const wanted = useMemo(() => chooser(tree, prefs.who), [tree, prefs.who]);
  const all = useMemo(() => journeys(tree), [tree]);
  const types = prefs.what === 'all' || prefs.what === 'story' ? undefined : TYPES[prefs.what];
  const spots = useMemo(() => (year === undefined ? spotsOf(tree, wanted, types) : spotsIn(tree, all, year, wanted)), [tree, all, year, wanted, types]);
  const marks = useMemo(() => gather(tree, spots, 2 ** (level / 3)), [tree, spots, level]);
  const moved = useMemo(() => (prefs.moves ? flows(all, marks, wanted, year === undefined ? undefined : [year - 9, year]) : []), [prefs.moves, all, marks, wanted, year]);
  const trip = useMemo((): Trip | undefined => {
    if (!person || !tree.people[person]) return undefined;
    const stops = stopsOf(tree, person);
    const line = indexOf(tree).lineOf.get(person);
    const events = eventsOf(tree, person).map((e) => e.event);
    return {
      stops, part: typeof line === 'number' ? line : line === undefined ? 4 : 5,
      names: stops.map((s) => {
        const range = datedRange(events.filter((e) => e.placeId === s.place));
        return { name: shortPlace(tree.places[s.place].name), years: range ? (range[0] === range[1] ? String(range[0]) : `${range[0]}–${range[1]}`) : '' };
      }),
    };
  }, [tree, person]);

  const scene = useRef<Scene>(null);
  scene.current = {
    t: transform.current, w: size.w, h: size.h, dpr: Math.min(3, window.devicePixelRatio || 1), dark, marks, flows: moved,
    label: (m) => shortPlace(tree.places[m.spots[0].id]?.name ?? ''),
    ...(worldNow() && { world: worldNow()! }), ...(hover && { hover: hover.mark }), ...(chosen && { chosen: new Set(chosen) }), ...(trip?.stops.length && { trip }),
  };
  const frame = useRef(0);
  const paint = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const s = scene.current;
      if (!s?.w || !land.current || !top.current) return;
      const now = { ...s, t: transform.current };
      for (const c of [land.current, top.current]) {
        const [W, H] = [Math.round(s.w * s.dpr), Math.round(s.h * s.dpr)];
        if (c.width !== W || c.height !== H) [c.width, c.height] = [W, H];
      }
      paintLand(land.current.getContext('2d')!, now.world, now);
      paintMarks(top.current.getContext('2d')!, now);
    });
  }, []);
  useEffect(paint);

  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    let live = true;
    const done = () => live && setLoaded((n) => n + 1);
    loadWorld().then(done, () => live && setFailed(true));
    loadDetail().then(done, () => undefined);
    void document.fonts.load('620 14px "Instrument Sans Variable"').then(done);
    return () => void (live = false);
  }, []);
  const close = level > 10;
  useEffect(() => {
    if (close) loadCounties().then(() => setLoaded((n) => n + 1), () => undefined);
  }, [close]);

  const farthest = Math.max(0.3, Math.min(size.w / SIZE, size.h / 600));
  useEffect(() => {
    if (!size.w) return;
    const z = d3zoom<HTMLCanvasElement, unknown>().scaleExtent([farthest, CLOSEST]).clickDistance(5).tapDistance(12)
      .translateExtent([[-20, 70], [SIZE + 20, 740]]).extent([[0, 0], [size.w, size.h]])
      .on('zoom', (e: D3ZoomEvent<HTMLCanvasElement, unknown>) => {
        transform.current = e.transform;
        setLevel(Math.round(Math.log2(e.transform.k) * 3));
        setHover(undefined);
        paint();
      });
    zoom.current = z;
    const s = select(top.current!);
    s.call(z);
    return () => void s.on('.zoom', null);
  }, [size, farthest, paint]);

  /** Brings a set of points into view, clear of the cards that sit over the map. */
  const fit = useCallback((points: { x: number; y: number }[], closest: number, jump = false) => {
    const { w, h } = scene.current!;
    if (!points.length || !zoom.current || !w) return;
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = Math.min(110, w * 0.15), tall = Math.min(80, h * 0.14);
    const k = Math.min(closest, Math.max(farthest, Math.min((w - pad * 2) / Math.max(1e-6, x1 - x0), (h - tall * 2) / Math.max(1e-6, y1 - y0))));
    const t = zoomIdentity.translate(w / 2, h / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    const s = select(top.current!);
    if (jump || calm()) s.call(zoom.current.transform, t);
    else s.transition().duration(700).call(zoom.current.transform, t);
  }, [farthest]);

  // Starts on the family, and follows when a different part of it is chosen.
  const every = useMemo(() => spotsOf(tree, wanted), [tree, wanted]);
  const shown = useRef('');
  useEffect(() => {
    if (!size.w || !every.length) return;
    const key = prefs.who;
    if (shown.current === key) return;
    const first = !shown.current;
    shown.current = key;
    if (first && (person || chosen)) return;
    fit(every, 24, first);
  }, [size, every, prefs.who, fit, person, chosen]);
  // One person's life fills the map while they're open.
  const followed = useRef('');
  useEffect(() => {
    if (!size.w) return;
    const key = person ?? '';
    if (key === followed.current) return;
    followed.current = key;
    if (trip?.stops.length) fit(trip.stops, 24);
  }, [size, person, trip, fit]);
  const flown = useRef('');
  useEffect(() => {
    if (!size.w || chosen?.length !== 1) return void (flown.current = '');
    if (flown.current === chosen[0]) return;
    flown.current = chosen[0];
    const p = tree.places[chosen[0]];
    if (p?.lat === undefined || p.lon === undefined) return;
    const [x, y] = toMap(p.lat, p.lon);
    const { t, w, h } = { ...scene.current!, t: transform.current };
    const [px, py] = t.apply([x, y]);
    // Stays put when the place is already in the open.
    if (t.k > 3 && px > (phone ? 30 : 400) && px < w - 60 && py > 40 && py < (phone ? h * 0.45 : h - 40)) return;
    const k = Math.max(t.k, 18);
    fit([{ x: x - (phone ? 0 : 170 / k), y: y + (phone ? (h * 0.22) / k : 0) }], k);
  }, [size, chosen, tree, fit, phone]);

  const under = (e: { clientX: number; clientY: number }, reach: number): { mark: Mark; x: number; y: number } | undefined => {
    const r = top.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    let best: Mark | undefined, close = Infinity;
    for (const m of marks) {
      const [mx, my] = transform.current.apply([m.x, m.y]);
      const d = Math.hypot(mx - x, my - y) - m.r;
      if (d < reach && d < close) [best, close] = [m, d];
    }
    return best && { mark: best, x, y };
  };
  const click = (e: React.MouseEvent) => {
    if (placing) {
      const r = top.current!.getBoundingClientRect();
      const at = toEarth(...transform.current.invert([e.clientX - r.left, e.clientY - r.top]));
      save('place a mark', `${shortPlace(tree.places[placing].name)} is on the map.`, (t) => {
        Object.assign(t.places[placing], at, { via: 'pin' });
        delete t.places[placing].guess;
      });
      setChosen([placing]);
      flown.current = placing;
      setPlacing(undefined);
      return;
    }
    const hit = under(e, phone ? 14 : 5);
    if (!hit) return setChosen(undefined);
    const { spots: s } = hit.mark;
    const wide = Math.max(...s.map((a) => Math.hypot(a.x - s[0].x, a.y - s[0].y)));
    // Zooms in while that would pull the places apart. After that, it lists them.
    if (s.length > 1 && wide * CLOSEST > 30 && transform.current.k < CLOSEST * 0.9) fit(s, CLOSEST);
    else setChosen(s.map((x) => x.id));
  };
  const zoomBy = (by: number) => {
    const s = select(top.current!);
    if (zoom.current) (calm() ? s : s.transition().duration(220)).call(zoom.current.scaleBy as never, by);
  };
  const pan = (dx: number, dy: number) => {
    if (zoom.current) select(top.current!).call(zoom.current.translateBy, dx / transform.current.k, dy / transform.current.k);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step = 80;
    const act = ({
      ArrowLeft: () => pan(step, 0), ArrowRight: () => pan(-step, 0), ArrowUp: () => pan(0, step), ArrowDown: () => pan(0, -step),
      '+': () => zoomBy(1.6), '=': () => zoomBy(1.6), '-': () => zoomBy(1 / 1.6), '0': () => fit(every, 24), Escape: () => { setPlacing(undefined); setChosen(undefined); },
    } as Record<string, () => void>)[e.key];
    if (!act) return;
    e.preventDefault();
    act();
  };

  const range = useMemo(() => datedRange(allEvents(tree).filter((e) => e.event.placeId && tree.places[e.event.placeId]?.lat !== undefined).map((e) => e.event)), [tree]);
  const here = spots.reduce((n, s) => n + s.people.size, 0);
  const lost = Object.values(tree.places).filter((p) => p.lat === undefined).length;
  const tipYears = hover && datedRange(allEvents(tree).filter((e) => hover.mark.spots.some((s) => s.id === e.event.placeId)).map((e) => e.event));
  return (
    <>
      <div className={`map-box ${placing ? 'placing' : ''}`} ref={box}>
        <canvas ref={land} aria-hidden />
        <canvas
          ref={top} tabIndex={0} role="application" aria-roledescription="map" style={{ cursor: placing ? 'crosshair' : hover ? 'pointer' : undefined }}
          aria-label="Map of the family's places. Arrow keys move it, plus and minus zoom. The list shows the same places as text."
          onPointerMove={(e) => { if (e.pointerType === 'mouse' && !e.buttons && !placing) setHover(under(e, 3)); }}
          onPointerLeave={() => setHover(undefined)} onClick={click} onKeyDown={onKey}
        />
        {failed && <p className="map-note">The outlines didn't load. The places are still marked.</p>}
        {placing && (
          <div className="map-ask">
            <p>{phone ? 'Tap' : 'Click'} the map where <b>{shortPlace(tree.places[placing].name)}</b> is.</p>
            <Button onClick={() => setPlacing(undefined)}>Cancel</Button>
          </div>
        )}
        {person && trip && !trip.stops.length && <p className="map-note">No mapped places for {displayName(tree.people[person])} yet.</p>}
        {hover && !phone && !person && (
          <Tip x={hover.x} y={hover.y} w={size.w} h={size.h}>
            <b>{shortPlace(tree.places[hover.mark.spots[0].id].name)}</b>
            {hover.mark.spots.length > 1 && <span>and {plural(hover.mark.spots.length - 1, 'place')} nearby</span>}
            <span>{hover.mark.people.size === 1 ? displayName(tree.people[[...hover.mark.people][0]]) : plural(hover.mark.people.size, 'person', 'people')}</span>
            {tipYears && year === undefined && <span className="quiet">{tipYears[0] === tipYears[1] ? tipYears[0] : `${tipYears[0]} to ${tipYears[1]}`}</span>}
          </Tip>
        )}
        <div className="fan-corner">
          <IconButton label="Zoom in" icon={Plus} onClick={() => zoomBy(2)} />
          <IconButton label="Zoom out" icon={Minus} onClick={() => zoomBy(0.5)} />
          <IconButton label="Show every place" icon={Maximize} onClick={() => fit(every, 24)} />
        </div>
        {chosen && !placing && !(phone && person) && <PlaceCard ids={chosen} onPick={setChosen} onPin={(id) => { setPlacing(id); setChosen(undefined); }} onClose={() => setChosen(undefined)} />}
      </div>
      <div className="map-foot">
        {range && range[1] > range[0] && <Years from={range[0]} to={yearOf(today())!} year={year} setYear={setYear} count={here} />}
        <div className="map-key">
          <LineKey />
          <p className="quiet">
            {year !== undefined ? `Everyone alive in ${year}, at their last recorded place. ` : prefs.moves && moved.length > 0 ? 'Curves widen toward where people went. ' : ''}
            {lost > 0 && `${plural(lost, 'place')} not on the map yet, see List. `}
            Places from <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.
          </p>
        </div>
      </div>
    </>
  );
}

/** Moves the map through time. Left alone, it shows every year at once. */
function Years({ from, to, year, setYear, count }: { from: number; to: number; year?: number | undefined; setYear: (y: number | undefined) => void; count: number }) {
  const [playing, setPlaying] = useState(false);
  const at = useRef(year);
  at.current = year;
  useEffect(() => {
    if (!playing) return;
    // The whole story takes about half a minute, however many years it covers.
    const step = Math.max(1, Math.round((to - from) / 300));
    const timer = setInterval(() => {
      const next = (at.current ?? from - step) + step;
      if (next > to) setPlaying(false);
      setYear(Math.min(next, to));
    }, 100);
    return () => clearInterval(timer);
  }, [playing, from, to, setYear]);
  const play = () => {
    if (!playing && (year === undefined || year >= to)) setYear(from);
    setPlaying(!playing);
  };
  return (
    <div className="years">
      <IconButton label={playing ? 'Pause' : 'Play through the years'} icon={playing ? Pause : Play} onClick={play} />
      <input
        id="map-year" type="range" min={from} max={to} value={year ?? to} aria-label="Year" aria-valuetext={year === undefined ? 'All years' : `${year}, ${plural(count, 'person', 'people')}`}
        style={{ '--done': `${(((year ?? to) - from) / (to - from)) * 100}%` } as React.CSSProperties}
        onChange={(e) => { setPlaying(false); setYear(Number(e.target.value)); }}
      />
      <output htmlFor="map-year">{year === undefined ? <b>All years</b> : <><b>{year}</b> <span className="quiet">{plural(count, 'person', 'people')}</span></>}</output>
      {year !== undefined && <Button kind="plain" onClick={() => { setPlaying(false); setYear(undefined); }}>All years</Button>}
    </div>
  );
}
