import { strFromU8, strToU8, unzip, Zip, ZipPassThrough, ZipDeflate, type Unzipped } from 'fflate';
import { exportGedcom } from '../gedcom/export';
import { emptyTree, TABLES, type DocFile, type Tree } from '../model/types';
import type { Backend } from '../store/backend';

/**
 * A backup is a zip anyone can open: `tree.json` with everything in the app, `family-tree.ged` for
 * other genealogy programs, and a `scans` folder with the originals, named after their documents.
 * `tree.json` also says which stored file each scan is.
 */
const FORMAT = 'family-tree-backup';
interface Contents {
  format: string;
  version: number;
  made: string;
  tree: Tree;
  scans?: Record<string, string>;
}

export interface Backup {
  tree: Tree;
  made?: string;
  /** Stored files by the key the tree uses for them. */
  files: Map<string, Blob>;
}

const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf' };
const typeOf = (name: string) => Object.entries(EXTENSION).find(([, e]) => name.toLowerCase().endsWith(`.${e}`))?.[0] ?? (/\.jpeg$/i.test(name) ? 'image/jpeg' : /\.tiff?$/i.test(name) ? 'image/tiff' : '');

export const filesOf = (tree: Tree): DocFile[] => Object.values(tree.docs).flatMap((d) => d.files);

/** Where each scan goes in the zip, by its key: names a person can read, and every system accepts. */
function scanPaths(tree: Tree): Map<string, string> {
  const out = new Map<string, string>(), taken = new Set<string>();
  for (const d of Object.values(tree.docs)) {
    d.files.forEach((f, i) => {
      if (out.has(f.key)) return;
      const title = d.title.normalize('NFC').replace(/[\\/:*?"<>|\p{C}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '') || 'Untitled';
      const name = d.files.length > 1 ? `${title}, ${i + 1} of ${d.files.length}` : title;
      let path = '', n = 1;
      do path = `scans/${name}${n > 1 ? ` (${n})` : ''}.${EXTENSION[f.type] ?? 'bin'}`;
      while (taken.has(path.toLowerCase()) && ++n);
      taken.add(path.toLowerCase());
      out.set(f.key, path);
    });
  }
  return out;
}

export async function makeBackup(tree: Tree, backend: Backend, withScans: boolean, onProgress: (done: number, total: number) => void): Promise<{ blob: Blob; lost: string[] }> {
  const parts: BlobPart[] = [];
  const lost: string[] = [];
  let failed: Error | undefined;
  const zip = new Zip((err, chunk) => {
    if (err) failed = err;
    else parts.push(chunk as Uint8Array<ArrayBuffer>);
  });
  const add = (name: string, bytes: Uint8Array, squeeze: boolean) => {
    const entry = squeeze ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name);
    zip.add(entry);
    entry.push(bytes, true);
  };
  const paths = withScans ? scanPaths(tree) : undefined;
  const contents: Contents = { format: FORMAT, version: 1, made: new Date().toISOString(), tree, ...(paths && { scans: Object.fromEntries([...paths].map(([key, path]) => [path, key])) }) };
  add('tree.json', strToU8(JSON.stringify(contents)), true);
  add('family-tree.ged', strToU8(exportGedcom(tree, paths)), true);
  if (paths) {
    const files = filesOf(tree);
    for (const [i, f] of files.entries()) {
      onProgress(i, files.length);
      for (const [path, key] of [[paths.get(f.key)!, f.key], [`previews/${f.thumb}.jpg`, f.thumb]] as const) {
        if (!key) continue;
        try {
          add(path, new Uint8Array(await (await backend.readFile(key)).arrayBuffer()), false);
        } catch {
          if (key === f.key) lost.push(f.name);
        }
      }
    }
  }
  zip.end();
  if (failed) throw failed;
  return { blob: new Blob(parts, { type: 'application/zip' }), lost };
}

/** Accepts only what this app wrote, table by table, so a damaged file can't half replace a tree. */
export function checkTree(x: unknown): Tree {
  const wrapped = x as { format?: string; tree?: unknown };
  const t = (wrapped?.format === FORMAT ? wrapped.tree : x) as Record<string, unknown> | undefined;
  if (!t || typeof t !== 'object' || !t.people || !t.families || !t.meta) throw new Error("This isn't a backup made by this app.");
  const out = emptyTree() as unknown as Record<string, unknown>;
  for (const table of TABLES) if (t[table] && typeof t[table] === 'object') out[table] = t[table];
  return out as unknown as Tree;
}

const unpack = (bytes: Uint8Array): Promise<Unzipped> => new Promise((ok, bad) => unzip(bytes, (e, files) => (e ? bad(new Error('This zip file is damaged and could not be opened.')) : ok(files))));

/** Opens a backup, or a zip that holds a GEDCOM file and its pictures. */
export async function openPackage(file: File): Promise<{ backup: Backup } | { gedcom: Uint8Array; scans: File[] }> {
  if (/\.json$/i.test(file.name)) {
    try {
      return { backup: { tree: checkTree(JSON.parse(await file.text())), files: new Map() } };
    } catch (e) {
      throw e instanceof SyntaxError ? new Error("This isn't a backup made by this app.") : e;
    }
  }
  const files = await unpack(new Uint8Array(await file.arrayBuffer()));
  const names = Object.keys(files).filter((n) => !n.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(n));
  const main = names.find((n) => /(^|\/)tree\.json$/.test(n));
  if (main) {
    const data = JSON.parse(strFromU8(files[main])) as Partial<Contents>;
    const out: Backup = { tree: checkTree(data), ...(data.made && { made: data.made }), files: new Map() };
    // Someone may have unpacked it and zipped the folder again, which adds a folder to every name.
    const folder = main.slice(0, -'tree.json'.length);
    const keys = new Map(Object.entries(data.scans ?? {}).map(([path, key]) => [path.normalize('NFC'), key]));
    for (const n of names) {
      const path = n.slice(folder.length).normalize('NFC');
      const key = keys.get(path) ?? path.match(/^(?:scans|previews)\/([^/.]+)\.\w+$/)?.[1];
      if (key) out.files.set(key, new Blob([files[n] as Uint8Array<ArrayBuffer>], { type: typeOf(n) }));
    }
    return { backup: out };
  }
  const ged = names.find((n) => /\.ged(com)?$/i.test(n));
  if (!ged) throw new Error('This zip holds neither a backup from this app nor a GEDCOM file.');
  const scans = names.filter((n) => typeOf(n)).map((n) => new File([files[n] as Uint8Array<ArrayBuffer>], n.split('/').at(-1)!, { type: typeOf(n) }));
  return { gedcom: files[ged], scans };
}

/** Puts a backup's scans into storage and returns its tree pointing at them. */
export async function restoreFiles({ tree, files }: Backup, backend: Backend, onProgress: (done: number, total: number) => void): Promise<Tree> {
  if (!files.size || !backend.canUpload) return tree;
  const moved = new Map<string, string>();
  const wanted = filesOf(tree).flatMap((f) => [f.key, f.thumb]).filter((k): k is string => !!k && files.has(k));
  for (const [i, key] of wanted.entries()) {
    onProgress(i, wanted.length);
    // Restoring into the tree it came from: the scan is already there.
    const there = await backend.readFile(key).then(() => true, () => false);
    if (!there) moved.set(key, await backend.putFile(files.get(key)!));
  }
  if (!moved.size) return tree;
  const docs = Object.fromEntries(Object.entries(tree.docs).map(([id, d]) => [id, {
    ...d, files: d.files.map((f) => ({ ...f, key: moved.get(f.key) ?? f.key, ...(f.thumb && { thumb: moved.get(f.thumb) ?? f.thumb }) })),
  }]));
  return { ...tree, docs };
}
