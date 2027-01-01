/**
 * What the page is running inside. In a private Claude artifact the host lends the page a database,
 * file storage, Claude and a way to save files. Anywhere else the browser does those jobs.
 */
export interface SampleOptions {
  onText?: (e: { text: string; delta: string }) => void;
  signal?: AbortSignal;
  images?: Blob[];
  modelTier?: 'quick' | 'default' | 'complex';
  effort?: 'low' | 'medium' | 'high';
}
export interface Sample {
  (input: string, options?: SampleOptions): Promise<{ text: string; truncated: boolean }>;
  json(input: string, options?: SampleOptions): Promise<unknown>;
  limits(): Promise<{ maxPromptBytes?: number; images?: { maxCount: number; maxInputBytes: number; mediaTypes: string[] } }>;
}
export interface Downloads {
  save(file: { filename: string; data: Blob | string }): Promise<{ status: string }>;
}
export interface PageUser {
  can(what: string): Promise<boolean | null>;
}

interface Claude {
  use(name: string): Promise<unknown>;
  hot?: { ready?: (fn: (data: Saved) => void) => void; data?: Saved; snapshot(fn: () => Saved): void };
}
/** What survives when a new version of the page loads under someone. */
export interface Saved {
  hash?: string;
  sheet?: unknown;
  drafts?: Record<string, unknown>;
  story?: unknown;
}

declare global {
  interface Window {
    claude?: Claude;
  }
}

export const inPage = (): boolean => typeof window.claude?.use === 'function';

const asked = new Map<string, Promise<unknown>>();
/** Asks the host for a service. Null when it isn't offered or the viewer hasn't allowed it. */
export function service<T>(name: string): Promise<T | null> {
  if (!inPage()) return Promise.resolve(null);
  let p = asked.get(name);
  if (!p) {
    p = window.claude!.use(name).catch(() => null);
    asked.set(name, p);
  }
  return p as Promise<T | null>;
}
