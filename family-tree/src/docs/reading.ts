import { useSyncExternalStore } from 'react';
import { ClaudeError, type Claude } from '../ai/claude';
import { readPage, readText, type Reading } from '../ai/read';
import { go, route } from '../app/route';
import { toast } from '../app/ui';
import { closePicture, forReading, openPicture, type Picture } from '../files/images';
import { parseDate } from '../model/dates';
import { guessDocKind } from '../model/events';
import { nowIso, textId, type Doc, type Finding, type ID, type PageText, type Tree } from '../model/types';
import { placeFor } from '../store/actions';
import { store, type Store } from '../store/store';
import { plural } from '../ui/kit';

/** Reading goes on while you look at something else, so the work lives here rather than on a screen. */
export interface Job {
  docId: ID;
  /** Pages still to read, the first one being read now. */
  todo: { file: number; page: number }[];
  total: number;
  since: number;
  via: 'claude' | 'ocr';
}
let job: (Job & { stop: AbortController }) | undefined;
const listeners = new Set<() => void>();
const set = (next: typeof job) => {
  job = next;
  if (next) trouble = undefined;
  listeners.forEach((fn) => fn());
};
export const useReading = (): Job | undefined => useSyncExternalStore((fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
}, () => job);
export const stopReading = (): void => job?.stop.abort();

/** The last page that couldn't be read, and why. */
interface Trouble { docId: ID; file: number; page: number; text: string }
let trouble: Trouble | undefined;
export const useTrouble = (): Trouble | undefined => useSyncExternalStore((fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
}, () => trouble);
/** Says so on the page itself when it's open. A message over the buttons would cover what to do next. */
function tell(t: Trouble): void {
  if (route().doc === t.docId) trouble = t;
  else toast(t.text, { bad: true });
}

export const pagesOf = (doc: Doc): { file: number; page: number }[] =>
  doc.files.flatMap((f, file) => Array.from({ length: f.pages ?? 1 }, (_, i) => ({ file, page: i + 1 })));

/** One page as a picture, large enough to read. */
export async function pagePicture(s: Store, doc: Doc, file: number, page: number, width = 2600): Promise<Picture> {
  const f = doc.files[file];
  const blob = await s.backend.readFile(f.key);
  if (f.type !== 'application/pdf') return openPicture(blob);
  const { openPdf, drawPage } = await import('../files/pdf');
  const pdf = await openPdf(blob);
  try {
    return await drawPage(pdf, page, width);
  } finally {
    void pdf.loadingTask.destroy();
  }
}

/** Reads pages one after another and stores each as it's done, so stopping keeps what's finished. */
export async function readPages(claude: Claude | null, docId: ID, pages: { file: number; page: number }[]): Promise<void> {
  if (job || !pages.length) return;
  const s = store();
  const stop = new AbortController();
  let done = 0;
  const todo = [...pages];
  while (todo.length) {
    set({ docId, todo: [...todo], total: pages.length, since: Date.now(), via: claude ? 'claude' : 'ocr', stop });
    const { file, page } = todo.shift()!;
    const doc = s.state.tree.docs[docId];
    if (!doc) break;
    try {
      const picture = await pagePicture(s, doc, file, page);
      try {
        if (claude) {
          const reading = await readPage(claude, await forReading(picture, claude.pixels, Math.max(1, claude.pictures)), stop.signal);
          keep(s, docId, file, page, reading, 'claude');
        } else {
          const { readPrinted } = await import('../files/offlineOcr');
          const text = await readPrinted(picture, stop.signal);
          if (stop.signal.aborted) throw new ClaudeError('stopped');
          if (!text) throw new Error('No printed text was found on this page.');
          keepText(s, { docId, file, page, original: text, by: 'ocr' });
        }
        done++;
      } finally {
        closePicture(picture);
      }
    } catch (e) {
      const stopped = stop.signal.aborted || (e instanceof ClaudeError && e.kind === 'stopped');
      if (!stopped) tell({ docId, file, page, text: (e as Error).message });
      else if (done) toast(`Stopped after ${plural(done, 'page')}.`);
      break;
    }
  }
  set(undefined);
  const title = s.state.tree.docs[docId]?.title;
  if (done && title && store() === s && route().doc !== docId) {
    toast(`Finished reading "${title}".`, { action: { label: 'Open', run: () => go({ view: 'documents', doc: docId }) } });
  }
}

/** Has Claude translate and pick facts out of text that's already there. */
export async function workOnText(claude: Claude, docId: ID, file: number, page: number, text: string): Promise<void> {
  if (job) return;
  const s = store();
  const stop = new AbortController();
  set({ docId, todo: [{ file, page }], total: 1, since: Date.now(), via: 'claude', stop });
  try {
    keep(s, docId, file, page, await readText(claude, text, stop.signal), 'claude');
  } catch (e) {
    if (!stop.signal.aborted) tell({ docId, file, page, text: (e as Error).message });
  }
  set(undefined);
}

export function keepText(s: Store, t: Omit<PageText, 'id' | 'at'>): void {
  if (trouble?.docId === t.docId) trouble = undefined;
  s.edit('save a transcription', (d) => {
    const id = textId(t.docId, t.file, t.page);
    d.texts[id] = { ...t, id, at: nowIso() };
  });
}

/** Stores a reading. Details someone has already filled in stay as they are. */
function keep(s: Store, docId: ID, file: number, page: number, r: Reading, by: 'claude'): void {
  s.edit('save a transcription', (t: Tree) => {
    const doc = t.docs[docId];
    if (!doc) return;
    const id = textId(docId, file, page);
    t.texts[id] = {
      id, docId, file, page, original: r.original, by, at: nowIso(), ...(r.language && { language: r.language }), ...(r.script && { script: r.script }),
      ...(r.english && { english: r.english }), ...(r.doubts && { doubts: r.doubts }),
    };
    // A scan named IMG_2041 gets a real title. A title someone typed doesn't change.
    const fromFile = doc.files.some((f) => f.name.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').trim() === doc.title);
    if (r.title && fromFile) doc.title = r.title;
    // The kind was guessed from the same file name, and IMG_2041 only sounds like a photo.
    if (r.kind !== 'other' && (doc.kind === 'other' || fromFile)) doc.kind = r.kind;
    if (doc.kind === 'other') doc.kind = guessDocKind(doc.title);
    if (!doc.date && r.date) {
      const date = parseDate(r.date);
      if (date?.a) doc.date = date;
    }
    if (!doc.placeId && r.place) {
      const place = placeFor(t, r.place);
      if (place) doc.placeId = place;
    }
    const pageNote = pagesOf(doc).length > 1 ? pagesOf(doc).findIndex((x) => x.file === file && x.page === page) + 1 : 0;
    const found: Finding[] = r.findings.map((f) => ({ ...f, ...(pageNote && { page: pageNote }) }));
    // Reading a page again replaces its open suggestions, not the ones already dealt with.
    const old = (doc.findings ?? []).filter((f) => f.done || (f.page ?? 0) !== pageNote);
    const known = new Set(old.map((f) => `${f.person}|${f.type}|${f.date ?? ''}`));
    const all = [...old, ...found.filter((f) => !known.has(`${f.person}|${f.type}|${f.date ?? ''}`))];
    if (all.length) doc.findings = all;
    else delete doc.findings;
  });
}
