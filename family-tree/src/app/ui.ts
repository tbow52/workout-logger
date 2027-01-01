import { useEffect, useState, useSyncExternalStore } from 'react';
import type { EventType, ID } from '../model/types';

export type Relation = 'father' | 'mother' | 'partner' | 'child' | 'sibling';

/** Every form and dialog, as plain data, so an open one survives an update of the page. */
export type Sheet =
  | { type: 'add-person'; rel?: Relation; of?: ID; partner?: ID; name?: string }
  | { type: 'names'; person: ID }
  | { type: 'event'; person?: ID; family?: ID; event?: ID; as?: EventType }
  | { type: 'link'; person: ID; other: ID; rel: 'parent' | 'partner' | 'child' }
  | { type: 'story'; story?: ID; person?: ID }
  | { type: 'question'; question?: ID; person?: ID }
  | { type: 'doc'; doc?: ID; person?: ID }
  | { type: 'place'; place: ID }
  | { type: 'merge'; person: ID }
  | { type: 'gedcom' }
  | { type: 'restore' }
  | { type: 'data' }
  | { type: 'title' }
  | { type: 'key' }
  | { type: 'chart' }
  | { type: 'overview' }
  | { type: 'remove-person'; person: ID }
  | { type: 'remove-doc'; doc: ID };

export interface Toast {
  id: number;
  text: string;
  bad?: boolean;
  action?: { label: string; run: () => void };
  /** Set when the action takes back this step. */
  step?: number;
}

interface Ui {
  sheet?: Sheet;
  toasts: Toast[];
  search: boolean;
}

let ui: Ui = { toasts: [], search: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<Ui>) => {
  ui = { ...ui, ...patch };
  listeners.forEach((fn) => fn());
};
export function useUi(): Ui {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, () => ui);
}

export const openSheet = (sheet: Sheet): void => set({ sheet });
export const closeSheet = (): void => set({ sheet: undefined });
export const openSheetNow = (): Sheet | undefined => ui.sheet;
export const showSearch = (search: boolean): void => set({ search });

let count = 0;
export function toast(text: string, more: Omit<Toast, 'id' | 'text'> = {}): number {
  const id = ++count;
  set({ toasts: [...ui.toasts.slice(-2), { id, text, ...more }] });
  setTimeout(() => dropToast(id), more.action || more.bad ? 9000 : 4500);
  return id;
}
export const dropToast = (id: number): void => set({ toasts: ui.toasts.filter((t) => t.id !== id) });
/** Undo always takes back the newest step, so an older offer to undo would take back the wrong one. */
export function dropOldOffers(step: number | undefined): void {
  if (ui.toasts.some((t) => t.step !== undefined && t.step !== step)) set({ toasts: ui.toasts.filter((t) => t.step === undefined || t.step === step) });
}

/** What people have typed but not saved, by form. Kept outside React so it survives a page update. */
let drafts: Record<string, unknown> = {};
export const allDrafts = (): Record<string, unknown> => drafts;
export const restoreDrafts = (d: Record<string, unknown>): void => {
  drafts = d;
};

/** Form state that comes back if the page reloads under the person typing. */
export function useDraft<T>(key: string, initial: () => T): [T, (next: T | ((old: T) => T)) => void, () => void] {
  const [value, setValue] = useState<T>(() => (key in drafts ? (drafts[key] as T) : initial()));
  const update = (next: T | ((old: T) => T)) => setValue((old) => {
    const v = typeof next === 'function' ? (next as (old: T) => T)(old) : next;
    drafts[key] = v;
    return v;
  });
  return [value, update, () => void delete drafts[key]];
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore((fn) => {
    const m = matchMedia(query);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, () => matchMedia(query).matches);
}
export const usePhone = (): boolean => useMedia('(max-width: 719px)');
/** Wide enough for the profile to sit beside the chart. */
export const useWide = (): boolean => useMedia('(min-width: 1060px)');

/** A setting remembered in this browser only, such as how many generations the chart shows. */
export function usePref<T>(key: string, initial: T): [T, (v: T) => void] {
  const name = `family-tree.${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(name);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    const hear = (e: Event) => {
      const { key: k, value: v } = (e as CustomEvent<{ key: string; value: T }>).detail;
      if (k === name) setValue(v);
    };
    window.addEventListener('family-pref', hear);
    return () => window.removeEventListener('family-pref', hear);
  }, [name]);
  return [value, (v: T) => {
    try {
      localStorage.setItem(name, JSON.stringify(v));
    } catch {
      // Private browsing: the setting lasts until the page closes.
    }
    window.dispatchEvent(new CustomEvent('family-pref', { detail: { key: name, value: v } }));
  }];
}
