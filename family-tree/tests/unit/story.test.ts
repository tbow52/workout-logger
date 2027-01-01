import { describe, expect, it } from 'vitest';
import { makeBackup, openPackage, restoreFiles } from '../../src/files/backup';
import { emptyTree, type Saga, type Tree } from '../../src/model/types';
import { familyTree } from '../../src/sample/family';
import { mergePeople, removePerson } from '../../src/store/actions';
import { MemoryBackend } from '../../src/store/browserBackend';
import { SCENES } from '../../src/story/art/scenes';
import { restoreStory, sagaOf, storyNow } from '../../src/story/open';
import { beatAt, labelOf, minutesToRead, minutesToWatch, plainText, spansOf, stepsOf, wordsOf } from '../../src/story/plan';
import { threeGenerations } from './helpers';

const saga = (more: Partial<Saga> = {}): Saga => ({
  id: 's1', title: 'Over the water', added: '2026-01-05T12:00:00.000Z',
  parts: [
    { id: 'one', title: 'The boat', line: 2, road: [{ lat: 55.7, lon: 13.2, name: 'Lund' }, { lat: 46.8, lon: -92.1, name: 'Duluth' }], scenes: [{ art: 'harbor', when: 'the 1880s', where: 'Lund, Sweden', beats: [{ text: 'A *very* short one.' }, { text: 'word '.repeat(37) }] }], records: [{ text: 'Born 1920.', person: 'ff' }] },
    { id: 'two', title: 'The farm', scenes: [{ art: 'sky', beats: [{ text: 'The end.', show: 'chart' }] }] },
  ],
  ...more,
});
const withSaga = (s = saga()): Tree => ({ ...threeGenerations(), sagas: { [s.id]: s } });

describe('how a story plays', () => {
  it('opens every chapter with its title and gives longer passages longer', () => {
    const s = saga(), steps = stepsOf(s);
    expect(steps.map((x) => [x.part, x.scene, x.beat])).toEqual([[0, -1, 0], [0, 0, 0], [0, 0, 1], [1, -1, 0], [1, 0, 0]]);
    expect(steps[0].seconds).toBeGreaterThan(steps[3].seconds);
    expect(steps[1].seconds).toBe(3.6);
    expect(steps[2].seconds).toBeGreaterThan(10);
    expect(beatAt(s, steps[0])).toMatchObject({ part: { id: 'one' } });
    expect(beatAt(s, steps[0]).beat).toBeUndefined();
    expect(beatAt(s, steps[4]).beat?.show).toBe('chart');
    expect([minutesToWatch(s), minutesToRead(s)]).toEqual([1, 1]);
  });
  it('keeps italics through the words that come up one by one', () => {
    const text = 'He said *no thank you* and left.';
    expect(spansOf(text)).toEqual([{ text: 'He said ', em: false }, { text: 'no thank you', em: true }, { text: ' and left.', em: false }]);
    expect(wordsOf(text).map((w) => w.text).join('')).toBe(plainText(text));
    expect(wordsOf(text).filter((w) => w.em).map((w) => w.text)).toEqual(['no ', 'thank ', 'you']);
  });
  it('says where and when, and only breaks the line after a place', () => {
    const label = (where?: string, when?: string) => labelOf({ art: 'sky', beats: [], ...(where && { where }), ...(when && { when }) }).replaceAll('\u00a0', '_');
    expect(label('New York', 'May 1, 1900')).toBe('New_York, May_1,_1900');
    expect(label('Lund, Sweden', 'the 1880s')).toBe('Lund, Sweden, the_1880s');
    expect(label(undefined, 'the 1880s')).toBe('The_1880s');
    expect(labelOf(undefined)).toBe('');
  });
  it('tells the newest story there is, if it has any chapters', () => {
    expect(sagaOf(emptyTree())).toBeUndefined();
    const t = withSaga();
    t.sagas.s2 = saga({ id: 's2', added: '2026-02-01T12:00:00.000Z' });
    t.sagas.s3 = saga({ id: 's3', added: '2026-03-01T12:00:00.000Z', parts: [] });
    expect(sagaOf(t)?.id).toBe('s2');
  });
  it('stays where it was when a new version of the page arrives', () => {
    restoreStory(undefined);
    restoreStory({ show: 'no', how: 'watch', step: 3 });
    expect(storyNow()).toMatchObject({ show: 'no', step: 0 });
    restoreStory({ show: 'yes', how: 'read', step: 3 });
    expect(storyNow()).toMatchObject({ show: 'yes', how: 'read', step: 3 });
  });
});

describe('a story in the tree', () => {
  it('follows people who are joined, and survives one who is removed', () => {
    const t = withSaga();
    t.people.dup = { ...structuredClone(t.people.ff), id: 'dup' };
    mergePeople(t, 'ff', 'dup');
    expect(t.sagas.s1.parts[0].records![0].person).toBe('dup');
    removePerson(t, 'dup');
    expect(t.sagas.s1.parts).toHaveLength(2);
  });
  it('is part of a backup, and an older backup simply has none', async () => {
    const there = async (tree: Tree) => {
      const { blob } = await makeBackup(tree, new MemoryBackend(tree, {}), true, () => undefined);
      const found = await openPackage(new File([await blob.arrayBuffer()], 'backup.zip'));
      if (!('backup' in found)) throw new Error('not seen as a backup');
      return restoreFiles(found.backup, new MemoryBackend(emptyTree(), {}), () => undefined);
    };
    expect((await there(withSaga())).sagas).toEqual({ s1: saga() });
    const old = threeGenerations() as Partial<Tree>;
    delete old.sagas;
    expect((await there(old as Tree)).sagas).toEqual({});
  });
});

describe('the sample story', () => {
  const tree = familyTree(), story = sagaOf(tree)!;
  const beats = story.parts.flatMap((p) => p.scenes.flatMap((s) => s.beats));
  it('points only at people, records and pictures that exist', () => {
    for (const p of story.parts) {
      for (const r of p.records ?? []) {
        if (r.person) expect(tree.people[r.person], r.text).toBeDefined();
        if (r.doc) expect(tree.docs[r.doc], r.text).toBeDefined();
      }
      for (const s of p.scenes) expect(s.art === 'map' || s.art in SCENES, s.art).toBe(true);
      for (const h of p.history ?? []) expect(h.url).toMatch(/^https:\/\//);
    }
    for (const { scan } of beats) {
      if (!scan) continue;
      expect(tree.docs[scan.doc]).toBeDefined();
      const [x, y, w, h] = scan.box!;
      expect(Math.min(x, y, w, h)).toBeGreaterThan(0);
      expect(Math.max(x + w, y + h)).toBeLessThan(1);
    }
  });
  it('agrees with the family’s own dates', () => {
    const year = (id: string, type: string) => tree.people[id].events.find((e) => e.type === type)?.date?.a?.y;
    expect([year('a57', 'immigration'), year('a32', 'immigration')]).toEqual([1869, 1869]);
    expect(tree.families.f1.events[0].date?.a).toEqual({ y: 1985, m: 2, d: 11 });
    expect(tree.texts['docgunhild-0-1']?.original ?? Object.values(tree.texts).map((t) => t.original).join()).toContain('Jorden er flad og sort');
  });
  it('ends on the chart', () => expect(beats.at(-1)?.show).toBe('chart'));
});
