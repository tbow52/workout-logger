import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';

/** Draws only the rows near the screen, so a tree of 20,000 people scrolls smoothly. */
export function useRows(heights: number[]): {
  box: RefObject<HTMLDivElement | null>; from: number; to: number; tops: number[]; total: number;
  /** The first row in view. */
  at: number;
  scrollTo: (row: number) => void;
} {
  const box = useRef<HTMLDivElement>(null);
  const tops = useMemo(() => {
    const out = new Array<number>(heights.length + 1);
    out[0] = 0;
    heights.forEach((h, i) => void (out[i + 1] = out[i] + h));
    return out;
  }, [heights]);
  const [range, setRange] = useState({ from: 0, to: 40, at: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    /** Which row covers a height. */
    const row = (y: number) => {
      let [lo, hi] = [0, heights.length];
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (tops[mid + 1] <= y) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };
    const measure = () => {
      const at = row(el.scrollTop + 1);
      const from = Math.max(0, at - 14), to = Math.min(heights.length, row(el.scrollTop + el.clientHeight) + 15);
      setRange((r) => (r.from === from && r.to === to && r.at === at ? r : { from, to, at }));
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      watch.disconnect();
    };
  }, [heights, tops]);
  const n = heights.length;
  const to = Math.min(Math.max(range.to, range.from), n);
  return { box, from: Math.min(range.from, to), to, at: Math.min(range.at, Math.max(0, n - 1)), tops, total: tops[n], scrollTo: (i) => box.current?.scrollTo({ top: tops[i] ?? 0 }) };
}

/** An element's width, kept up to date. */
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, w];
}

let pen: CanvasRenderingContext2D | null | undefined;
const known = new Map<string, number>();
/** Width of text in the app's typeface. */
export function textWidth(text: string, size: number, weight = 450): number {
  const key = `${weight}${size}|${text}`;
  let w = known.get(key);
  if (w === undefined) {
    pen ??= document.createElement('canvas').getContext('2d');
    if (!pen) return text.length * size * 0.52;
    pen.font = `${weight} ${size}px "Instrument Sans Variable", system-ui, sans-serif`;
    known.set(key, (w = pen.measureText(text).width));
  }
  return w;
}
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => known.clear());
