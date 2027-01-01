import { ArrowRight, List, Play, X } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Saga, SagaScene } from '../model/types';
import { giveBack } from '../ui/canvas';
import { Button, IconButton } from '../ui/kit';
import type { Size } from './art/scenes';
import { Cues } from './Cues';
import { closeStory, setHow, setStep } from './open';
import { Chapters, hasTruth, ofPart, roadsOf, ScanFigure, Truth } from './parts';
import { labelOf, spansOf, wordsIn, type Step } from './plan';
import { RoadMap } from './RoadMap';
import { drawCard, useSize, type Painted } from './Scenery';

/** The same words on a page to scroll, in the app's own colours, with what's true under each chapter. */
export function Read({ saga, steps, at }: { saga: Saga; steps: Step[]; at: number }) {
  const box = useRef<HTMLDivElement>(null), [list, setList] = useState(false);
  const marks = () => [...box.current!.querySelectorAll<HTMLElement>('[data-at]')];
  const top = (el: HTMLElement) => el.getBoundingClientRect().top - box.current!.getBoundingClientRect().top;
  const goTo = (step: number) => {
    const el = marks().findLast((m) => Number(m.dataset.at) <= step);
    box.current!.scrollTop = step && el ? box.current!.scrollTop + top(el) - 76 : 0;
  };
  // Opens where they had got to, and keeps the place while they read, so that Watch goes on from there.
  useLayoutEffect(() => goTo(at), []);
  useEffect(() => {
    const el = box.current!;
    let timer = 0;
    const hear = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => setStep(saga, Number(marks().findLast((m) => top(m) < el.clientHeight * 0.4)?.dataset.at ?? 0)), 250);
    };
    el.addEventListener('scroll', hear, { passive: true });
    return () => {
      clearTimeout(timer);
      el.removeEventListener('scroll', hear);
    };
  }, [saga]);
  return (
    <div className="read" ref={box} tabIndex={0} role="document" aria-label={saga.title}>
      <div className="read-top">
        <Button kind="plain" icon={List} aria-haspopup="dialog" onClick={() => setList(true)}>Chapters</Button>
        <span className="grow" />
        <Button icon={Play} onClick={() => setHow('watch')}>Watch</Button>
        <IconButton label="Close the story" icon={X} onClick={() => closeStory(saga, 'back')} />
      </div>
      <Pages saga={saga} steps={steps} />
      <footer className="read-end">
        <Button kind="solid" icon={ArrowRight} onClick={() => closeStory(saga, 'tree', true)}>Explore the tree</Button>
      </footer>
      {list && <Chapters saga={saga} now={steps[at]?.part ?? 0} onClose={() => setList(false)} onPick={(p) => {
        setList(false);
        goTo(steps.findIndex((s) => s.part === p));
      }} />}
    </div>
  );
}

/** Kept apart from the place marker, so that scrolling doesn't draw everything again. */
const Pages = memo(function Pages({ saga, steps }: { saga: Saga; steps: Step[] }) {
  const roads = useMemo(() => saga.parts.map((p) => p.road && [{ line: p.line, stops: p.road }]), [saga]);
  return (
    <article className="read-in">
      <header>
        <h1>{saga.title}</h1>
        {saga.about && <p className="lead">{saga.about}</p>}
        {saga.note && <p className="small quiet">{saga.note}</p>}
      </header>
      {saga.parts.map((part, p) => (
        <section key={part.id} data-at={steps.findIndex((s) => s.part === p)} aria-labelledby={`saga-${part.id}`}>
          <h2 id={`saga-${part.id}`}>{part.title}</h2>
          {part.of && <p className="of">{ofPart(part)}</p>}
          {roads[p] && <Seen ratio={0.62}>{(size) => <RoadMap ways={roads[p]!} size={size} seconds={1} still whole />}</Seen>}
          {part.scenes.map((scene, s) => (
            <div key={s} className="read-scene" data-at={steps.findIndex((t) => t.part === p && t.scene === s)}>
              <Illustration saga={saga} scene={scene} />
              {labelOf(scene) && <h3>{labelOf(scene)}</h3>}
              {scene.beats.map((b, i) => (
                <div key={i}>
                  {b.scan && <ScanFigure scan={b.scan} />}
                  <p>{spansOf(b.text).map((t, n) => (t.em ? <em key={n}>{t.text}</em> : t.text))}</p>
                </div>
              ))}
            </div>
          ))}
          {hasTruth(part) && <details><summary>What's true in this chapter</summary><Truth part={part} /></details>}
        </section>
      ))}
    </article>
  );
});

/** Draws what's in it only while it's near the screen. A phone couldn't hold every picture at once. */
function Seen({ ratio, children }: { ratio: number; children: (size: Size) => ReactNode }) {
  const [box, { w }] = useSize<HTMLDivElement>(), [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current!, watch = new IntersectionObserver((list) => setNear(list.at(-1)!.isIntersecting), { root: el.closest('.read'), rootMargin: '900px 0px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [box]);
  const size = useMemo((): Size => ({ w, h: Math.round(w * ratio), layout: 'card' }), [w, ratio]);
  return <div className="read-picture" ref={box} style={{ aspectRatio: `1 / ${ratio}` }}>{near && w > 0 && children(size)}</div>;
}

/** What a still picture can show of what the moving one does. */
const STILL = ['north', 'dipper', 'pointer', 'names', 'run'];

function Illustration({ saga, scene }: { saga: Saga; scene: SagaScene }) {
  const ways = useMemo(() => (scene.art === 'map' ? scene.roads ?? roadsOf(saga) : undefined), [saga, scene]);
  // On the page a desk would only frame what is shown right below it.
  if (scene.beats.some((b) => b.scan)) return null;
  if (ways) return ways.length ? <Seen ratio={0.62}>{(size) => <RoadMap ways={ways} size={size} seconds={1} still whole names={scene.roads ? 'all' : 'starts'} />}</Seen> : null;
  return <Seen ratio={0.66}>{(size) => <Card scene={scene} size={size} />}</Seen>;
}

function Card({ scene, size }: { scene: SagaScene; size: Size }) {
  const el = useRef<HTMLCanvasElement>(null), [drawn, setDrawn] = useState<Pick<Painted, 'points' | 'cx' | 'u'>>();
  useLayoutEffect(() => {
    const c = el.current!;
    setDrawn(drawCard(c, scene.art, scene.mood, size));
    return () => giveBack(c);
  }, [scene, size]);
  const beat = scene.beats.findLast((b) => STILL.includes(b.show ?? ''));
  return (
    <div className={`card still ${scene.flip ? 'flip' : ''}`} aria-hidden>
      <canvas ref={el} />
      {drawn && beat && <Cues cue={beat.show} met words={wordsIn(beat.text)} p={drawn} size={size} still />}
    </div>
  );
}
