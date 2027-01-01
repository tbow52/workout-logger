import type { Saga, SagaBeat, SagaPart, SagaScene } from '../model/types';

/**
 * How a story plays. Each step is one screen: a chapter's title over its map, or a few sentences
 * over a picture.
 */
export interface Step {
  part: number;
  /** -1 for the chapter's title. */
  scene: number;
  beat: number;
  seconds: number;
}

/** Comfortable reading speed for words that come up one after another. */
const WORDS_A_SECOND = 3.7, PAUSE = 1.9;

export const wordsIn = (text: string): number => text.split(/\s+/).filter(Boolean).length;

const secondsFor = (b: SagaBeat): number => Math.max(3.6, wordsIn(b.text) / WORDS_A_SECOND + PAUSE + (b.scan ? 2 : 0) + (b.marks ? b.marks.length * 0.35 : 0));

export function stepsOf(saga: Saga): Step[] {
  return saga.parts.flatMap((part, p) => [
    { part: p, scene: -1, beat: 0, seconds: part.road ? 4 + 1.3 * part.road.length : 4.2 },
    ...part.scenes.flatMap((scene, s) => scene.beats.map((b, i) => ({ part: p, scene: s, beat: i, seconds: secondsFor(b) }))),
  ]);
}

export const minutesToWatch = (saga: Saga): number => Math.max(1, Math.round(stepsOf(saga).reduce((n, s) => n + s.seconds, 0) / 60));
export const minutesToRead = (saga: Saga): number =>
  Math.max(1, Math.round(saga.parts.reduce((n, p) => n + p.scenes.reduce((m, s) => m + s.beats.reduce((k, b) => k + wordsIn(b.text), 0), 0), 0) / 230));

export const beatAt = (saga: Saga, step: Step): { part: SagaPart; scene?: SagaScene; beat?: SagaBeat } => {
  const part = saga.parts[step.part], scene = part.scenes[step.scene];
  return { part, scene, beat: scene?.beats[step.beat] };
};

/** Splits *italics* from the rest. */
export const spansOf = (text: string): { text: string; em: boolean }[] =>
  text.split('*').map((t, i) => ({ text: t, em: i % 2 === 1 })).filter((t) => t.text);
export const plainText = (text: string): string => text.replaceAll('*', '');

/** The words of a beat one by one, each with the italics it stands in, so they can come up in turn. */
export const wordsOf = (text: string): { text: string; em: boolean }[] =>
  spansOf(text).flatMap((s) => s.text.split(/(?<=\s)/).map((t) => ({ text: t, em: s.em })));

/**
 * Where and when a scene is set: "New York, May 1, 1900", or "New York, the 1900s". A line can break
 * after a place, not inside a name or a date.
 */
export const labelOf = (s: SagaScene | undefined): string =>
  [s?.where?.replace(/([^,]) /g, '$1\u00a0'), s?.when?.replaceAll(' ', '\u00a0')].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase());
