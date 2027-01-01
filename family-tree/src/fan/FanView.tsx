import { select } from 'd3-selection';
import 'd3-transition';
import { zoom as d3zoom, zoomIdentity, type D3ZoomEvent, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { ArrowLeft, ImageDown, List, Maximize, Minus, Plus, SlidersHorizontal, SunMedium } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { go, useRoute } from '../app/route';
import { openSheet, toast, useMedia, usePhone, usePref } from '../app/ui';
import { saveFile } from '../files/save';
import { indexOf, lifespan, placeName, birthLike, relationLabel, sideNames, startName, startPair, startPerson } from '../model/kinship';
import { displayName, firstName } from '../model/names';
import type { ID, Tree } from '../model/types';
import { useStoreInstance, useTree } from '../store/store';
import { calm, INK, lineFill, useDark } from '../theme';
import { giveBack, useGiveBack } from '../ui/canvas';
import { Button, canEdit, IconButton, openPerson, plural, portraitKey, Segmented } from '../ui/kit';
import { drawFan, forgetWidths, namesOf, repeatText, type Scene } from './draw';
import { AncestorList } from './AncestorList';
import { anglesOf, boundsOf, buildFan, findSlot, fitFan, heightFor, knownDepth, MAX_GENERATIONS, placeAt, sidesOf, slotAt, SPAN, type Again, type Fan, type Slot } from './layout';

type Place = { g: number; i: number };

export interface ChartPrefs {
  shade: 'generation' | 'proof';
  /** Generations to show. 0 means one more than are known. */
  gens: number;
  as: 'chart' | 'list';
}
export const useChartPrefs = () => usePref<ChartPrefs>('chart', { shade: 'generation', gens: 0, as: 'chart' });

export const generationsShown = (tree: Tree, center: ID, wanted: number): number =>
  wanted || Math.min(MAX_GENERATIONS, Math.max(3, knownDepth(tree, center, MAX_GENERATIONS) + 1));

/** Lets other parts of the app ask the chart to show someone. */
let reveal: ((id: ID) => boolean) | undefined;
export const showInChart = (id: ID): void => {
  if (reveal?.(id)) return;
  go({ view: 'tree', person: id, peek: true });
  setTimeout(() => {
    if (!reveal?.(id)) go({ view: 'tree', center: id, person: id, peek: true });
  }, 60);
};

export function FanView() {
  const tree = useTree();
  const route = useRoute();
  const phone = usePhone();
  const [prefs, setPrefs] = useChartPrefs();
  const root = tree.meta.tree.rootId;
  const center = route.center && tree.people[route.center] ? route.center : root;
  if (!center || !tree.people[center]) return null;
  // Asking for the starting person by name still shows them, even when their parents have the middle.
  const pair = !route.center && !!startPair(tree);
  const gens = generationsShown(tree, center, prefs.gens);
  return (
    <section className="view fan-view" aria-label="Tree">
      {phone ? null : <Toolbar prefs={prefs} setPrefs={setPrefs} gens={gens} pair={pair} center={center} />}
      {prefs.as === 'list' ? <AncestorList center={center} gens={gens} pair={pair} /> : <Chart key="chart" center={center} pair={pair} gens={gens} prefs={prefs} onList={() => setPrefs({ ...prefs, as: 'list' })} />}
      {phone && prefs.as === 'list' && (
        <div className="fan-corner"><Button kind="solid" icon={SunMedium} onClick={() => setPrefs({ ...prefs, as: 'chart' })}>Chart</Button></div>
      )}
    </section>
  );
}

function Toolbar({ prefs, setPrefs, gens, pair, center }: OptionProps & { center: ID }) {
  // From 1060 a panel sits beside the chart, which leaves the toolbar less room than the window suggests.
  const roomy = useMedia('(min-width: 1400px)');
  return (
    <div className="toolbar">
      {roomy ? <ChartOptions prefs={prefs} setPrefs={setPrefs} gens={gens} pair={pair} /> : (
        <>
          <Generations prefs={prefs} setPrefs={setPrefs} gens={gens} pair={pair} />
          <Button icon={SlidersHorizontal} onClick={() => openSheet({ type: 'chart' })}>Colors</Button>
        </>
      )}
      <span className="grow" />
      <Segmented
        label="Show ancestors as" value={prefs.as} onChange={(as) => setPrefs({ ...prefs, as })}
        options={[{ value: 'chart', label: 'Chart' }, { value: 'list', label: 'List' }]}
      />
      {prefs.as === 'chart' && <IconButton label="Save the chart as a picture" icon={ImageDown} onClick={() => window.dispatchEvent(new CustomEvent('family-poster', { detail: center }))} />}
    </div>
  );
}

type OptionProps = { prefs: ChartPrefs; setPrefs: (p: ChartPrefs) => void; gens: number; pair: boolean };

function Generations({ prefs, setPrefs, gens, pair }: OptionProps) {
  return (
    <div className="stepper" role="group" aria-label="Generations shown">
      <IconButton label="Fewer generations" icon={Minus} size={17} disabled={gens <= 2} onClick={() => setPrefs({ ...prefs, gens: gens - 1 })} />
      <span aria-live="polite">{plural(gens - (pair ? 1 : 0), 'generation')}</span>
      <IconButton label="More generations" icon={Plus} size={17} disabled={gens >= MAX_GENERATIONS} onClick={() => setPrefs({ ...prefs, gens: gens + 1 })} />
    </div>
  );
}

export function ChartOptions({ prefs, setPrefs, gens, pair }: OptionProps) {
  return (
    <>
      <Generations prefs={prefs} setPrefs={setPrefs} gens={gens} pair={pair} />
      <label className="pick">
        <span>Strong color means</span>
        <select value={prefs.shade} onChange={(e) => setPrefs({ ...prefs, shade: e.target.value as ChartPrefs['shade'] })}>
          <option value="generation">Closer generation</option>
          <option value="proof">Has a document</option>
        </select>
      </label>
    </>
  );
}

function Chart({ center, pair, gens, prefs, onList }: { center: ID; pair: boolean; gens: number; prefs: ChartPrefs; onList: () => void }) {
  const tree = useTree();
  const route = useRoute();
  const dark = useDark();
  const phone = usePhone();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useGiveBack(canvas);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<Place & { x: number; y: number }>();
  const [focus, setFocus] = useState<Place>();
  const [zoomed, setZoomed] = useState(false);
  const transform = useRef<ZoomTransform>(zoomIdentity);
  const zoom = useRef<ZoomBehavior<HTMLCanvasElement, unknown>>(null);
  const images = usePortraits(tree, center);
  const first: Place = pair ? { g: 1, i: 0 } : { g: 0, i: 0 };

  const fan = useMemo(() => buildFan(tree, center, gens, pair), [tree, center, gens, pair]);
  const geo = useMemo(() => fitFan(size.w, size.h, gens, undefined, pair), [size, gens, pair]);
  const editable = canEdit();

  // Everything the painter needs, readable from event handlers that outlive a render.
  const scene = useRef<Scene>(null);
  scene.current = {
    tree, fan, geo, dark, shade: prefs.shade, canEdit: editable, w: size.w, h: size.h, view: transform.current,
    dpr: Math.min(3, window.devicePixelRatio || 1), portrait: (id) => images.current.get(id),
    selected: route.person, ...(hover && { hover }), ...(focus && { focus }),
  };
  const frame = useRef(0);
  const paint = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const c = canvas.current, s = scene.current;
      if (!c || !s || !s.w) return;
      const [W, H] = [Math.round(s.w * s.dpr), Math.round(s.h * s.dpr)];
      if (c.width !== W || c.height !== H) [c.width, c.height] = [W, H];
      drawFan(c.getContext('2d')!, { ...s, view: transform.current });
    });
  }, []);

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
    // Names are measured, so they have to be measured in the right font.
    void Promise.all(['600 16px', '450 16px', '600 condensed 16px'].map((f) => document.fonts.load(`${f} "Instrument Sans Variable"`))).then(() => {
      forgetWidths();
      if (live) paint();
    });
    return () => void (live = false);
  }, [paint]);

  // The narrowest wedge should end up wide enough to read.
  const closest = Math.min(160, Math.max(6, 34 / ((SPAN * geo.r[gens - 1]) / 2 ** gens)));
  useEffect(() => {
    const el = canvas.current!;
    const z = d3zoom<HTMLCanvasElement, unknown>().scaleExtent([1, closest]).clickDistance(5).tapDistance(12)
      .translateExtent([[0, 0], [size.w, size.h]]).extent([[0, 0], [size.w, size.h]])
      .on('zoom', (e: D3ZoomEvent<HTMLCanvasElement, unknown>) => {
        transform.current = e.transform;
        setZoomed(e.transform.k > 1.02);
        paint();
      });
    zoom.current = z;
    const s = select(el);
    s.call(z).on('dblclick.zoom', null);
    if (transform.current.k > closest) s.call(z.transform, zoomIdentity);
    return () => void s.on('.zoom', null);
  }, [size, closest, paint]);

  // A new middle or number of generations starts from the whole chart.
  const seen = useRef('');
  useEffect(() => {
    const now = `${center} ${pair} ${gens}`;
    if (seen.current && seen.current !== now && zoom.current) select(canvas.current!).call(zoom.current.transform, zoomIdentity);
    seen.current = now;
    setHover(undefined);
    setFocus(undefined);
  }, [center, pair, gens]);

  useEffect(paint);
  useEffect(() => images.listen(paint), [images, paint]);

  const flyTo = useCallback((b: { x0: number; y0: number; x1: number; y1: number }, room = 0.62) => {
    if (!zoom.current) return;
    const { w, h } = scene.current!;
    const k = Math.min(closest, Math.max(1, Math.min((w * room) / (b.x1 - b.x0), (h * room) / (b.y1 - b.y0))));
    const t = zoomIdentity.translate(w / 2, h / 2).scale(k).translate(-(b.x0 + b.x1) / 2, -(b.y0 + b.y1) / 2);
    const s = select(canvas.current!);
    if (calm()) s.call(zoom.current.transform, t);
    else s.transition().duration(650).call(zoom.current.transform, t);
  }, [closest]);

  const flyToPlace = useCallback((p: Place) => {
    const { geo: g } = scene.current!;
    const [a0, a1] = p.g ? anglesOf(p.g, p.i) : [0, Math.PI * 2];
    // Close enough to read the name, with the neighbours still in view.
    flyTo(boundsOf(g, p.g ? g.r[p.g - 1] : 0, g.r[p.g], a0, a1), p.g <= 2 ? 0.5 : 0.34);
  }, [flyTo]);

  useEffect(() => {
    reveal = (id) => {
      const s = findSlot(scene.current!.fan, id);
      if (!s) return false;
      go({ person: id, peek: true });
      if (s.g > 2) flyToPlace(s);
      return true;
    };
    return () => void (reveal = undefined);
  }, [flyToPlace]);

  const under = (e: { clientX: number; clientY: number }): (Place & { x: number; y: number }) | undefined => {
    const r = canvas.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const [px, py] = transform.current.invert([x, y]);
    const at = placeAt(geo, px - geo.cx, py - geo.cy);
    const s = at && slotAt(fan, at);
    return s && { g: s.g, i: s.i, x, y };
  };

  const choose = (at: Place | undefined) => {
    const s = at && fan.rows[at.g].get(at.i);
    if (!s) {
      if (route.person) go({ person: undefined });
      return;
    }
    if (s.again) {
      const { at: from, ids } = s.again;
      setHover(undefined);
      go({ person: ids[0], peek: true });
      const there: Slot = { ...from, again: s.again };
      flyTo(boundsOf(geo, geo.r[from.g - 1], geo.r[from.g], ...sidesOf(there)), 0.5);
    } else if (s.id) {
      // A second tap opens the whole profile on a phone.
      if (phone && route.person !== s.id) go({ person: s.id, peek: true });
      else openPerson(s.id);
    } else if (editable) openSheet({ type: 'add-person', rel: s.as, of: s.child });
  };

  const onKey = (e: React.KeyboardEvent) => {
    const at = focus ?? first;
    const row = [...fan.rows[at.g].keys()].sort((a, b) => a - b);
    let next: Place | undefined;
    if (e.key === 'ArrowUp') {
      const up = fan.rows[at.g].get(at.i)?.again ? undefined : [at.i * 2, at.i * 2 + 1].map((i) => slotAt(fan, { g: at.g + 1, i })).find(Boolean);
      next = up && { g: up.g, i: up.i };
    }
    else if (e.key === 'ArrowDown') next = at.g > first.g ? { g: at.g - 1, i: at.i >> 1 } : undefined;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const n = row.indexOf(at.i) + (e.key === 'ArrowRight' ? 1 : -1);
      next = { g: at.g, i: row[(n + row.length) % row.length] };
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(at);
      return;
    } else if (e.key === '+' || e.key === '=') zoomBy(1.6);
    else if (e.key === '-') zoomBy(1 / 1.6);
    else if (e.key === '0' || e.key === 'Escape') whole();
    else return;
    e.preventDefault();
    setHover(undefined);
    if (next) {
      setFocus(next);
      if (transform.current.k > 1.02 || next.g > 5) flyToPlace(next);
    }
  };

  const zoomBy = (by: number) => {
    const s = select(canvas.current!);
    if (zoom.current) (calm() ? s : s.transition().duration(220)).call(zoom.current.scaleBy as never, by);
  };
  const whole = () => {
    const s = select(canvas.current!);
    if (zoom.current) (calm() ? s : s.transition().duration(450)).call(zoom.current.transform as never, zoomIdentity);
  };

  useEffect(() => {
    const save = () => void savePoster(scene.current!, tree.meta.tree.title);
    window.addEventListener('family-poster', save);
    return () => window.removeEventListener('family-poster', save);
  }, [tree.meta.tree.title]);

  const spoken = focus && fan.rows[focus.g].get(focus.i);
  const lineBox = (n: number) => {
    flyTo(boundsOf(geo, geo.r[0], geo.r[gens], ...anglesOf(2, n)), 0.94);
  };
  const tip = hover && !phone ? fan.rows[hover.g]?.get(hover.i) : undefined;
  const picked = phone && route.person && route.peek && tree.people[route.person] ? route.person : undefined;

  return (
    <>
      <div className="fan-box" ref={box}>
        <canvas
          ref={canvas} tabIndex={0} role="application" aria-roledescription="fan chart" style={{ cursor: hover ? 'pointer' : undefined }}
          aria-label={`Ancestors of ${pair ? startName(tree) : displayName(tree.people[center])}, ${plural(gens - first.g, 'generation')}. Use the arrow keys to move between people and Enter to open one. The list shows the same people as text.`}
          onPointerMove={(e) => { if (e.pointerType === 'mouse' && !e.buttons) setHover(under(e)); }}
          onPointerLeave={() => setHover(undefined)}
          onClick={(e) => { setFocus(undefined); choose(under(e)); }}
          onKeyDown={onKey}
          onFocus={(e) => { if (e.target.matches(':focus-visible')) setFocus((f) => f ?? first); }}
          onBlur={() => setFocus(undefined)}
        />
        <p className="sr" aria-live="polite">{spoken && (spoken.again ? `${repeatText(tree, spoken.again.side)}: ${namesOf(tree, spoken.again)}` : describe(tree, spoken.id, spoken.as, spoken.child))}</p>
        {tip && <Tip x={hover!.x} y={hover!.y} w={size.w} h={size.h}>{tip.again ? <AgainTip again={tip.again} /> : tip.id ? <PersonTip id={tip.id} unsure={tip.unsure} child={tip.child} /> : <AddTip as={tip.as!} child={tip.child!} />}</Tip>}
        {route.center && route.center !== startPerson(tree) && (
          <div className="fan-top">
            <Button kind="solid" icon={ArrowLeft} onClick={() => go({ center: undefined })}>Back to {startName(tree)}</Button>
          </div>
        )}
        <div className="fan-corner">
          {phone && <IconButton label="Chart options" icon={SlidersHorizontal} onClick={() => openSheet({ type: 'chart' })} />}
          {phone && <IconButton label="Show as a list" icon={List} onClick={onList} />}
          {!phone && <IconButton label="Zoom in" icon={Plus} onClick={() => zoomBy(1.8)} />}
          {!phone && <IconButton label="Zoom out" icon={Minus} disabled={!zoomed} onClick={() => zoomBy(1 / 1.8)} />}
          {(zoomed || !phone) && <IconButton label="Show the whole chart" icon={Maximize} disabled={!zoomed} onClick={whole} />}
        </div>
      </div>
      <Legend fan={fan} onPick={lineBox} hidden={!!picked} />
    </>
  );
}

const describe = (tree: Tree, id: ID | undefined, as: string | undefined, child: ID | undefined): string =>
  id ? [displayName(tree.people[id]), relationLabel(tree, id), lifespan(tree.people[id])].filter(Boolean).join(', ')
    : `${displayName(tree.people[child!])}'s ${as}, not known yet`;

export function Tip({ x, y, w, h, children }: { x: number; y: number; w: number; h: number; children: React.ReactNode }) {
  const style: React.CSSProperties = {
    ...(x > w - 270 ? { right: w - x + 14 } : { left: x + 16 }), ...(y > h - 130 ? { bottom: h - y + 10 } : { top: y + 16 }),
  };
  return <div className="tip" style={style}>{children}</div>;
}

export function PersonTip({ id, unsure, child }: { id: ID; unsure?: boolean; child?: ID }) {
  const tree = useTree();
  const p = tree.people[id];
  const from = placeName(tree, birthLike(p)?.placeId);
  const docs = indexOf(tree).docsOf.get(id)?.length ?? 0;
  return (
    <>
      <b>{displayName(p)}</b>
      <span>{relationLabel(tree, id)}</span>
      {lifespan(p) && <span>{lifespan(p)}</span>}
      {from && <span>{from}</span>}
      <span className="quiet">{unsure ? `Not sure they're ${firstName(tree.people[child!])}'s parent` : docs ? plural(docs, 'document') : 'No document yet'}</span>
    </>
  );
}

function AddTip({ as, child }: { as: 'father' | 'mother'; child: ID }) {
  const tree = useTree();
  return <><b>{displayName(tree.people[child])}'s {as}</b><span className="quiet">{canEdit() ? 'Not known yet. Click to add.' : 'Not known yet.'}</span></>;
}

function AgainTip({ again }: { again: Again }) {
  const tree = useTree();
  return <><b>{repeatText(tree, again.side)}</b><span>{namesOf(tree, again)}</span><span className="quiet">Two relatives married, so this family comes up twice. Click to see it where it's drawn.</span></>;
}

/** Names the four lines. Each one is also a shortcut to its quarter of the chart. */
function Legend({ fan, onPick, hidden }: { fan: Fan; onPick: (n: number) => void; hidden: boolean }) {
  const tree = useTree();
  const lineOf = indexOf(tree).lineOf;
  const counts = useMemo(() => {
    const seen = new Set<ID>();
    const out = [0, 0, 0, 0];
    for (const row of fan.rows) for (const s of row.values()) {
      if (s.id && typeof s.line === 'number' && !seen.has(s.id)) {
        seen.add(s.id);
        out[s.line]++;
      }
    }
    return out;
  }, [fan]);
  if (fan.firstTint !== 2) return null;
  // Hidden but still taking up its room, so the chart doesn't jump when the card for someone opens.
  return (
    <ul className="legend" aria-label="Family lines" style={hidden ? { visibility: 'hidden' } : undefined}>
      {[0, 1, 2, 3].map((n) => {
        const slot = fan.rows[2]?.get(n);
        const name = slot?.id ? displayName(tree.people[slot.id]) : sideNames(tree)[n];
        return (
          <li key={n}>
            <button type="button" onClick={() => onPick(n)} title={`Zoom to ${name}'s line`}>
              <i className="dot" style={{ background: lineFill(slot?.id ? lineOf.get(slot.id) : (n as 0)) }} />
              <span><b>{name}</b><small>{plural(counts[n], 'ancestor')}{slot?.unsure ? ', not confirmed' : ''}</small></span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Portraits for the inner rings, loaded as they're needed. */
function usePortraits(tree: Tree, center: ID) {
  const store = useStoreInstance();
  const [api] = useState(() => {
    const map = new Map<ID, HTMLImageElement>();
    const keys = new Map<ID, string>();
    const fns = new Set<() => void>();
    return { map, keys, fns, get current() { return map; }, listen: (fn: () => void) => { fns.add(fn); return () => void fns.delete(fn); } };
  });
  useEffect(() => {
    let live = true;
    for (const p of Object.values(tree.people)) {
      const key = portraitKey(tree, p.id);
      if (!key) {
        api.map.delete(p.id);
        api.keys.delete(p.id);
        continue;
      }
      if (api.keys.get(p.id) === key) continue;
      api.keys.set(p.id, key);
      void store.backend.fileUrl(key).then((url) => {
        const img = new Image();
        img.onload = () => {
          api.map.set(p.id, img);
          if (live) api.fns.forEach((fn) => fn());
        };
        img.src = url;
      }, () => undefined);
    }
    return () => void (live = false);
  }, [tree, center, store, api]);
  return api;
}

/** Draws the chart large enough to print and saves it. */
async function savePoster(from: Scene, title: string) {
  const { fan } = from;
  const W = [1100, 1100, 1100, 1100, 1300, 1600, 2000, 2400, 2800, 3200, 3600, 4000, 4000][fan.gens];
  const [w, head] = [W, W * 0.07];
  const pad = W * 0.03;
  const h = Math.round(head + heightFor(w, fan.gens, pad, fan.pair));
  const geo = fitFan(w, h - head, fan.gens, pad, fan.pair);
  // Phones refuse pictures over about 16 million pixels.
  const dpr = Math.min(4, Math.sqrt(16e6 / (w * h)));
  const c = document.createElement('canvas');
  [c.width, c.height] = [Math.floor(w * dpr), Math.floor(h * dpr)];
  const ctx = c.getContext('2d')!;
  drawFan(ctx, { ...from, dark: false, canEdit: false, w, h, dpr, geo: { ...geo, cy: geo.cy + head }, view: { k: 1, x: 0, y: 0 }, hover: undefined, focus: undefined, selected: undefined });
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = INK.light.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = INK.light.ink;
  ctx.textAlign = 'left';
  ctx.font = `650 ${W * 0.032}px "Instrument Sans Variable", system-ui, sans-serif`;
  ctx.fillText(title, W * 0.03, W * 0.055);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  giveBack(c);
  if (!blob) toast("This browser couldn't make a picture that size.", { bad: true });
  else await saveFile(`${title}.png`, blob);
}
