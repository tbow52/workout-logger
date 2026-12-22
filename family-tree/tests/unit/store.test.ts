import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { addPerson, linkChild, linkParent, linkPartner, mergePeople, removeDoc, removePerson, unlink, wouldLoop } from '../../src/store/actions';
import { BrowserBackend } from '../../src/store/browserBackend';
import { mergePatch, withoutNulls } from '../../src/store/changes';
import { PageBackend } from '../../src/store/pageBackend';
import { Store } from '../../src/store/store';
import { childrenOf, parentsOf, partnersOf, siblingsOf } from '../../src/model/kinship';
import { emptyTree, type Tree } from '../../src/model/types';
import { makeFakeClaude, type Fake } from '../fakeClaude.js';
import { person, threeGenerations } from './helpers';

const settle = (ms = 15) => new Promise((r) => setTimeout(r, ms));
async function device(fake: Fake): Promise<Store> {
  const s = new Store(new PageBackend(fake.db, await fake.claude.use('assets'), true));
  while (s.state.phase === 'loading') await settle(2);
  return s;
}
const save = async (s: Store) => {
  await s.flush();
  await settle();
};

describe('the page database', () => {
  it('stores a tree and reads it back on another device', async () => {
    const fake = makeFakeClaude();
    const a = await device(fake);
    a.commit('add family', threeGenerations());
    await save(a);
    expect(a.state.save).toBe('saved');
    const b = await device(fake);
    expect(Object.keys(b.state.tree.people).sort()).toEqual(Object.keys(threeGenerations().people).sort());
    expect(b.state.tree.meta.tree.rootId).toBe('me');
    expect(parentsOf(b.state.tree, 'mom').father).toMatchObject({ id: 'mf', unsure: true });
  });

  it('lets two devices edit different parts of the same person at once', async () => {
    const fake = makeFakeClaude();
    const a = await device(fake);
    a.commit('seed', threeGenerations());
    await save(a);
    const b = await device(fake);
    a.edit('note', (t) => void (t.people.dad.notes = [{ id: 'n', text: 'Played cello', at: '' }]));
    b.edit('sex', (t) => void (t.people.dad.living = 'yes'));
    await Promise.all([save(a), save(b)]);
    for (const s of [a, b]) expect(s.state.tree.people.dad).toMatchObject({ living: 'yes', notes: [{ text: 'Played cello' }] });
  });

  it('really removes fields and rows, though the database only merges', async () => {
    const fake = makeFakeClaude();
    const a = await device(fake);
    const t = threeGenerations();
    t.docs.d = { id: 'd', title: 'Letter', kind: 'letter', files: [], people: [], added: '', date: { q: 'about', a: { y: 1850, m: 2 } } };
    a.commit('seed', t);
    await save(a);
    a.edit('date', (x) => void (x.docs.d.date = { a: { y: 1851 } }));
    a.edit('remove', (x) => removePerson(x, 'mf'));
    await save(a);
    const b = await device(fake);
    expect(b.state.tree.docs.d.date).toEqual({ a: { y: 1851 } });
    expect(b.state.tree.people.mf).toBeUndefined();
    expect(parentsOf(b.state.tree, 'mom').father).toBeUndefined();
  });

  it('packs thousands of people into a few documents, none too large', async () => {
    const fake = makeFakeClaude();
    const a = await device(fake);
    const t = emptyTree();
    for (let i = 0; i < 4000; i++) person(t, `p${i}`, `Someone Number${i}/Surname${i % 90}`, 'F', { birth: '12 MAR 1845', death: 'ABT 1900' });
    a.commit('import', t);
    await save(a);
    expect(a.state.save).toBe('saved');
    expect(fake.store.size).toBeLessThan(20);
    expect(fake.log.biggest).toBeLessThan(230_000);
    expect(Object.keys((await device(fake)).state.tree.people)).toHaveLength(4000);
  });

  it('moves a person who outgrows their document without losing anyone', async () => {
    const fake = makeFakeClaude();
    const a = await device(fake);
    const t = emptyTree();
    for (let i = 0; i < 3; i++) person(t, `p${i}`, `P${i}/X`);
    a.commit('seed', t);
    await save(a);
    for (let i = 0; i < 3; i++) {
      a.edit('write', (x) => void (x.people[`p${i}`].notes = [{ id: 'n', text: 'y'.repeat(100_000), at: '' }]));
      await save(a);
    }
    expect(a.state.save).toBe('saved');
    expect(fake.log.biggest).toBeLessThan(230_000);
    const b = await device(fake);
    expect(Object.values(b.state.tree.people).map((p) => p.notes?.[0].text.length)).toEqual([100_000, 100_000, 100_000]);
  });

  it('keeps edits while the connection is down and says so', async () => {
    const fake = makeFakeClaude();
    const a = await device(fake);
    a.commit('seed', threeGenerations());
    await save(a);
    fake.log.fail = 'quota_exceeded';
    a.edit('living', (t) => void (t.people.dad.living = 'no'));
    await save(a);
    expect(a.state.save).toBe('full');
    expect(a.state.tree.people.dad.living).toBe('no');
    fake.log.fail = null;
    await save(a);
    expect(a.state.save).toBe('saved');
    expect((await device(fake)).state.tree.people.dad.living).toBe('no');
  });
});

describe('undo', () => {
  it('goes back and forward, on every device', async () => {
    const fake = makeFakeClaude();
    const a = await device(fake);
    a.commit('seed', threeGenerations());
    await save(a);
    a.edit('delete Peter', (t) => removePerson(t, 'dad'));
    await save(a);
    expect((await device(fake)).state.tree.people.dad).toBeUndefined();
    expect(a.undo()).toEqual({ label: 'delete Peter', skipped: 0 });
    await save(a);
    const b = await device(fake);
    expect(parentsOf(b.state.tree, 'me').father?.id).toBe('dad');
    expect(partnersOf(b.state.tree, 'mom').map((p) => p.id)).toEqual(['dad']);
    a.redo();
    expect(a.state.tree.people.dad).toBeUndefined();
  });
  it("doesn't overwrite what someone else changed since", async () => {
    const fake = makeFakeClaude();
    const a = await device(fake);
    a.commit('seed', threeGenerations());
    await save(a);
    const b = await device(fake);
    a.edit('living', (t) => void (t.people.dad.living = 'no'));
    await save(a);
    b.edit('name', (t) => void (t.people.dad.names[0].given = 'Petrus'));
    await save(b);
    // A different field: only mine goes back.
    expect(a.undo()).toEqual({ label: 'living', skipped: 0 });
    expect(a.state.tree.people.dad).toMatchObject({ names: [{ given: 'Petrus' }] });
    expect(a.state.tree.people.dad.living).toBeUndefined();
    await save(a);
    // The same field: theirs stays.
    a.edit('living', (t) => void (t.people.dad.living = 'no'));
    await save(a);
    b.edit('living', (t) => void (t.people.dad.living = 'yes'));
    await save(b);
    expect(a.undo()).toEqual({ label: 'living', skipped: 1 });
    expect(a.state.tree.people.dad.living).toBe('yes');
  });
  it('survives an edit that crosses with a delete', async () => {
    const fake = makeFakeClaude();
    const a = await device(fake);
    a.commit('seed', threeGenerations());
    await save(a);
    const b = await device(fake);
    a.edit('delete', (t) => removePerson(t, 'dad'));
    b.edit('living', (t) => void (t.people.dad.living = 'no'));
    await Promise.all([save(a), save(b)]);
    const c = await device(fake);
    expect(Object.values(c.state.tree.people).every((p) => Array.isArray(p.names) && Array.isArray(p.events))).toBe(true);
  });
});

it('keeps the tree and scans in the browser when there is no page database', async () => {
  const a = new Store(await BrowserBackend.open('t1'));
  await settle();
  a.commit('seed', threeGenerations());
  await save(a);
  const key = await a.backend.putFile(new Blob(['scan'], { type: 'image/png' }));
  const b = new Store(await BrowserBackend.open('t1'));
  await settle();
  expect(Object.keys(b.state.tree.people)).toHaveLength(7);
  const file = await b.backend.readFile(key);
  expect([file.type, await file.text()]).toEqual(['image/png', 'scan']);
});

it('builds merges that turn one version into the other', () => {
  const a = { x: 1, gone: 'y', deep: { q: 'about', p: { y: 1, m: 2 } }, list: [1, 2] };
  const b = { x: 1, deep: { p: { y: 3 } }, list: [2], fresh: { k: 1 } };
  expect(mergePatch(a, b)).toEqual({ gone: null, deep: { q: null, p: { y: 3, m: null } }, list: [2], fresh: { k: 1 } });
  expect(withoutNulls({ a: null, b: { c: null, d: [{ e: null, f: 1 }] } })).toEqual({ b: { d: [{ f: 1 }] } });
});

describe('family links', () => {
  const edit = (t: Tree, fn: (t: Tree) => void) => {
    const c = structuredClone(t);
    fn(c);
    return c;
  };
  it('puts a second parent into the same family as the first', () => {
    let t = emptyTree();
    let kid = '', dad = '', mom = '';
    t = edit(t, (x) => {
      kid = addPerson(x, { name: { given: 'Kid' } });
      dad = addPerson(x, { name: { given: 'Dad' }, sex: 'M' });
      mom = addPerson(x, { name: { given: 'Mom' }, sex: 'F' });
      linkParent(x, kid, mom);
      linkParent(x, kid, dad, { unsure: true });
    });
    expect(Object.keys(t.families)).toHaveLength(1);
    expect(parentsOf(t, kid)).toMatchObject({ father: { id: dad, unsure: true }, mother: { id: mom, unsure: false } });
  });
  it('keeps half siblings apart when only one child gets a new parent', () => {
    let t = threeGenerations();
    t = edit(t, (x) => {
      person(x, 'solo', 'Solo/P', 'F');
      person(x, 'k1', 'K1/P');
      person(x, 'k2', 'K2/P');
      person(x, 'other', 'Other/Q', 'M');
      linkChild(x, 'solo', 'k1');
      linkChild(x, 'solo', 'k2');
      linkParent(x, 'k1', 'other');
    });
    expect(childrenOf(t, 'other')).toEqual(['k1']);
    expect(childrenOf(t, 'solo').sort()).toEqual(['k1', 'k2']);
    expect(siblingsOf(t, 'k1')).toEqual([{ id: 'k2', half: true }]);
  });
  it('unlinks one parent and keeps the other', () => {
    const t = edit(threeGenerations(), (x) => unlink(x, 'mom', 'mf', 'parent'));
    expect(parentsOf(t, 'mom')).toMatchObject({ mother: { id: 'mm' } });
    expect(parentsOf(t, 'mom').father).toBeUndefined();
  });
  it('merges duplicates with their links, facts and documents', () => {
    const t = edit(threeGenerations(), (x) => {
      person(x, 'dup', 'Lawrence/Hale', 'M', { burial: '1991' });
      linkPartner(x, 'dup', 'fm');
      x.docs.d = { id: 'd', title: 'Will', kind: 'will', files: [], people: ['dup'], added: '' };
      mergePeople(x, 'dup', 'ff');
    });
    expect(t.people.dup).toBeUndefined();
    expect(t.people.ff.names).toHaveLength(2);
    expect(t.people.ff.events.map((e) => e.type)).toEqual(['birth', 'death', 'burial']);
    expect(t.docs.d.people).toEqual(['ff']);
    expect(Object.values(t.families).filter((f) => f.partners.includes('ff'))).toHaveLength(1);
  });
  it('removes a document from every fact that cited it', () => {
    const t = edit(threeGenerations(), (x) => {
      x.docs.d = { id: 'd', title: 'Will', kind: 'will', files: [], people: ['dad'], added: '' };
      x.people.dad.events[0].cites = [{ docId: 'd' }];
      x.people.dad.portrait = 'd';
      removeDoc(x, 'd');
    });
    expect(JSON.stringify(t)).not.toContain('"d"');
  });
  it('notices when a link would make someone their own ancestor', () => {
    const t = threeGenerations();
    expect(wouldLoop(t, 'ff', 'me')).toBe(true);
    expect(wouldLoop(t, 'me', 'ff')).toBe(false);
  });
});
