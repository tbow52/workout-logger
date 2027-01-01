import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { seeded } from '../sample/seeded';
import { calm } from '../theme';
import { giveBack, useGiveBack } from '../ui/canvas';
import { air, type Air } from './art/moving';
import type { Layout, Moving, Point } from './art/kit';
import { BLEED, SCENES, stageFor, type Size } from './art/scenes';

/** Runs something on every frame while `on`. `dt` is in seconds, and never more than a tenth. */
export function useFrames(fn: (dt: number) => void, on: boolean): void {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    if (!on) return;
    let frame = 0, last = performance.now();
    const tick = (now: number) => {
      latest.current(Math.min(0.1, Math.max(0, (now - last) / 1000)));
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [on]);
}

/** The size of an element, and again whenever it changes. */
export function useSize<T extends HTMLElement>(): [React.RefObject<T | null>, { w: number; h: number }] {
  const box = useRef<T>(null), [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [box, size];
}

export const layoutFor = (w: number, h: number): Layout => (h > w * 0.95 ? 'tall' : 'wide');
const densityFor = (w: number) => Math.min(window.devicePixelRatio || 1, w > 900 ? 1.5 : 2);

/** A little grain, so that long gradients don't show steps. */
let grain: HTMLCanvasElement | undefined;
function dust(c: CanvasRenderingContext2D): void {
  if (!grain) {
    grain = document.createElement('canvas');
    grain.width = grain.height = 128;
    const g = grain.getContext('2d')!, data = g.createImageData(128, 128), rnd = seeded(5);
    for (let i = 0; i < data.data.length; i += 4) {
      const light = rnd() < 0.5 ? 0 : 255;
      data.data.set([light, light, light, 4 + rnd() * 9], i);
    }
    g.putImageData(data, 0, 0);
  }
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = c.createPattern(grain, 'repeat')!;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.restore();
}

export interface Painted {
  layers: HTMLCanvasElement[];
  moving: Moving[];
  points: Record<string, Point[]>;
  /** Where the subject stands, for the camera to close in on. */
  cx: number;
  hy: number;
  u: number;
}

const nameOf = (art: string) => (SCENES[art] ? art : 'sky');

/** Draws a picture in its three layers, each a little larger than the frame so that it can move. */
function draw(art: string, mood: string | undefined, size: Size): Painted {
  const dpr = densityFor(size.w), name = nameOf(art);
  const layers = [0, 1, 2].map(() => {
    const el = document.createElement('canvas');
    el.width = Math.round(size.w * (1 + BLEED * 2) * dpr);
    el.height = Math.round(size.h * (1 + BLEED * 2) * dpr);
    return el;
  });
  const [back, mid, front] = layers.map((el) => {
    const c = el.getContext('2d')!;
    c.setTransform(dpr, 0, 0, dpr, size.w * BLEED * dpr, size.h * BLEED * dpr);
    return c;
  });
  const s = stageFor(name, mood, size, [back, mid, front]);
  SCENES[name](s);
  [back, mid, front].forEach(dust);
  return { layers, moving: s.moving, points: s.points, cx: s.cx, hy: s.hy, u: s.u };
}

/** The last few pictures, so that the next one is ready before it's wanted. */
const kept = new Map<string, Painted>();
/** Let go while still on the page, so `Layer` gives them back when they leave it. */
const leaving = new WeakSet<HTMLCanvasElement>();
function letGo(key: string): void {
  for (const c of kept.get(key)!.layers) {
    if (c.isConnected) leaving.add(c);
    else giveBack(c);
  }
  kept.delete(key);
}
export function painted(art: string, mood: string | undefined, flip: boolean | undefined, size: Size): Painted {
  // One canvas can only be in one place, so a mirrored picture has its own.
  const key = [nameOf(art), mood, !!flip, size.w, size.h].join(' ');
  const found = kept.get(key) ?? draw(art, mood, size);
  kept.delete(key);
  kept.set(key, found);
  // A phone has room for only so many full-screen canvases.
  while (kept.size > 4) letGo(kept.keys().next().value!);
  return found;
}
export const forgetPictures = (): void => [...kept.keys()].forEach(letGo);

/** Draws a picture flat, for a page to read. */
export function drawCard(el: HTMLCanvasElement, art: string, mood: string | undefined, size: Size): Pick<Painted, 'points' | 'cx' | 'u'> {
  const dpr = Math.min(2, window.devicePixelRatio || 1), c = el.getContext('2d')!, name = nameOf(art);
  el.width = Math.round(size.w * dpr);
  el.height = Math.round(size.h * dpr);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const s = stageFor(name, mood, size, [c, c, c]);
  SCENES[name](s);
  dust(c);
  return s;
}

const px = (v: number) => `${v.toFixed(1)}px`;
/** Puts a canvas that React didn't make where it belongs. */
const Layer = ({ canvas, className, children }: { canvas: HTMLCanvasElement; className: string; children?: ReactNode }) => {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    el.prepend(canvas);
    return () => {
      // The next picture may be the same one, and have it already.
      if (canvas.parentNode === el) canvas.remove();
      if (leaving.has(canvas) && !canvas.isConnected) giveBack(canvas);
    };
  }, [canvas]);
  return <div className={`scenery-layer ${className}`} ref={box}>{children}</div>;
};

/**
 * A picture that fills its frame and is never quite still. `cue` is what the words on screen ask of
 * it. `children` is drawn among the stars, behind everything that stands on the ground, or with `near`
 * on the ground itself.
 */
export function Scenery({ art, mood, flip, size, still, cue, near, children }: {
  art: string; mood?: string | undefined; flip?: boolean | undefined; size: Size; still: boolean; cue?: string | undefined; near?: boolean | undefined; children?: ((p: Painted) => ReactNode) | undefined;
}) {
  const p = useMemo(() => painted(art, mood, flip, size), [art, mood, flip, size]);
  const stars = useMemo(() => p.moving.flatMap((m) => (m.kind === 'stars' ? m.list : [])).filter(([, y]) => y > 0).sort((a, b) => b[2] - a[2]).slice(0, 18), [p]);
  const lights = p.moving.filter((m) => m.kind === 'flicker');
  const weather = useMemo(() => p.moving.filter((m) => m.kind !== 'flicker' && m.kind !== 'stars'), [p]);
  return (
    <div className={`scenery ${flip ? 'flip' : ''} ${still ? 'still' : ''}`} style={{ '--cx': px(p.cx), '--hy': px(p.hy) } as CSSProperties} aria-hidden>
      <div className="scenery-in">
        <Layer canvas={p.layers[0]} className="back">
          {stars.map(([x, y, r], i) => <i key={i} className="star" style={{ left: px(x), top: px(y), width: px(r * 5), height: px(r * 5), animationDelay: `${(i * 0.73) % 4}s`, animationDuration: `${2.6 + ((i * 7) % 5) * 0.5}s` }} />)}
          {!near && children?.(p)}
        </Layer>
        <Layer canvas={p.layers[1]} className="mid">
          {lights.map((l, i) => <i key={i} className="light" style={{ left: px(l.x), top: px(l.y), width: px(l.r * 2), height: px(l.r * 2), background: `radial-gradient(closest-side, ${l.color}88, ${l.color}2e 50%, ${l.color}00)`, animationDelay: `${i * -0.7}s` }} />)}
          {near && children?.(p)}
        </Layer>
        <Layer canvas={p.layers[2]} className="front" />
        {weather.length > 0 && <Weather moving={weather} size={size} still={still} cue={cue} />}
      </div>
    </div>
  );
}

function Weather({ moving, size, still, cue }: { moving: Moving[]; size: Size; still: boolean; cue: string | undefined }) {
  const el = useRef<HTMLCanvasElement>(null), sky = useRef<Air>(null), time = useRef(20), come = useRef(new Map<string, number>());
  const dpr = Math.min(1.5, densityFor(size.w)), quiet = calm();
  const show = () => sky.current?.draw(time.current, (name) => come.current.get(name) ?? 0);
  useGiveBack(el);
  useLayoutEffect(() => {
    sky.current = air(el.current!, moving, { w: size.w, h: size.h, dpr }, { x: size.w * BLEED, y: size.h * BLEED });
    show();
  }, [moving, size, dpr]);
  // With the clock stopped or reduced motion the snow hangs in the air, and what a cue brings is simply there.
  useEffect(() => {
    if (!quiet && !still) return;
    come.current = new Map(cue ? [[cue, 1]] : []);
    show();
  }, [cue, quiet]);
  useFrames((dt) => {
    time.current += dt;
    for (const name of new Set([...come.current.keys(), ...(cue ? [cue] : [])])) {
      const now = come.current.get(name) ?? 0;
      come.current.set(name, Math.max(0, Math.min(1, now + (name === cue ? dt / 3.2 : -dt / 1.6))));
    }
    show();
  }, !still && !quiet);
  return <canvas ref={el} className="weather" width={Math.round(size.w * (1 + BLEED * 2) * dpr)} height={Math.round(size.h * (1 + BLEED * 2) * dpr)} />;
}
