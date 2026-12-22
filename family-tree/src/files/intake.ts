import { useSyncExternalStore } from 'react';
import { toast } from '../app/ui';
import { guessDocKind } from '../model/events';
import { fold, givenNamesMatch, words } from '../model/names';
import { newId, nowIso, type Doc, type DocFile, type DocKind, type ID, type Tree } from '../model/types';
import { StoreError } from '../store/backend';
import { store } from '../store/store';
import { closePicture, openPicture, shrink, sizeOf, toJpeg, type Picture } from './images';

export interface AddOptions {
  people?: ID[];
  kind?: DocKind;
  title?: string;
  /** Use the picture as this person's portrait. */
  portraitOf?: ID;
  /** Add to a document that already exists, as further pages. */
  into?: ID;
}

interface Progress {
  done: number;
  total: number;
  name: string;
}
let progress: Progress | undefined;
const listeners = new Set<() => void>();
const report = (p: Progress | undefined) => {
  progress = p;
  listeners.forEach((fn) => fn());
};
export const useIntake = (): Progress | undefined => useSyncExternalStore((fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
}, () => progress);

const extension = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
export const isScan = (f: File): boolean => f.type.startsWith('image/') || f.type === 'application/pdf'
  || ['pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'tif', 'tiff', 'heic', 'heif', 'bmp', 'avif'].includes(extension(f.name));

/** Formats every browser shows and the page's storage accepts. Others are saved as JPEG. */
const KEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const LARGEST = 32 * 1024 * 1024;

/** Stores scans and makes a document for each. Returns the documents, new or added to. */
export async function addFiles(files: File[], options: AddOptions = {}): Promise<ID[]> {
  const scans = files.filter(isScan);
  const other = files.length - scans.length;
  if (other) toast(`${other === 1 ? 'One file was' : `${other} files were`} skipped. Documents can be pictures, PDFs or TIFFs.`, { bad: true });
  const out: ID[] = [];
  let failed = '';
  for (const [i, file] of scans.entries()) {
    report({ done: i, total: scans.length, name: file.name });
    try {
      const stored = await storeFile(file);
      out.push(place(stored, file.name, options));
    } catch (e) {
      failed = e instanceof StoreError || e instanceof ReadError ? e.message : "it couldn't be opened";
      toast(`${file.name}: ${failed}`, { bad: true });
      if (e instanceof StoreError && (e.kind === 'full' || e.kind === 'readonly')) break;
    }
  }
  report(undefined);
  return [...new Set(out)];
}

class ReadError extends Error {}

async function storeFile(file: File): Promise<DocFile[]> {
  const { backend } = store();
  const ext = extension(file.name);
  const thumb = async (p: Picture) => backend.putFile(await shrink(p, 560, 0.8));

  if (file.type === 'application/pdf' || ext === 'pdf') {
    if (file.size > LARGEST) throw new ReadError('this PDF is over 32 MB. Split it and add the parts.');
    const { openPdf, drawPage } = await import('./pdf');
    const doc = await openPdf(file).catch((e: Error) => {
      throw new ReadError(/password/i.test(e.message) ? 'this PDF has a password. Save a copy without one.' : 'this PDF is damaged and could not be opened.');
    });
    const cover = await drawPage(doc, 1, 900);
    const [w, h, pages] = [cover.width, cover.height, doc.numPages];
    const small = await thumb(cover);
    void doc.loadingTask.destroy();
    return [{ key: await backend.putFile(new Blob([file], { type: 'application/pdf' })), thumb: small, name: file.name, type: 'application/pdf', size: file.size, w, h, pages }];
  }

  if (file.type === 'image/tiff' || ext === 'tif' || ext === 'tiff') {
    const { openTiff } = await import('./tiff');
    const pages = await openTiff(file).catch(() => []);
    if (!pages.length) throw new ReadError("this TIFF uses a format I can't open. Save it as JPEG or PNG and add that.");
    const out: DocFile[] = [];
    for (const [n, page] of pages.entries()) {
      const blob = await toJpeg(page, 1, undefined, 0.92);
      out.push({ key: await backend.putFile(blob), thumb: await thumb(page), name: pages.length > 1 ? `${file.name}, page ${n + 1}` : file.name, type: 'image/jpeg', size: blob.size, w: page.width, h: page.height });
    }
    return out;
  }

  const picture = await openPicture(file).catch(() => {
    throw new ReadError(/hei[cf]/.test(ext + file.type) ? "this browser can't open HEIC photos. Safari can, or save it as JPEG." : "this picture is damaged or in a format this browser can't open.");
  });
  const { w, h } = sizeOf(picture);
  let blob: Blob = file;
  if (!KEPT.includes(file.type) || file.size > LARGEST) blob = await toJpeg(picture, Math.min(1, Math.sqrt(16e6 / (w * h))), undefined, 0.92);
  const small = await thumb(picture);
  closePicture(picture);
  return [{ key: await backend.putFile(blob), thumb: small, name: file.name, type: blob.type, size: blob.size, w, h }];
}

/** Puts stored files on the right document: one named in a GEDCOM, one that was asked for, or a new one. */
function place(files: DocFile[], name: string, o: AddOptions): ID {
  const { tree } = store().state;
  const expected = Object.values(tree.docs).find((d) => d.missing?.some((m) => fold(m) === fold(name)));
  const into = o.into ?? expected?.id;
  const id = into ?? newId('d');
  store().edit(into ? 'add pages' : 'add a document', (t) => {
    const old = t.docs[id];
    if (old) {
      old.files.push(...files);
      if (old.missing) {
        old.missing = old.missing.filter((m) => fold(m) !== fold(name));
        if (!old.missing.length) delete old.missing;
      }
    } else {
      const title = o.title ?? titleFrom(name);
      const doc: Doc = { id, title, kind: o.kind ?? guessDocKind(name), files, people: o.people ?? peopleIn(t, name), added: nowIso() };
      t.docs[id] = doc;
    }
    if (o.portraitOf && t.people[o.portraitOf]) t.people[o.portraitOf].portrait = id;
  });
  return id;
}

const titleFrom = (name: string): string =>
  name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled scan';

/** Links a file to whoever its name mentions, when the name fits exactly one person. */
export function peopleIn(tree: Tree, name: string): ID[] {
  const said = words(name.replace(/\.[a-z0-9]{2,5}$/i, ''));
  if (said.length < 2) return [];
  const hits = Object.values(tree.people).filter((p) => p.names.some((n) => {
    const given = words(n.given ?? '')[0], surname = words(n.surname ?? '');
    return given && surname.length > 0 && surname.every((s) => said.includes(s)) && said.some((s) => s.length > 1 && givenNamesMatch(s, given));
  }));
  return hits.length === 1 ? [hits[0].id] : [];
}
