import { useSyncExternalStore } from 'react';
import { go, route, type Route } from '../app/route';
import type { Saga, Tree } from '../model/types';
import { calm } from '../theme';

/**
 * Whether the family's story is on screen, and how far the viewer is in it. It opens by itself on a
 * first visit to the page's plain address. After that it's opened from a menu, or by `#story`.
 */
export type How = 'cover' | 'watch' | 'read';
export interface StoryNow {
  /** `away`: they followed a link out of it and can come back. */
  show: 'no' | 'yes' | 'leaving' | 'away';
  how: How;
  /** The step they're on, from `stepsOf`. */
  step: number;
  paused?: boolean;
}

let now: StoryNow = { show: 'no', how: 'cover', step: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<StoryNow>) => {
  now = { ...now, ...patch };
  listeners.forEach((fn) => fn());
};
export const storyNow = (): StoryNow => now;
export function useStory(): StoryNow {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, () => now);
}

export const sagaOf = (tree: Tree): Saga | undefined =>
  Object.values(tree.sagas).filter((s) => s.parts.length).sort((a, b) => (a.added < b.added ? 1 : -1))[0];

/** Kept in this browser only: where they left off, and that they've finished or skipped it. */
interface Kept {
  step: number;
  done?: boolean;
}
const keyOf = (saga: Saga) => `family-tree.story.${saga.id}`;
export function keptFor(saga: Saga): Kept {
  try {
    const k = JSON.parse(localStorage.getItem(keyOf(saga)) ?? 'null') as Kept | null;
    if (typeof k?.step === 'number') return k;
  } catch {
    // Private browsing: the story simply starts over next time.
  }
  return { step: 0 };
}
const keep = (saga: Saga, patch: Partial<Kept>) => {
  try {
    localStorage.setItem(keyOf(saga), JSON.stringify({ ...keptFor(saga), ...patch }));
  } catch {
    // As above.
  }
};

const asked = () => location.hash === '#story';
let first = true;
/** Any other address asks for something in particular, so that comes before the story. */
export const mayOpen = (): boolean => first && (asked() || !location.hash.replace('#', ''));
/** Called once the tree is there. */
export function openAtStart(saga: Saga | undefined, sample: boolean): void {
  const may = mayOpen();
  first = false;
  if (!may || !saga || now.show !== 'no') return;
  if (asked() || (!sample && !keptFor(saga).done)) set({ show: 'yes', how: 'cover', step: keptFor(saga).step });
}
/** Where they were in the app before a link took them out of the story. */
let before: Route | undefined;
export function openStory(saga: Saga, how: How = 'cover'): void {
  before = undefined;
  set({ show: 'yes', how, step: keptFor(saga).step });
}
export const resumeStory = (): void => set({ show: 'yes' });
export function forgetStory(): void {
  before = undefined;
  set({ show: 'no' });
}

/** With reduced motion nothing turns by itself, so watching starts paused. */
export const setHow = (how: How): void => set({ how, paused: calm() });
export const setPaused = (paused: boolean): void => set({ paused });
export function setStep(saga: Saga, step: number): void {
  set({ step });
  keep(saga, { step });
}

const leaveAddress = () => {
  if (asked()) history.replaceState(null, '', '#tree');
};
/**
 * On to the tree, or `back` to wherever in the app the story was opened from. `finished` when they've
 * reached the end, so that next time it starts from the beginning.
 */
export function closeStory(saga: Saga, to: 'tree' | 'back', finished = false): void {
  keep(saga, { done: true, ...(finished && { step: 0 }) });
  leaveAddress();
  const there = to === 'tree' ? { view: 'tree' as const } : before;
  if (there) go({ person: undefined, peek: undefined, tab: undefined, doc: undefined, place: undefined, center: undefined, ...there }, 'replace');
  before = undefined;
  set({ show: 'leaving' });
  setTimeout(() => now.show === 'leaving' && set({ show: 'no' }), calm() ? 0 : 700);
}
/** Out to a record the story rests on, with a way back. */
export function stepOut(to: Partial<Route>): void {
  leaveAddress();
  before ??= route();
  set({ show: 'away' });
  go(to);
}

/** What a page update carries over. Whoever was past the story already isn't sent back to it. */
export function restoreStory(saved: unknown): void {
  const s = saved as StoryNow | undefined;
  if (typeof s?.step !== 'number') return;
  first = false;
  if (s.show === 'yes' || s.show === 'away') now = { show: s.show, how: s.how, step: s.step, paused: s.paused };
}

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    if (asked() && now.show !== 'yes') set({ show: 'yes', ...(now.show !== 'away' && { how: 'cover' }) });
  });
}
