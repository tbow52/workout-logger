import { select } from 'd3-selection';
import 'd3-transition';
import { zoom as d3zoom, zoomIdentity, type D3ZoomEvent, type ZoomBehavior } from 'd3-zoom';
import { FileText, Maximize, Minus, Plus, RotateCw } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { closePicture } from '../files/images';
import type { Doc } from '../model/types';
import { store } from '../store/store';
import { calm } from '../theme';
import { usePhone } from '../app/ui';
import { IconButton } from '../ui/kit';
import { pagePicture } from './reading';

/** One page, shown sharp enough to read, with zoom, drag and rotate. */
export function Stage({ doc, file, page, title }: { doc: Doc; file: number; page: number; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const zoom = useRef<ZoomBehavior<HTMLDivElement, unknown>>(null);
  const { url, size, failed } = usePage(doc, file, page);
  const [turn, setTurn] = useState(0);
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [k, setK] = useState(1);
  const phone = usePhone();

  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setArea({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => setTurn(0), [file, page]);

  const sideways = turn % 180 !== 0;
  const [w, h] = size ? (sideways ? [size.h, size.w] : [size.w, size.h]) : [1, 1];
  const fit = Math.min((area.w - 24) / w, (area.h - 24) / h);
  // Zooming in stops once each dot of the scan is about three dots on the screen.
  const most = Math.max(4, 3 / Math.max(fit, 0.01));

  const shown = useRef('');
  useEffect(() => {
    const el = box.current!;
    if (!size || !area.w) return;
    const z = d3zoom<HTMLDivElement, unknown>().scaleExtent([1, most]).extent([[0, 0], [area.w, area.h]]).translateExtent([[0, 0], [area.w, area.h]])
      .on('zoom', (e: D3ZoomEvent<HTMLDivElement, unknown>) => {
        const { x, y, k: now } = e.transform;
        inner.current!.style.transform = `translate(${x}px,${y}px) scale(${now})`;
        setK(now);
      });
    zoom.current = z;
    const s = select(el);
    s.call(z);
    // A phone's keyboard changes the room for the page. That shouldn't lose the reader's place.
    const now = `${url} ${turn}`;
    if (shown.current !== now) s.call(z.transform, zoomIdentity);
    shown.current = now;
    return () => void s.on('.zoom', null);
  }, [url, size, area, most, turn]);

  const by = (f: number) => {
    const s = select(box.current!);
    if (zoom.current) (calm() ? s : s.transition().duration(200)).call(zoom.current.scaleBy as never, f);
  };
  const whole = () => {
    const s = select(box.current!);
    if (zoom.current) (calm() ? s : s.transition().duration(300)).call(zoom.current.transform as never, zoomIdentity);
  };
  const [sw, sh] = size ? [size.w * fit, size.h * fit] : [0, 0];
  return (
    <div className="stage">
      <div ref={box} className="stage-box" tabIndex={0} role="img" aria-label={title} onKeyDown={(e) => {
        if (e.key === '+' || e.key === '=') by(1.5);
        else if (e.key === '-') by(1 / 1.5);
        else if (e.key === '0') whole();
      }}>
        <div ref={inner} className="stage-in">
          {url && size && area.w > 0 && (
            <img src={url} alt="" draggable={false} style={{ width: sw, height: sh, left: (area.w - sw) / 2, top: (area.h - sh) / 2, transform: `rotate(${turn}deg)` }} />
          )}
        </div>
        {!url && <p className={`stage-say quiet ${failed ? '' : 'soon'}`}>{failed ? <><FileText size={28} aria-hidden /> {failed}</> : 'Opening…'}</p>}
      </div>
      {url && (
        <div className="stage-tools">
          {/* On a phone, pinching or a double tap zooms, and buttons would cover the writing. */}
          {!phone && <IconButton label="Zoom in" icon={Plus} disabled={k >= most} onClick={() => by(1.7)} />}
          {!phone && <IconButton label="Zoom out" icon={Minus} disabled={k <= 1} onClick={() => by(1 / 1.7)} />}
          {(!phone || k > 1) && <IconButton label="Show the whole page" icon={Maximize} disabled={k <= 1} onClick={whole} />}
          <IconButton label="Turn" icon={RotateCw} onClick={() => setTurn((turn + 90) % 360)} />
        </div>
      )}
    </div>
  );
}

function usePage(doc: Doc, file: number, page: number) {
  const f = doc.files[file];
  const [state, setState] = useState<{ url?: string; size?: { w: number; h: number }; failed?: string }>({});
  useEffect(() => {
    let live = true;
    let made: string | undefined;
    setState({});
    const show = (url: string) => {
      const img = new Image();
      img.onload = () => live && setState({ url, size: { w: img.naturalWidth, h: img.naturalHeight } });
      img.onerror = () => live && setState({ failed: "This scan couldn't be opened. It may have been removed from storage." });
      img.src = url;
    };
    if (!f) setState({ failed: 'No scan' });
    else if (f.type !== 'application/pdf') store().backend.fileUrl(f.key).then(show, () => live && setState({ failed: 'This scan is no longer stored.' }));
    else {
      pagePicture(store(), doc, file, page, Math.min(2600, Math.max(1400, innerWidth * devicePixelRatio)))
        .then((c) => new Promise<Blob | null>((ok) => (c as HTMLCanvasElement).toBlob((b) => (closePicture(c), ok(b)), 'image/jpeg', 0.92)))
        .then((b) => {
          if (b && live) show((made = URL.createObjectURL(b)));
        }, () => live && setState({ failed: "This page couldn't be drawn." }));
    }
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
    // Only the file matters here: a changed title or date shouldn't reload the picture.
  }, [f?.key, file, page]);
  return state;
}
