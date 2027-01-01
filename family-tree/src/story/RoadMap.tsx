import { useEffect, useMemo, useRef, useState } from 'react';
import { loadDetail, loadWorld } from '../map/world';
import { calm } from '../theme';
import { useGiveBack } from '../ui/canvas';
import { lookAtAll, paintRoads, travel, type Frame, type Roads, type Way } from './art/roads';
import { useFrames } from './Scenery';

const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;

/** The outlines arrive in two steps, rough ones first. */
function useLand(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    const done = () => live && setN((v) => v + 1);
    loadWorld().then(done, () => undefined);
    loadDetail().then(done, () => undefined);
    void document.fonts.load('600 16px "Instrument Sans Variable"').then(done);
    return () => void (live = false);
  }, []);
  return n;
}

/**
 * A night map that fills its frame. With `follow` the camera travels the one road. Otherwise every
 * road is in view and they draw themselves, one after another. `whole` shows them already drawn.
 */
export function RoadMap({ ways, size, seconds, still, follow, whole, names }: {
  ways: Way[]; size: Frame; seconds: number; still: boolean; follow?: boolean; whole?: boolean; names?: Roads['names'];
}) {
  // Somebody who steps along with the clock stopped sees the whole road at once.
  const el = useRef<HTMLCanvasElement>(null), time = useRef(still ? seconds : 0), loaded = useLand(), quiet = calm() || !!whole;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  useGiveBack(el);
  const way = useMemo(() => (follow ? travel(ways[0].stops, size) : undefined), [follow, ways, size]);
  const all = useMemo(() => lookAtAll(ways, size), [ways, size]);
  const show = () => {
    const c = el.current?.getContext('2d');
    if (!c) return;
    const t = quiet ? 1 : Math.min(1, time.current / seconds);
    if (way && !quiet) {
      const { look, head } = way(t);
      paintRoads(c, { ...size, dpr, look, ways, heads: [head], ...(names && { names }) });
      return;
    }
    // Each road sets out a little after the one before it, and they all arrive together.
    const heads = ways.map((w, i) => {
      const from = (i / ways.length) * 0.34, k = (t - 0.04 - from) / (0.84 - from);
      return k < 0 ? -1 : ease(k) * (w.stops.length - 1);
    });
    paintRoads(c, { ...size, dpr, look: all, ways, heads, ...(names && { names }) });
  };
  useEffect(show, [loaded, size, ways, quiet]);
  const done = useRef(false);
  useFrames((dt) => {
    if (done.current) return;
    time.current += dt;
    done.current = time.current > seconds + 0.2;
    show();
  }, !still && !quiet);
  return <canvas ref={el} className="roadmap" width={Math.round(size.w * dpr)} height={Math.round(size.h * dpr)} aria-hidden />;
}
