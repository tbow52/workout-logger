import { useLayoutEffect, useRef } from 'react';
import { calm } from '../theme';
import type { Point } from './art/kit';
import { bright } from './art/roads';
import type { Size } from './art/scenes';
import { useFrames, type Painted } from './Scenery';

/**
 * What a picture can be asked to show while the words speak of it. Each one is drawn over the sky
 * and stays until the words ask for something else. `hoppers` isn't here, as weather takes care of it.
 */
export type Cue = 'north' | 'four' | 'dipper' | 'pointer' | 'names' | 'lit' | 'run' | 'ran' | 'chart';

const to = (list: Point[]) => list.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
/** A smooth line through points. */
function curve(list: Point[]): string {
  let d = `M${list[0].join(' ')}`;
  for (let i = 0; i < list.length - 1; i++) {
    const [a, b, c, e] = [list[Math.max(0, i - 1)], list[i], list[i + 1], list[Math.min(list.length - 1, i + 2)]];
    d += `C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6} ${c[1] - (e[1] - b[1]) / 6} ${c[0]} ${c[1]}`;
  }
  return d;
}

/** A star with four points, as if seen through wet eyes. */
const Star = ({ at: [x, y], r, color = '#ffffff', i = 0 }: { at: Point; r: number; color?: string; i?: number }) => (
  <g className="cue-star" style={{ transformOrigin: `${x}px ${y}px`, animationDelay: `${i * 0.35}s` }}>
    <circle cx={x} cy={y} r={r * 2.6} fill={color} opacity={0.16} />
    <path d={`M${x} ${y - r * 3}Q${x + r * 0.3} ${y - r * 0.3} ${x + r * 3} ${y}Q${x + r * 0.3} ${y + r * 0.3} ${x} ${y + r * 3}Q${x - r * 0.3} ${y + r * 0.3} ${x - r * 3} ${y}Q${x - r * 0.3} ${y - r * 0.3} ${x} ${y - r * 3}Z`} fill={color} />
    <circle cx={x} cy={y} r={r * 0.8} fill="#ffffff" />
  </g>
);

export function Cues({ cue, marks, lines = [], met, words, p, size, still }: {
  cue: string | undefined;
  /** Names that go with it, and the family line each belongs to. */
  marks?: string[] | undefined;
  lines?: number[];
  /** They were given with an earlier beat, so they're already known. */
  met: boolean;
  /** How many words the beat has that asked for one light each. */
  words: number;
  p: Pick<Painted, 'points' | 'cx' | 'u'>;
  size: Size;
  still: boolean;
}) {
  const { w, h, layout } = size, { dipper, north, run } = p.points, k = p.u;
  const joined = cue === 'dipper' || cue === 'pointer';
  return (
    <svg className="cues" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {north && (cue === 'north' || cue === 'four') && <Star at={north[0]} r={Math.max(3, k * 0.85)} />}
      {dipper && joined && (
        <g key="dipper">
          <path className="cue-line" pathLength={1} d={to([dipper[0], dipper[1], dipper[2], dipper[3], dipper[4], dipper[5], dipper[6], dipper[3]])} />
          {dipper.map((s, i) => <circle key={i} className="cue-dot" cx={s[0]} cy={s[1]} r={Math.max(2.4, k * 0.52)} style={{ animationDelay: `${i * 0.3}s` }} />)}
        </g>
      )}
      {dipper && north && cue === 'pointer' && (
        <g key="pointer">
          <path className="cue-line thin" pathLength={1} d={to([dipper[5], dipper[6], north[0]])} />
          <Star at={north[0]} r={Math.max(3, k * 0.85)} i={5} />
        </g>
      )}
      {north && cue === 'four' && marks && <Four marks={marks} lines={lines} drawn={met} north={north[0]} w={w} h={h} tall={layout === 'tall'} k={k} />}
      {(cue === 'names' || cue === 'lit') && <Lights n={words} fresh={cue === 'names' && !met} p={p} h={h} />}
      {run && (cue === 'run' || cue === 'ran') && <Run d={curve(run)} k={p.points.size[0][0]} there={cue === 'ran' || met} still={still} />}
    </svg>
  );
}

/** Four people far from one another, each with a star, and later a line from each to the same one. */
function Four({ marks, lines, drawn, north, w, h, tall, k }: { marks: string[]; lines: number[]; drawn: boolean; north: Point; w: number; h: number; tall: boolean; k: number }) {
  const size = tall ? Math.min(16, w / 24) : 17, low = !tall && h < 520;
  return (
    <g style={{ fontSize: size }}>
      {marks.map((m, i) => {
        // "Name, place" goes on two lines, where there's height for them.
        const [name, ...rest] = m.split(', '), t = marks.length > 1 ? i / (marks.length - 1) : 0;
        // Each name ends at its star, so that no line has to cross one.
        const x = w * (tall ? 0.385 : 0.47), y = h * ((tall ? 0.145 : 0.13) + (tall ? 0.22 : 0.27) * t), side = x - size * 0.95;
        return (
          <g key={m}>
            {drawn && <path className="cue-line far" pathLength={1} d={`M${x} ${y}L${north[0]} ${north[1]}`} style={{ stroke: bright(lines[i]), animationDelay: `${i * 0.35}s` }} />}
            <Star at={[x, y]} r={Math.max(2.6, k * 0.62)} color={bright(lines[i])} i={drawn ? 0 : 2 + i * 3.1} />
            <text className="cue-name" textAnchor="end" x={side} y={y + size * (low ? 0.33 : -0.1)} style={{ animationDelay: drawn ? '0s' : `${0.9 + i * 1.08}s` }}>
              {name}{rest.length > 0 && <tspan className="sub" {...(low ? {} : { x: side, dy: size * 1.15 })}>{low && ', '}{rest.join(', ')}</tspan>}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** Somebody running, and the line they leave behind them. */
function Run({ d, k, there, still }: { d: string; k: number; there: boolean; still: boolean }) {
  const line = useRef<SVGPathElement>(null), dot = useRef<SVGCircleElement>(null), time = useRef(there || still || calm() ? 1 : -0.12);
  const show = () => {
    const t = Math.max(0, time.current), far = t * t * (3 - 2 * t), at = line.current!.getPointAtLength(line.current!.getTotalLength() * far);
    line.current!.style.strokeDashoffset = `${1 - far}`;
    dot.current!.setAttribute('cx', `${at.x}`);
    dot.current!.setAttribute('cy', `${at.y}`);
  };
  useLayoutEffect(show, [d]);
  useFrames((dt) => {
    if (time.current >= 1) return;
    time.current = Math.min(1, time.current + dt / 6.2);
    show();
  }, !still);
  return (
    <g>
      <path ref={line} className="cue-run" pathLength={1} d={d} strokeWidth={Math.max(2.5, k * 1.1)} />
      <circle ref={dot} className="cue-ball" r={Math.max(4, k * 1.7)} />
    </g>
  );
}

/** One small light for each name that is read out. */
function Lights({ n, fresh, p, h }: { n: number; fresh: boolean; p: Pick<Painted, 'cx' | 'u'>; h: number }) {
  const r = Math.max(2.6, p.u * 0.66), wide = p.u * 74, top = h * 0.19;
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const t = n > 1 ? i / (n - 1) : 0.5, x = p.cx + (t - 0.5) * wide, y = top + (2 * t - 1) ** 2 * p.u * 13 + (i % 2 ? p.u * 3.4 : 0);
        return (
          <g key={i} className={`cue-light ${fresh ? '' : 'on'}`} style={{ animationDelay: `${0.25 + i * 0.42}s` }}>
            <circle cx={x} cy={y} r={r * 4.6} fill="url(#cue-warm)" />
            <circle cx={x} cy={y} r={r} fill="#fff1c9" />
          </g>
        );
      })}
      <defs><radialGradient id="cue-warm"><stop offset="0" stopColor="#ffcf7a" stopOpacity=".6" /><stop offset="1" stopColor="#ffcf7a" stopOpacity="0" /></radialGradient></defs>
    </g>
  );
}
