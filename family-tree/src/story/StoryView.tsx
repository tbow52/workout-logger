import '@fontsource-variable/source-serif-4/wght-italic.css';
import './story.css';
import { ArrowRight, BookOpenText, ChevronDown, Pause, Play, RotateCcw, SkipBack, SkipForward, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Saga } from '../model/types';
import { calm } from '../theme';
import { Button, IconButton, Modal } from '../ui/kit';
import { bright, type Frame } from './art/roads';
import type { Size } from './art/scenes';
import { Cues } from './Cues';
import { closeStory, keptFor, setHow, setPaused, setStep, useStory } from './open';
import { Chapters, hasTruth, ofPart, roadsOf, ScanOnDesk, TreeReveal, Truth } from './parts';
import { beatAt, labelOf, minutesToRead, minutesToWatch, plainText, stepsOf, wordsIn, wordsOf, type Step } from './plan';
import { Read } from './Read';
import { RoadMap } from './RoadMap';
import { forgetPictures, layoutFor, painted, Scenery, useFrames, useSize } from './Scenery';

/** The family's story, over everything else: a cover first, and then to watch or to read. */
export default function StoryView({ saga }: { saga: Saga }) {
  const { show, how, step } = useStory();
  const steps = useMemo(() => stepsOf(saga), [saga]), at = Math.max(0, Math.min(steps.length - 1, step));
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    return () => {
      forgetPictures();
      if (before?.isConnected) before.focus?.({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (how === 'watch') return;
    // A panel that is open takes the key for itself.
    const hear = (e: KeyboardEvent) => void (e.key === 'Escape' && !document.querySelector('dialog[open]') && closeStory(saga, 'back'));
    window.addEventListener('keydown', hear);
    return () => window.removeEventListener('keydown', hear);
  }, [saga, how]);
  return (
    <div className={`saga ${how === 'read' ? '' : 'night'} ${show === 'leaving' ? 'leaving' : ''}`} role="region" aria-label={saga.title} tabIndex={-1} ref={root}>
      {how === 'read' ? <Read saga={saga} steps={steps} at={at} /> : <Theatre saga={saga} steps={steps} at={at} />}
    </div>
  );
}

/** The cover and the moving pictures, which share the whole screen. */
function Theatre({ saga, steps, at }: { saga: Saga; steps: Step[]; at: number }) {
  const { how } = useStory();
  const [box, { w, h }] = useSize<HTMLDivElement>();
  const size = useMemo((): Size => ({ w, h, layout: layoutFor(w, h) }), [w, h]);
  return (
    <div className={`theatre ${size.layout}`} ref={box}>
      {w > 0 && (how === 'cover' ? <Front saga={saga} steps={steps} size={size} /> : <Watch saga={saga} steps={steps} at={at} size={size} />)}
    </div>
  );
}

function Front({ saga, steps, size }: { saga: Saga; steps: Step[]; size: Size }) {
  const roads = useMemo(() => roadsOf(saga), [saga]);
  const [hello, { h: high }] = useSize<HTMLDivElement>();
  // The roads fill what the words leave free above them, and the shore comes down to where the words begin.
  const { frame, down } = useMemo((): { frame: Frame; down: number } => {
    const { w, h, layout } = size, top = high ? hello.current!.offsetTop : h / 2, over = 58, wide = layout === 'wide';
    const room = { x: w * (wide ? 0.63 : 0.5), y: (over + top) / 2, w: w * (wide ? 0.62 : 0.84), h: Math.max(90, (top - over) * 0.86) };
    return { frame: { ...size, room }, down: wide ? 0 : Math.max(0, top - h * 0.47) };
  }, [size, high, hello]);
  const left = keptFor(saga).step, resume = left > 0 && left < steps.length - 1;
  const begin = (step: number) => {
    setStep(saga, step);
    setHow('watch');
  };
  return (
    <>
      {roads.length > 0 ? <RoadMap ways={roads} size={frame} seconds={8} still={false} names="none" /> : <Scenery art="sky" size={size} still={false} />}
      {roads.length > 0 && <div className="cover-shore" style={{ transform: `translateY(${down}px)` }}><Scenery art="shore" size={size} still={false} /></div>}
      <div className="saga-shade cover-shade" />
      <div className="saga-hello" ref={hello}>
        <h1>{saga.title}</h1>
        {saga.about && <p className="lead">{saga.about}</p>}
        <div className="row">
          <Button kind="solid" icon={Play} onClick={() => begin(resume ? left : 0)}>{resume ? 'Carry on' : `Watch, ${minutesToWatch(saga)} min`}</Button>
          {resume && <Button icon={RotateCcw} onClick={() => begin(0)}>Start over</Button>}
          <Button icon={BookOpenText} onClick={() => setHow('read')}>{resume ? 'Read' : `Read, ${minutesToRead(saga)} min`}</Button>
        </div>
        {saga.note && <p className="small">{saga.note}</p>}
      </div>
      <div className="saga-top">
        <div className="saga-row">
          <span className="grow" />
          <Button kind="plain" onClick={() => closeStory(saga, 'tree')}>Skip to the tree</Button>
        </div>
      </div>
    </>
  );
}

/** What is on screen: a picture stays for as long as the words keep to it. */
function shotOf(saga: Saga, s: Step): string {
  const part = saga.parts[s.part], scene = part.scenes[Math.max(0, s.scene)];
  if (s.scene < 0 && part.road) return `road ${s.part}`;
  return scene.art === 'map' ? `map ${s.part} ${s.scene}` : [scene.art, scene.mood, !!scene.flip].join(' ');
}

function Watch({ saga, steps, at, size }: { saga: Saga; steps: Step[]; at: number; size: Size }) {
  const { show, paused } = useStory(), playing = !paused;
  const [held, setHeld] = useState(false);
  const [panel, setPanel] = useState<'chapters' | 'truth'>();
  const visible = useVisible();
  const step = steps[at], { part, scene, beat } = beatAt(saga, step), last = at === steps.length - 1;
  const run = playing && !held && !panel && visible && show === 'yes';
  useAwake(run);

  // Time spent on this step, and the bars that show it.
  const spent = useRef(0), bars = useRef<(HTMLElement | null)[]>([]);
  const spans = useMemo(() => saga.parts.map((_, p) => {
    const own = steps.flatMap((s, i) => (s.part === p ? [i] : [])), total = own.reduce((n, i) => n + steps[i].seconds, 0);
    return { first: own[0], total };
  }), [saga, steps]);
  const mark = () => saga.parts.forEach((_, p) => {
    const el = bars.current[p], { first, total } = spans[p];
    let done = p < step.part ? total : 0;
    if (p === step.part) done = steps.slice(first, at).reduce((n, s) => n + s.seconds, 0) + Math.min(spent.current, step.seconds);
    if (el) el.style.transform = `scaleX(${total ? (done / total).toFixed(4) : 0})`;
  });
  const before = useRef(at);
  if (before.current !== at) {
    before.current = at;
    spent.current = 0;
  }
  useLayoutEffect(mark);
  const move = (by: number) => {
    const to = Math.max(0, Math.min(steps.length - 1, at + by));
    if (to !== at) setStep(saga, to);
  };
  useFrames((dt) => {
    spent.current += dt;
    mark();
    if (spent.current < step.seconds) return;
    if (last) setPaused(true);
    else move(1);
  }, run);

  // The next picture is drawn while this one is being looked at.
  useEffect(() => {
    const to = steps.slice(at + 1, at + 9).flatMap((s) => {
      const p = saga.parts[s.part], scene = p.scenes[Math.max(0, s.scene)];
      return shotOf(saga, s) === shotOf(saga, step) || scene.art === 'map' || (s.scene < 0 && p.road) ? [] : [scene];
    })[0];
    if (!to) return;
    const t = setTimeout(() => painted(to.art, to.mood, to.flip, size), 1100);
    return () => clearTimeout(t);
  }, [saga, steps, at, size]);

  useEffect(() => {
    const hear = (e: KeyboardEvent) => {
      if (panel || e.metaKey || e.ctrlKey || e.altKey) return;
      const button = (e.target as HTMLElement).closest?.('button, a');
      if (e.key === 'ArrowRight') move(1);
      else if (e.key === 'ArrowLeft') move(-1);
      else if ((e.key === ' ' && !button) || e.key === 'p') setPaused(playing);
      else if (e.key === 'Escape') closeStory(saga, 'back', last);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', hear);
    return () => window.removeEventListener('keydown', hear);
  });

  const title = step.scene < 0, scan = scene?.beats.slice(0, step.beat + 1).findLast((b) => b.scan)?.scan;
  return (
    <>
      <Shots saga={saga} step={step} size={size} still={!run && !last} />
      <div className={`saga-shade ${title && !part.road ? 'deep' : ''}`} />
      <Touch onHold={setHeld} onMove={move} />
      {scan && <ScanOnDesk key={`${step.part} ${step.scene} ${scan.doc}`} scan={scan} size={size} seconds={step.seconds} still={!run} />}
      {title ? (
        <div className="saga-words title" key={`t${step.part}`}>
          <h2>{part.title}</h2>
          {part.of && <p className="of">{ofPart(part)}</p>}
        </div>
      ) : beat && <Words key={at} label={labelOf(scene)} text={beat.text} size={size} still={held || !!panel || !visible} />}
      <p className="sr" aria-live={run ? 'off' : 'polite'}>{title ? part.title : beat && plainText(beat.text)}</p>

      <div className="saga-top">
        <div className="saga-bars" aria-hidden>
          {saga.parts.map((p, i) => <span key={p.id} style={{ flexGrow: spans[i].total }}><i ref={(el) => void (bars.current[i] = el)} style={{ background: bright(p.line) }} /></span>)}
        </div>
        <div className="saga-row">
          <button type="button" className="chapter" aria-haspopup="dialog" onClick={() => setPanel('chapters')}><span>{title ? 'Chapters' : part.title}</span><ChevronDown size={17} aria-hidden /></button>
          <span className="grow" />
          <IconButton label="Read it instead" icon={BookOpenText} onClick={() => setHow('read')} />
          <IconButton label="Close the story" icon={X} onClick={() => closeStory(saga, 'back', last)} />
        </div>
      </div>

      {last ? (
        <div className="saga-controls end">
          <Button kind="solid" icon={ArrowRight} onClick={() => closeStory(saga, 'tree', true)}>Explore the tree</Button>
          <Button icon={RotateCcw} onClick={() => { setStep(saga, 0); setHow('watch'); }}>Watch again</Button>
        </div>
      ) : (
        <div className="saga-controls">
          <IconButton label="Back" icon={SkipBack} disabled={!at} onClick={() => move(-1)} />
          <IconButton label={playing ? 'Pause' : 'Play'} className="play" size={24} icon={playing ? Pause : Play} onClick={() => setPaused(playing)} />
          <IconButton label="Next" icon={SkipForward} onClick={() => move(1)} />
          <span className="grow" />
          {hasTruth(part) && <Button kind="plain" onClick={() => setPanel('truth')}>What's true here?</Button>}
        </div>
      )}

      {panel === 'chapters' && <Chapters saga={saga} now={step.part} onClose={() => setPanel(undefined)} onPick={(p) => { setPanel(undefined); setStep(saga, spans[p].first); }} />}
      {panel === 'truth' && <Modal title="What's true in this chapter" wide onClose={() => setPanel(undefined)}><Truth part={part} /></Modal>}
    </>
  );
}

interface Shot {
  id: number;
  key: string;
  step: Step;
}
/** Each picture comes up over the one before, which is taken away once it can't be seen. */
function Shots({ saga, step, size, still }: { saga: Saga; step: Step; size: Size; still: boolean }) {
  const key = shotOf(saga, step);
  const [shots, setShots] = useState<Shot[]>([{ id: 0, key, step }]);
  const top = shots[shots.length - 1];
  if (top.key !== key) setShots([...shots.slice(-1), { id: top.id + 1, key, step }]);
  else if (top.step !== step) setShots([...shots.slice(0, -1), { ...top, step }]);
  useEffect(() => {
    if (shots.length < 2) return;
    const t = setTimeout(() => setShots((s) => s.slice(-1)), calm() ? 0 : 1000);
    return () => clearTimeout(t);
  }, [shots]);
  // Somebody in a hurry may leave a picture that is still coming up. It's whole from then on, or the screen would go dark.
  return <>{shots.map((s) => <div key={s.id} className={`shot ${s.id && s.id === top.id ? 'come' : ''}`}><Picture saga={saga} step={s.step} size={size} still={still || s.id !== top.id} /></div>)}</>;
}

function Picture({ saga, step, size, still }: { saga: Saga; step: Step; size: Size; still: boolean }) {
  const { part, scene, beat } = beatAt(saga, step);
  const roads = useMemo(() => {
    if (!scene && part.road) return [{ line: part.line, stops: part.road }];
    return scene?.art === 'map' ? scene.roads ?? roadsOf(saga) : undefined;
  }, [saga, part, scene]);
  // The roads take as long as the words that go with them, however many screens those are.
  const long = scene ? 7 : step.seconds - 0.4;
  if (roads) return <RoadMap ways={roads} size={size} seconds={long} still={still} follow={!scene} names={scene && !scene.roads ? 'starts' : 'all'} />;
  const s = scene ?? part.scenes[0], cue = scene && beat?.show;
  // Names stand for the families in the order of their chapters, so each has its chapter's colour.
  const lines = saga.parts.flatMap((p) => p.line ?? []);
  const named = scene && scene.beats.slice(0, step.beat + 1).findLast((b) => b.marks), lights = scene?.beats.find((b) => b.show === 'names');
  const tall = size.layout === 'tall', wide = tall ? Math.min(size.w, size.h * 0.72) : Math.min(size.w * 0.56, size.h * 0.96);
  return (
    <>
      <Scenery art={s.art} mood={s.mood} flip={s.flip} size={size} still={still} cue={cue} near={cue === 'run' || cue === 'ran'}>
        {cue ? (p) => <Cues cue={cue} marks={named?.marks} lines={lines} met={!beat!.marks} words={lights ? wordsIn(lights.text) : 0} p={p} size={size} still={still} /> : undefined}
      </Scenery>
      {cue === 'chart' && <div className="reveal-at" style={{ left: tall ? (size.w - wide) / 2 : size.w * 0.42, top: tall ? size.h * 0.115 : size.h * 0.14 }}><TreeReveal width={wide} still={still} /></div>}
    </>
  );
}

/** A few sentences, coming up word by word, as large as there's room for. */
function Words({ label, text, size, still }: { label: string; text: string; size: Size; still: boolean }) {
  const box = useRef<HTMLDivElement>(null), body = useRef<HTMLParagraphElement>(null);
  const most = size.layout === 'tall' ? Math.min(25, size.w / 18.4) : Math.min(29, size.w / 48, size.h / 25);
  useLayoutEffect(() => {
    const fit = () => {
      for (let px = Math.max(17, most); px >= 15; px -= 0.5) {
        body.current!.style.fontSize = `${px}px`;
        if (box.current!.scrollHeight <= box.current!.clientHeight + 1) return;
      }
    };
    fit();
    // Once more when the font is there, as its letters are wider than the stand-in's.
    let live = true;
    void document.fonts.ready.then(() => live && body.current && fit());
    return () => void (live = false);
  }, [text, most, size.h]);
  return (
    <div className={`saga-words ${still ? 'still' : ''}`} ref={box} aria-hidden>
      {label && <p className="label">{label}</p>}
      <p className="text" ref={body}>
        {wordsOf(text).map((t, i) => <span key={i} style={{ animationDelay: `${0.15 + i * 0.055}s` }}>{t.em ? <em>{t.text}</em> : t.text}</span>)}
      </p>
    </div>
  );
}

/** A tap goes on, or back near the left edge. Holding stops the clock, and a swipe turns the page. */
function Touch({ onHold, onMove }: { onHold: (held: boolean) => void; onMove: (by: number) => void }) {
  const down = useRef<{ x: number; y: number; timer: number; held: boolean }>(undefined);
  const end = () => {
    const d = down.current;
    down.current = undefined;
    if (!d) return undefined;
    clearTimeout(d.timer);
    if (d.held) onHold(false);
    return d;
  };
  useEffect(() => () => void end(), []);
  return (
    <div
      className="saga-touch" aria-hidden
      onPointerDown={(e) => {
        if (e.button) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const d = { x: e.clientX, y: e.clientY, held: false, timer: window.setTimeout(() => { d.held = true; onHold(true); }, 260) };
        down.current = d;
      }}
      onPointerUp={(e) => {
        const d = end();
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) onMove(dx < 0 ? 1 : -1);
        else if (!d.held && Math.hypot(dx, dy) < 14) onMove(e.clientX < e.currentTarget.clientWidth * 0.3 ? -1 : 1);
      }}
      onPointerCancel={end} onContextMenu={(e) => e.preventDefault()}
    />
  );
}

function useVisible(): boolean {
  const [on, setOn] = useState(() => !document.hidden);
  useEffect(() => {
    const hear = () => setOn(!document.hidden);
    document.addEventListener('visibilitychange', hear);
    return () => document.removeEventListener('visibilitychange', hear);
  }, []);
  return on;
}

/**
 * Asks the phone not to go dark while nobody is touching it. A page inside another one may not be
 * allowed to, so it asks no more once it's refused. The story waits while the screen is off.
 */
let refused = false;
function useAwake(on: boolean): void {
  useEffect(() => {
    if (!on || refused) return;
    let over = false, lock: { release(): Promise<void> } | undefined;
    void (async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
        if (over) await lock.release();
      } catch {
        refused = true;
      }
    })();
    return () => {
      over = true;
      void lock?.release().catch(() => undefined);
    };
  }, [on]);
}
