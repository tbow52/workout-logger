import { strFromU8, strToU8, unzip, Zip, ZipPassThrough, ZipDeflate, type Unzipped } from 'fflate';
import { exportGedcom } from '../gedcom/export';
import { emptyTree, TABLES, type DocFile, type Tree } from '../model/types';
import type { Backend } from '../store/backend';

/**
 * A backup is a zip anyone can open: `tree.json` with everything in the app, `family-tree.ged` for
 * other genealogy programs, and a `scans` folder with the originals.
 */
const FORMAT = 'family-tree-backup';

export interface Backup {
  tree: Tree;
  made?: string;
  /** Stored files by the key the tree uses for them. */
  files: Map<string, Blob>;
}

const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf' };
const typeOf = (name: string) => Object.entries(EXTENSION).find(([, e]) => name.toLowerCase().endsWith(`.${e}`))?.[0] ?? (/\.jpeg$/i.test(name) ? 'image/jpeg' : /\.tiff?$/i.test(name) ? 'image/tiff' : '');

export const filesOf = (tree: Tree): DocFile[] => Object.values(tree.docs).flatMap((d) => d.files);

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
  add('tree.json', strToU8(JSON.stringify({ format: FORMAT, version: 1, made: new Date().toISOString(), tree })), true);
  add('family-tree.ged', strToU8(exportGedcom(tree)), true);
  if (withScans) {
    const files = filesOf(tree);
    for (const [i, f] of files.entries()) {
      onProgress(i, files.length);
      for (const [folder, key] of [['scans', f.key], ['previews', f.thumb]] as const) {
        if (!key) continue;
        try {
          const blob = await backend.readFile(key);
          add(`${folder}/${key}.${EXTENSION[blob.type] ?? 'bin'}`, new Uint8Array(await blob.arrayBuffer()), false);
        } catch {
          if (folder === 'scans') lost.push(f.name);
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
    const data = JSON.parse(strFromU8(files[main])) as { made?: string };
    const out: Backup = { tree: checkTree(data), ...(data.made && { made: data.made }), files: new Map() };
    for (const n of names) {
      const key = n.match(/(?:scans|previews)\/([^/.]+)\./)?.[1];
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
