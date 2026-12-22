import { useSyncExternalStore } from 'react';
import type { ID } from '../model/types';

/**
 * Where you are, kept in the address so back, forward and shared links work. The page's host allows
 * only letters, digits and hyphens there, so it reads `#tree-p-<person id>`. Ids are random: a
 * link never contains anyone's name.
 */
export type View = 'tree' | 'people' | 'documents' | 'timeline' | 'map';
export const VIEWS: View[] = ['tree', 'people', 'documents', 'timeline', 'map'];

const TABS: NonNullable<Route['tab']>[] = ['stories', 'sources', 'notes'];

export interface Route {
  view: View;
  person?: ID;
  /** On a phone, show only a short card for the person rather than the whole profile. */
  peek?: boolean;
  /** Part of the profile to open on. */
  tab?: 'stories' | 'sources' | 'notes';
  doc?: ID;
  /** Place open on the map. */
  place?: ID;
  /** Person in the middle of the chart, when it isn't the tree's own starting person. */
  center?: ID;
}

export function parseRoute(hash: string): Route {
  const [view, ...rest] = hash.replace(/^#/, '').split('-');
  const route: Route = { view: (VIEWS as string[]).includes(view) ? (view as View) : 'tree' };
  for (let i = 0; i + 1 < rest.length; i += 2) {
    const [key, value] = [rest[i], rest[i + 1]];
    if (key === 'p') route.person = value;
    if (key === 'q') Object.assign(route, { person: value, peek: true });
    if (key === 'd') route.doc = value;
    if (key === 'l') route.place = value;
    if (key === 't' && (TABS as string[]).includes(value)) route.tab = value as Route['tab'];
    if (key === 'c') route.center = value;
  }
  return route;
}

export function routeHash(r: Route): string {
  const parts: string[] = [r.view];
  if (r.center) parts.push('c', r.center);
  if (r.person) parts.push(r.peek ? 'q' : 'p', r.person);
  if (r.tab && r.person) parts.push('t', r.tab);
  if (r.doc) parts.push('d', r.doc);
  if (r.place) parts.push('l', r.place);
  return `#${parts.join('-')}`;
}

let current: Route = typeof location === 'undefined' ? { view: 'tree' } : parseRoute(location.hash);
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    current = parseRoute(location.hash);
    tell();
  });
}

export const route = (): Route => current;

/** Goes somewhere. Whatever isn't mentioned stays as it is, except that a new view starts clean. */
export function go(to: Partial<Route>, how: 'push' | 'replace' = 'push'): void {
  const next: Route = to.view && to.view !== current.view ? { view: to.view, ...to } : { ...current, ...to };
  if (to.person && to.peek === undefined) delete next.peek;
  if ('person' in to && !to.tab) delete next.tab;
  for (const k of Object.keys(next) as (keyof Route)[]) if (!next[k]) delete next[k];
  const hash = routeHash(next);
  if (hash === routeHash(current)) return;
  current = next;
  if (how === 'replace') history.replaceState(null, '', hash);
  else location.hash = hash;
  tell();
}

export function useRoute(): Route {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, () => current);
}
