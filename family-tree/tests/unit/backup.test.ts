import { strFromU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { makeBackup, openPackage, restoreFiles, type Backup } from '../../src/files/backup';
import { importGedcom } from '../../src/gedcom/import';
import type { Doc, Tree } from '../../src/model/types';
import { emptyTree } from '../../src/model/types';
import { MemoryBackend } from '../../src/store/browserBackend';
import { threeGenerations } from './helpers';

const scan = (words: string, type = 'image/png') => new Blob([words], { type });
const doc = (tree: Tree, id: string, title: string, keys: string[], type = 'image/png'): Doc =>
  (tree.docs[id] = { id, title, kind: 'other', people: ['dad'], added: '2026-01-05T12:00:00.000Z', files: keys.map((key) => ({ key, thumb: `${key}t`, name: `IMG_${key}.png`, type, size: 3 })) });
const pack = async (tree: Tree, files: Record<string, Blob>, scans = true) => {
  const { blob, lost } = await makeBackup(tree, new MemoryBackend(tree, files), scans, () => undefined);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), lost };
};
const openZip = (bytes: Uint8Array) => openPackage(new File([bytes as Uint8Array<ArrayBuffer>], 'backup.zip'));
const reopen = async (bytes: Uint8Array): Promise<Backup> => {
  const found = await openZip(bytes);
  if (!('backup' in found)) throw new Error('not seen as a backup');
  return found.backup;
};
const scansIn = (bytes: Uint8Array) => Object.keys(unzipSync(bytes)).filter((n) => n.startsWith('scans/')).sort();

describe('backups', () => {
  it('names scans after their documents, whatever the title holds', async () => {
    const t = threeGenerations();
    doc(t, 'd1', 'Census: 1950 / Ohio?', ['a']);
    doc(t, 'd2', 'census 1950 ohio', ['b']);
    doc(t, 'd3', 'Döpelsebok…', ['c', 'd'], 'image/jpeg');
    doc(t, 'd4', '???', ['e'], 'application/pdf');
    const files = Object.fromEntries('abcde'.split('').map((k) => [k, scan(k)]));
    const { bytes, lost } = await pack(t, files);
    expect(lost).toEqual([]);
    expect(scansIn(bytes)).toEqual(['scans/Census 1950 Ohio.png', 'scans/Döpelsebok…, 1 of 2.jpg', 'scans/Döpelsebok…, 2 of 2.jpg', 'scans/Untitled.pdf', 'scans/census 1950 ohio (2).png']);
  });

  it('puts every scan back with its own document', async () => {
    const t = threeGenerations();
    doc(t, 'd1', 'Same title', ['a']);
    doc(t, 'd2', 'Same title', ['b']);
    const { bytes } = await pack(t, { a: scan('first'), at: scan('small first', 'image/jpeg'), b: scan('second') });
    const back = await reopen(bytes);
    expect(back.tree).toEqual(t);
    const other = new MemoryBackend(emptyTree());
    const next = await restoreFiles(back, other, () => undefined);
    const words = async (id: string) => (await other.readFile(next.docs[id].files[0].key)).text();
    expect([await words('d1'), await words('d2')]).toEqual(['first', 'second']);
    expect(await (await other.readFile(next.docs.d1.files[0].thumb!)).text()).toBe('small first');
    expect((await other.readFile(next.docs.d1.files[0].key)).type).toBe('image/png');
  });

  it('opens one that was unpacked and zipped again as a folder', async () => {
    const t = threeGenerations();
    doc(t, 'd1', 'Döpelsebok', ['a']);
    const { bytes } = await pack(t, { a: scan('first') });
    // Macs may write accented letters in two parts.
    const again = zipSync(Object.fromEntries(Object.entries(unzipSync(bytes)).map(([n, b]) => [`My backup/${n}`.normalize('NFD'), b])));
    expect(await (await reopen(again)).files.get('a')?.text()).toBe('first');
  });

  it('says which scans could not be read, and keeps the rest', async () => {
    const t = threeGenerations();
    doc(t, 'd1', 'Here', ['a']);
    doc(t, 'd2', 'Gone', ['b']);
    const { bytes, lost } = await pack(t, { a: scan('first') });
    expect(lost).toEqual(['IMG_b.png']);
    expect(scansIn(bytes)).toEqual(['scans/Here.png']);
  });

  it('holds a GEDCOM file that points at the scans beside it', async () => {
    const t = threeGenerations();
    doc(t, 'd1', 'Birth notice, 1921', ['a']);
    const files = { a: scan('first') };
    const ged = unzipSync((await pack(t, files)).bytes)['family-tree.ged'];
    expect(strFromU8(ged)).toContain('2 FILE scans/Birth notice, 1921.png\r\n');
    expect(Object.values(importGedcom(ged).tree.docs)[0].missing).toEqual(['Birth notice, 1921.png']);
    const alone = unzipSync((await pack(t, files, false)).bytes);
    expect(Object.keys(alone)).toEqual(['tree.json', 'family-tree.ged']);
    expect(strFromU8(alone['family-tree.ged'])).toContain('2 FILE IMG_a.png\r\n');
  });

  it('refuses what it did not make', async () => {
    await expect(openPackage(new File(['{"people": 1}'], 'x.json'))).rejects.toThrow("This isn't a backup made by this app.");
    await expect(openZip(new Uint8Array([1, 2, 3]))).rejects.toThrow('This zip file is damaged');
    await expect(openZip(zipSync({ 'notes.txt': new Uint8Array([65]) }))).rejects.toThrow('This zip holds neither a backup');
  });
});
