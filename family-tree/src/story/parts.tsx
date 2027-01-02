import { ArrowUpRight } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { drawFan, forgetWidths } from '../fan/draw';
import { buildFan, fitFan, heightFor, knownDepth, MAX_GENERATIONS } from '../fan/layout';
import { startPair } from '../model/kinship';
import { displayName } from '../model/names';
import type { ID, Saga, SagaBeat, SagaPart } from '../model/types';
import { useTree } from '../store/store';
import { calm } from '../theme';
import { giveBack } from '../ui/canvas';
import { Modal, useFileUrl } from '../ui/kit';
import { bright, type Way } from './art/roads';
import type { Size } from './art/scenes';
import { stepOut } from './open';

/** Every chapter's road, for the maps that bring them together. */
export const roadsOf = (saga: Saga): Way[] => saga.parts.flatMap((p) => (p.road ? [{ line: p.line, stops: p.road }] : []));

/** A chapter that follows no one line takes the colour of the words, which shows on any page. */
const Dot = ({ line }: { line: number | undefined }) => <i className="dot" style={{ background: line === undefined ? 'currentColor' : bright(line) }} />;
export const ofPart = (part: SagaPart): ReactNode => part.of && <><Dot line={part.line} />{part.of}</>;

export function Chapters({ saga, now, onPick, onClose }: { saga: Saga; now: number; onPick: (part: number) => void; onClose: () => void }) {
  return (
    <Modal title={saga.title} onClose={onClose}>
      <ol className="chapters">
        {saga.parts.map((p, i) => (
          <li key={p.id}>
            <button type="button" aria-current={i === now ? 'step' : undefined} onClick={() => onPick(i)}>
              <Dot line={p.line} /><span><b>{p.title}</b>{p.of && <small>{p.of}</small>}</span>
            </button>
          </li>
        ))}
      </ol>
    </Modal>
  );
}

/** Links to a record and to somebody it's about. */
function Out({ doc, person }: { doc?: ID | undefined; person?: ID | undefined }) {
  const tree = useTree();
  const d = doc && tree.docs[doc], p = person && tree.people[person];
  return (
    <>
      {d && <button type="button" className="link" onClick={() => stepOut({ view: 'documents', doc: d.id, person: undefined })}>See the record</button>}
      {p && <button type="button" className="link" onClick={() => stepOut({ view: 'tree', person: p.id, peek: undefined })}>See {displayName(p)}</button>}
    </>
  );
}

/** Which parts of a chapter are on record, which are history, and which the teller made up. */
export function Truth({ part }: { part: SagaPart }) {
  return (
    <div className="truth">
      {!!part.records?.length && (
        <section>
          <h3>From the family's records</h3>
          <ul>{part.records.map((r) => <li key={r.text}><p>{r.text}</p><div className="outs"><Out doc={r.doc} person={r.person} /></div></li>)}</ul>
        </section>
      )}
      {!!part.history?.length && (
        <section>
          <h3>From history</h3>
          <ul>
            {part.history.map((r) => (
              <li key={r.text}>
                <p>{r.text}</p>
                {r.url && /^https:\/\//i.test(r.url) && <a className="link" href={r.url} target="_blank" rel="noreferrer">{new URL(r.url).hostname.replace(/^www\./, '')}<ArrowUpRight size={15} aria-hidden /></a>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!part.imagined?.length && (
        <section>
          <h3>Inferred or unknown</h3>
          <ul>{part.imagined.map((t) => <li key={t}><p>{t}</p></li>)}</ul>
        </section>
      )}
    </div>
  );
}
export const hasTruth = (p: SagaPart): boolean => !!(p.records?.length || p.history?.length || p.imagined?.length);

type Crop = NonNullable<SagaBeat['scan']>;

function useScan({ doc, file = 0, box = [0, 0, 1, 1] }: Crop) {
  const d = useTree().docs[doc], f = d?.files[file];
  const url = useFileUrl(f?.type.startsWith('image/') ? f.key : undefined);
  const [real, setReal] = useState<{ w: number; h: number } | undefined>(f?.w && f.h ? { w: f.w, h: f.h } : undefined);
  return { d, url, real, box, onLoad: (e: React.SyntheticEvent<HTMLImageElement>) => setReal({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }) };
}

/** Part of a page, lying on the desk. It's larger than its frame, and passes by as if read by a lens. */
export function ScanOnDesk({ scan, size, seconds, still }: { scan: Crop; size: Size; seconds: number; still: boolean }) {
  const { d, url, real, box: [x, y, w, h], onLoad } = useScan(scan), quiet = calm();
  if (!d || !url) return null;
  const tall = size.layout === 'tall';
  const most = tall ? { w: Math.min(size.w - 36, 620), h: size.h * 0.33 } : { w: Math.min(size.w * (size.h < 520 ? 0.38 : 0.48), 680), h: size.h * 0.52 };
  let style: CSSProperties = {}, frame: CSSProperties = { width: most.w, height: most.h };
  if (real) {
    const cw = real.w * w, ch = real.h * h;
    // Close enough to fill the frame one way and run past it the other. With reduced motion, all of it fits.
    const k = quiet ? Math.min(most.w / cw, most.h / ch) : Math.min(Math.max(most.w / cw, most.h / ch), 2.2);
    frame = { width: Math.min(most.w, cw * k), height: Math.min(most.h, ch * k) };
    style = {
      width: real.w * k, height: real.h * k, left: -x * real.w * k, top: -y * real.h * k,
      '--dx': `${Math.min(0, most.w - cw * k)}px`, '--dy': `${Math.min(0, most.h - ch * k)}px`, animationDuration: `${Math.max(5, seconds - 2)}s`,
    } as CSSProperties;
  }
  return (
    <div className={`desk ${still ? 'still' : ''}`}>
      <div className="desk-page" style={frame}><img src={url} alt={d.title} style={style} onLoad={onLoad} className={real ? '' : 'unsized'} draggable={false} /></div>
      <button type="button" className="link" onClick={() => stepOut({ view: 'documents', doc: d.id, person: undefined })}>See the whole page</button>
    </div>
  );
}

/**
 * The same part of the page, standing still in the text. It can't be loaded lazily: the picture starts
 * outside its frame, and Safari would wait forever for it to come into view.
 */
export function ScanFigure({ scan }: { scan: Crop }) {
  const { d, url, real, box: [x, y, w, h], onLoad } = useScan(scan);
  if (!d || !url) return null;
  return (
    <figure className="read-scan">
      <div style={{ aspectRatio: real ? `${real.w * w} / ${real.h * h}` : '3 / 1' }}>
        <img src={url} alt={d.title} decoding="async" onLoad={onLoad} style={{ width: `${100 / w}%`, left: `${(-100 * x) / w}%`, top: `${(-100 * y) / h}%` }} />
      </div>
      <figcaption>{d.title}. <button type="button" className="link" onClick={() => stepOut({ view: 'documents', doc: d.id, person: undefined })}>See the whole page</button></figcaption>
    </figure>
  );
}

/** The family's own chart, opening from the middle outward. */
export function TreeReveal({ width, still }: { width: number; still: boolean }) {
  const tree = useTree(), el = useRef<HTMLCanvasElement>(null), root = tree.meta.tree.rootId;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void Promise.all(['600 16px', '450 16px', '600 condensed 16px'].map((f) => document.fonts.load(`${f} "Instrument Sans Variable"`))).catch(() => undefined).then(() => {
      if (!live) return;
      forgetWidths();
      setReady(true);
    });
    return () => void (live = false);
  }, []);
  const chart = useMemo(() => {
    if (!root || !tree.people[root]) return undefined;
    const pair = !!startPair(tree), gens = Math.min(MAX_GENERATIONS, Math.max(3, knownDepth(tree, root, MAX_GENERATIONS)));
    const height = Math.round(heightFor(width, gens, 6, pair));
    return { height, fan: buildFan(tree, root, gens, pair), geo: fitFan(width, height, gens, 6, pair) };
  }, [tree, root, width]);
  useLayoutEffect(() => {
    if (!chart || !el.current) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1), c = el.current;
    c.width = Math.round(width * dpr);
    c.height = Math.round(chart.height * dpr);
    drawFan(c.getContext('2d')!, { tree, fan: chart.fan, geo: chart.geo, view: { k: 1, x: 0, y: 0 }, w: width, h: chart.height, dpr, dark: true, shade: 'generation', canEdit: false, portrait: () => undefined });
    return () => giveBack(c);
  }, [chart, tree, width, ready]);
  if (!chart) return null;
  return <canvas ref={el} className={`reveal ${still ? 'still' : ''}`} style={{ width, height: chart.height, '--at': `${chart.geo.cx}px ${chart.geo.cy}px`, '--far': `${Math.round(width * 0.56)}px` } as CSSProperties} aria-hidden />;
}
