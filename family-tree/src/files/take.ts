import { useSyncExternalStore } from 'react';
import { go } from '../app/route';
import { openSheet, toast } from '../app/ui';
import type { ImportReport } from '../gedcom/import';
import { DOC_KINDS } from '../model/events';
import type { Tree } from '../model/types';
import { store } from '../store/store';
import { plural } from '../ui/kit';
import { addFiles, isScan } from './intake';
import type { Backup } from './backup';

export const SCANS = 'image/*,application/pdf,.pdf,.tif,.tiff,.heic,.heif';

/** Opens the device's file picker. Call it straight from a click. */
export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept, multiple, hidden: true });
    const done = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done([...(input.files ?? [])]));
    input.addEventListener('cancel', () => done([]));
    // Safari only reports back when the box is part of the page.
    document.body.append(input);
    input.click();
  });
}

export interface PendingImport {
  name: string;
  tree: Tree;
  report: ImportReport;
  /** Scans that came in the same package. */
  scans: File[];
}
interface Pending {
  gedcom?: PendingImport;
  backup?: { name: string; data: Backup };
  busy?: string;
  problem?: string;
}
let pending: Pending = {};
const listeners = new Set<() => void>();
export const setPending = (next: Pending): void => {
  pending = next;
  listeners.forEach((fn) => fn());
};
export const usePending = (): Pending => useSyncExternalStore((fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
}, () => pending);

const isGedcom = (f: File) => /\.(ged|gedcom)$/i.test(f.name);
const isPackage = (f: File) => /\.(zip|gdz|json)$/i.test(f.name);

/** Works out what each file is: a family tree, a backup or a scan. Dropping and picking both end here. */
export async function takeFiles(files: File[]): Promise<void> {
  if (!files.length) return;
  if (!store().backend.canEdit) return void toast("You can look at this tree but not add to it.", { bad: true });
  const tree = files.find((f) => isGedcom(f) || isPackage(f));
  const scans = files.filter(isScan);
  if (tree) return readTree(tree, scans);
  if (!scans.length) return void toast('That kind of file has no place here. Add pictures, PDFs, TIFFs, GEDCOM files or a backup.', { bad: true });
  if (!Object.keys(store().state.tree.people).length) return void toast('Start the tree with a person first, then add documents.', { bad: true });
  if (!store().backend.canUpload) return void toast("Files can't be stored on this page. Facts and stories still can.", { bad: true });
  const added = await addFiles(scans);
  if (!added.length) return;
  const { docs } = store().state.tree;
  if (added.length === 1) {
    go({ view: 'documents', doc: added[0] });
    toast(`Added "${docs[added[0]]?.title}" as ${DOC_KINDS[docs[added[0]]?.kind ?? 'other'].toLowerCase()}.`);
  } else {
    go({ view: 'documents', doc: undefined });
    toast(`Added ${plural(added.length, 'document')}.`);
  }
}

async function readTree(file: File, scans: File[]): Promise<void> {
  const packed = isPackage(file);
  openSheet({ type: packed && !/\.gdz$/i.test(file.name) ? 'restore' : 'gedcom' });
  setPending({ busy: `Reading ${file.name}…` });
  // Lets the message appear before a large file keeps the page busy.
  await new Promise((r) => setTimeout(r, 40));
  try {
    if (packed) {
      const { openPackage } = await import('./backup');
      const found = await openPackage(file);
      if ('backup' in found) {
        openSheet({ type: 'restore' });
        setPending({ backup: { name: file.name, data: found.backup } });
        return;
      }
      openSheet({ type: 'gedcom' });
      await readGedcom(file.name, found.gedcom, [...found.scans, ...scans]);
      return;
    }
    await readGedcom(file.name, new Uint8Array(await file.arrayBuffer()), scans);
  } catch (e) {
    setPending({ problem: (e as Error).message });
  }
}

async function readGedcom(name: string, bytes: Uint8Array, scans: File[]) {
  const { importGedcom } = await import('../gedcom/import');
  const { tree, report } = importGedcom(bytes);
  setPending({ gedcom: { name, tree, report, scans } });
}
