/**
 * Uses the built app the way a person would, on a phone and on a computer, with stand-ins for the
 * private page's database, file storage and Claude.
 *
 *   npm run build:page && npm run test:browser              everything
 *   npm run test:browser -- scan gedcom                     only checks with one of these words in the name
 *   SHOTS=/some/folder npm run test:browser                 also keeps a picture at the end of each check
 *
 * Needs Playwright and Chromium (`npm install --no-save playwright && npx playwright install chromium`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { familyWithStory, makePdf, makeTiff, reading, smallFamily } from './family.mjs';
import { profile, run, start, until } from './harness.mjs';

const started = await start('dist-page');
const { base, browser } = started;
const fake = readFileSync(new URL('../fakeClaude.js', import.meta.url), 'utf8').replace(/export function/g, 'function');

const PHONE = { w: 390, h: 844 }, COMPUTER = { w: 1440, h: 900 };
/** Opens the app in a fresh browser profile. */
async function open({ hash = '#tree', docs = smallFamily(), answers, services = true, w, h, theme, ...options } = {}) {
  const a = await profile(browser, { w, h, theme });
  const { page } = a;
  await page.addInitScript(services
    ? `${fake}; window.__fake = makeFakeClaude({...${JSON.stringify({ docs, ...options })}, answers: ${answers ?? 'undefined'}}); window.claude = window.__fake.claude;`
    : 'window.claude = { use: async () => null };');
  await page.route('**/_blob/**', async (route) => {
    const file = await page.evaluate(async (id) => {
      const blob = window.__fake.files.get(id);
      return blob && { type: blob.type, body: await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(blob); }) };
    }, route.request().url().split('/_blob/')[1]);
    return file ? route.fulfill({ status: 200, contentType: file.type, body: Buffer.from(file.body, 'base64') }) : route.fulfill({ status: 404 });
  });
  await page.goto(base + hash);
  return {
    ...a,
    /** The tree as the database holds it. */
    tree: () => page.evaluate(() => {
      const out = { people: {}, families: {}, docs: {}, texts: {}, stories: {}, questions: {}, places: {}, narratives: {}, sagas: {} };
      for (const [path, snap] of window.__fake.store) {
        const table = path.split('/')[0];
        for (const [id, row] of Object.entries(snap.data().items ?? {})) if (row) (out[table] ??= {})[id] = row;
      }
      return out;
    }),
    log: () => page.evaluate(() => ({ writes: window.__fake.log.sets + window.__fake.log.updates, saved: window.__fake.log.saved.map((s) => s.filename), samples: window.__fake.log.samples })),
  };
}
/** Walks the app and finds nothing that adds, edits or asks for facts. */
async function onlyLooks(a) {
  await a.button(/About this tree/).waitFor();
  assert.equal(await a.page.getByText(/Fill in what you know|open question/).count(), 0);
  await a.page.waitForTimeout(600);
  assert.equal(await a.page.getByRole('button', { name: 'Add', exact: true }).count(), 0);
  await a.button('More').click();
  assert.equal(await a.page.getByText(/Back up or export|Rename this tree|sample family/).count(), 0);
  await a.page.keyboard.press('Escape');
  for (const view of ['Documents', 'Timeline', 'Map', 'People']) {
    await a.tab(view);
    await a.page.waitForTimeout(250);
    assert.equal(await a.page.getByRole('button', { name: /^(Add|Edit|Remove|Rename|Place it)/ }).count(), 0, view);
  }
  await a.tab('People');
  await a.page.getByRole('link', { name: /Dora Ellery/ }).click();
  await a.page.getByRole('heading', { name: 'Dora Ellery' }).waitFor();
  assert.equal(await a.page.locator('.chip.add, [aria-label^="Edit"]').count(), 0);
  for (const tab of ['stories', 'sources', 'notes']) {
    await a.page.locator(`#tab-${tab}`).click();
    assert.equal(await a.page.locator('#tab-body .btn, #tab-body textarea').count(), 0, tab);
  }
  assert.equal((await a.log()).writes, 0);
  return a;
}
const png = async () => {
  const page = await browser.newPage({ viewport: { width: 700, height: 460 } });
  await page.setContent(`<body style="font:24px serif;padding:40px;background:#f1e8d2"><p>${reading.original.replace(/\n/g, '<br>')}</p>`);
  const out = await page.screenshot();
  await page.close();
  return out;
};
const picture = await png();
const scan = (name) => ({ name, mimeType: 'image/png', buffer: picture });
const listOf = (table) => Object.values(table);

const checks = {
  'phone: fills in facts one person at a time': async (t = PHONE) => {
    const a = await open(t);
    await a.button(/Fill in what you know/).click();
    await a.dialog.getByLabel('Born').fill('12 march 1985');
    await a.dialog.getByLabel('Birthplace').pressSequentially('Decorah', { delay: 20 });
    await a.dialog.getByRole('option', { name: /Decorah.*Iowa/ }).first().click();
    await a.button('Save and next', a.dialog).click();
    await a.dialog.getByText('2 of 7').waitFor();
    const tree = await until(async () => { const x = await a.tree(); return x.people.jamie.events.length && x; }, 'saving the birth');
    const [birth] = tree.people.jamie.events;
    assert.deepEqual(birth.date.a, { y: 1985, m: 3, d: 12 });
    assert.equal(tree.places[birth.placeId].name, 'Decorah, Winneshiek County, Iowa');
    assert.ok(Math.abs(tree.places[birth.placeId].lat - 43.3) < 0.1);
    await a.dialog.getByLabel('Born').fill('sometime in spring');
    await a.dialog.getByText("kept as you wrote it").waitFor();
    await a.button('No', a.dialog).click();
    await a.dialog.getByLabel('Died').waitFor();
    return a;
  },

  'computer: adds an ancestor, takes it back, and puts it in again': async () => {
    const a = await open(COMPUTER);
    await a.tab('People');
    await a.page.getByRole('link', { name: /Walt Ellery/ }).click();
    await a.button('Father', a.page.getByLabel('Profile').first()).click();
    await a.dialog.getByText("Add Walt's father").waitFor();
    assert.equal(await a.dialog.getByLabel('Surname', { exact: true }).inputValue(), 'Ellery');
    await a.dialog.getByLabel('Given names').fill('Otto');
    await a.dialog.getByLabel('Born').fill('abt 1890');
    await a.dialog.getByText('about 1890', { exact: true }).waitFor();
    await a.dialog.getByLabel("I'm not sure about this link yet").check();
    await a.button('Add', a.dialog).click();
    const otto = async () => listOf((await a.tree()).people).find((p) => p.names[0].given === 'Otto');
    const him = await until(otto, 'adding Otto');
    assert.equal(him.sex, 'M');
    const family = listOf((await a.tree()).families).find((f) => f.partners.includes(him.id));
    assert.deepEqual(family.children, [{ id: 'walt', unsure: [him.id] }]);
    await a.button('Undo').click();
    await until(async () => !(await otto()), 'undoing');
    await a.menu('More', /Redo/);
    await until(otto, 'redoing');
    return a;
  },

  'computer: starts the tree from both parents, and from one person again': async () => {
    const a = await open({ ...COMPUTER, hash: '#tree-p-jamie' });
    const profile = a.page.getByLabel('Jamie Rowan Ellery', { exact: true });
    const pick = async (item) => {
      await profile.getByRole('button', { name: 'More' }).click();
      await a.page.getByRole('menuitem', { name: item }).click();
    };
    const start = async () => a.page.evaluate(async () => (await window.__fake.claude.use('db')).doc('meta/tree').get().then((d) => d.data().items.tree));
    await pick(/Start the tree from their parents/);
    await profile.getByText("Tom and Nora's child").waitFor();
    await a.page.getByRole('application', { name: /Ancestors of Tom and Nora/ }).waitFor();
    await until(async () => (await start()).start === 'parents', 'saving the start');
    await pick(/Center the chart here/);
    await a.button('Back to Tom and Nora').click();
    await a.page.goto(a.page.url().replace(/#.*/, '#tree-p-jamie'));
    await pick(/Start the whole tree here/);
    await profile.getByText('you', { exact: true }).waitFor();
    await until(async () => !(await start()).start, 'saving the start again');
    return a;
  },

  'phone: adds someone from the menu and says how they are related': async () => {
    const a = await open(PHONE);
    await a.menu('Add', 'Person');
    await a.dialog.getByLabel('Given names').fill('Signe');
    await a.button('Add', a.dialog).click();
    await a.dialog.getByText('Choose one.').waitFor();
    await a.dialog.getByLabel('This person is').selectOption('mother');
    await a.dialog.getByLabel('of', { exact: true }).fill('ing');
    await a.dialog.getByRole('option', { name: /Ingrid Quist/ }).click();
    assert.equal(await a.dialog.getByLabel('of', { exact: true }).inputValue(), 'Ingrid Quist');
    await a.button('Add', a.dialog).click();
    const tree = await until(async () => { const x = await a.tree(); return Object.keys(x.people).length === 8 && x; }, 'adding Signe');
    const signe = listOf(tree.people).find((p) => p.names[0].given === 'Signe');
    assert.equal(signe.sex, 'F');
    assert.ok(listOf(tree.families).some((f) => f.partners.includes(signe.id) && f.children.some((c) => c.id === 'ingrid')));
    return a;
  },

  'phone: writes a story and finds it by searching': async () => {
    const a = await open(PHONE);
    await a.menu('Add', 'Story');
    await a.dialog.getByLabel('The story').fill('Dora kept a brass key in the flour tin.\nNobody knew what it opened.');
    await a.dialog.getByLabel("Who it's about").fill('dor');
    await a.dialog.getByRole('option', { name: /Dora Ellery/ }).click();
    await a.dialog.getByLabel('Told by').fill('Tom');
    await a.button('Save', a.dialog).click();
    const story = await until(async () => listOf((await a.tree()).stories)[0], 'saving the story');
    assert.equal(story.title, 'Dora kept a brass key in the flour tin');
    assert.deepEqual(story.people, ['dora']);
    await a.button('Search (press /)').click();
    await a.page.getByRole('combobox', { name: /Search/ }).fill('brass');
    await a.page.getByRole('option', { name: /brass key/ }).click();
    await a.page.getByRole('heading', { name: 'Dora Ellery' }).waitFor();
    await a.page.getByText('Nobody knew what it opened.').waitFor();
    return a;
  },

  'computer: reads a scan and puts what it says on profiles': async (t = COMPUTER) => {
    const a = await open({ ...t, answers: `() => (${JSON.stringify(reading)})` });
    await a.upload(() => a.menu('Add', /Documents or photos/), [scan('IMG_2041.png')]);
    await a.button('Read with Claude').click();
    await a.page.getByText('Baptized on 14 October 1951 in Lund:').waitFor();
    const samples = (await a.log()).samples;
    assert.equal(samples.length, 1);
    assert.ok(samples[0].images >= 1);
    assert.ok(!/Ellery/.test(samples[0].input), 'the family\'s names are not sent along');
    let tree = await until(async () => { const x = await a.tree(); return listOf(x.texts).length && x; }, 'saving the transcription');
    const doc = listOf(tree.docs)[0];
    assert.equal(doc.title, 'Baptism of Nora Quist, 1951');
    assert.equal(doc.kind, 'church', 'what Claude saw beats a guess from the file name');
    assert.equal(doc.date.a.y, 1951);
    assert.equal(await a.page.locator('.words mark').count(), 1);
    await a.page.locator('label:has-text("Original")').click();
    await a.page.getByText('Fader: Harald Quist, snickare.').waitFor();
    await a.button('Check 3 facts found here').click();
    const box = (name) => a.page.locator('.found-who', { has: a.page.getByRole('heading', { name, exact: true }) });
    await box('Nora Jean').getByText('Nora Jean Ellery').waitFor();
    await box('Nora Jean').getByText("This confirms that Harald is Nora's father").waitFor();
    await box('Nora Jean').getByRole('button', { name: 'Add 1 fact' }).click();
    // The mother is in the tree as Ingrid Quist. The record gives her own surname.
    await box('Ingrid Berg').getByText('Ingrid Quist').waitFor();
    await box('Ingrid Berg').getByText('Also add the name Ingrid Berg as the name at birth').click();
    if (!(await box('Ingrid Berg').getByLabel('Also add the name Ingrid Berg').isChecked())) await box('Ingrid Berg').getByLabel('Also add the name Ingrid Berg').check();
    await box('Ingrid Berg').getByRole('button', { name: /Confirm/ }).click();
    await box('Harald Quist').getByRole('button', { name: 'Add 1 fact' }).click();
    tree = await until(async () => { const x = await a.tree(); return x.people.harald.events.length && x; }, "adding Harald's fact");
    const birth = tree.people.nora.events.find((e) => e.type === 'birth');
    assert.deepEqual(birth.cites, [{ docId: doc.id, quote: 'född den 2 september 1951' }]);
    assert.deepEqual(tree.families.f2.children, [{ id: 'nora' }], 'the father is no longer in doubt');
    assert.deepEqual(tree.people.ingrid.names[1], { given: 'Ingrid', surname: 'Berg', kind: 'birth', unsure: true, cites: [{ docId: doc.id }] });
    assert.deepEqual([...tree.docs[doc.id].people].sort(), ['harald', 'ingrid', 'nora']);
    // Three changes were made, and undo can only take back the last of them.
    assert.equal(await a.page.locator('.toast').getByRole('button', { name: 'Undo' }).count(), 1);
    await a.page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await until(async () => !(await a.tree()).people.harald.events.length, 'taking back the last fact');
    assert.equal((await a.tree()).people.nora.events.length, 1);
    return a;
  },
  'phone: reads a scan and puts what it says on profiles': () => checks['computer: reads a scan and puts what it says on profiles'](PHONE),

  'phone: says why when Claude is not available': async () => {
    const a = await open({ ...PHONE, answers: "() => ({ code: 'rate_limited' })" });
    await a.upload(() => a.menu('Add', /Documents or photos/), [scan('Page 1.png')]);
    await a.button('Read with Claude').click();
    await a.page.getByText("You've reached your Claude usage limit").waitFor();
    await a.button('Type it myself').click();
    await a.page.getByLabel('What it says').fill('Typed by hand');
    await a.button('Save').click();
    await a.page.getByText('Typed by the family.').waitFor();
    assert.equal(await a.page.getByText("You've reached your Claude usage limit").count(), 0);
    return a;
  },

  'computer: takes PDFs, TIFFs and several files at once': async () => {
    const a = await open(COMPUTER);
    await a.upload(() => a.menu('Add', /Documents or photos/), [
      { name: 'letter.pdf', mimeType: 'application/pdf', buffer: makePdf([['The first page of a letter from 1912, with enough words on it', 'to count as text that is worth keeping for later.'], ['The second page says goodbye and is signed by everyone at home', 'on the farm outside of town.']]) },
      { name: 'Walt Ellery 1950 census.png', mimeType: 'image/png', buffer: picture },
      { name: 'ship list.tif', mimeType: 'image/tiff', buffer: makeTiff() },
    ]);
    const tree = await until(async () => { const x = await a.tree(); return listOf(x.docs).length === 3 && x; }, 'adding three files');
    const doc = (title) => listOf(tree.docs).find((d) => d.title === title);
    assert.equal(doc('letter').files[0].pages, 2);
    assert.deepEqual([doc('Walt Ellery 1950 census').kind, doc('Walt Ellery 1950 census').people], ['census', ['walt']]);
    assert.equal(doc('ship list').files[0].type, 'image/jpeg');
    await a.page.getByRole('link', { name: /^letter/ }).click();
    await a.page.getByText('This page already holds its text').waitFor();
    await a.button('Keep the text as it is').click();
    await a.page.getByText('Taken from the PDF').waitFor();
    await a.button('Next page').click();
    await a.page.getByText(/signed by everyone at home/).waitFor();
    return a;
  },

  'computer: adds a GEDCOM file to a tree that shares people with it': async () => {
    const a = await open(COMPUTER);
    const before = Object.keys((await a.tree()).people).length;
    const ged = ['0 HEAD', '1 SOUR Test', '1 GEDC', '2 VERS 5.5.1', '1 CHAR UTF-8',
      '0 @I1@ INDI', '1 NAME Walter /Ellery/', '1 SEX M', '1 BIRT', '2 DATE 3 FEB 1921', '2 PLAC Duluth, St. Louis, Minnesota, USA', '1 FAMS @F1@', '1 FAMC @F2@',
      '0 @I2@ INDI', '1 NAME Tom /Ellery/', '1 SEX M', '1 FAMC @F1@', '0 @I3@ INDI', '1 NAME August /Ellery/', '1 SEX M', '1 FAMS @F2@',
      '0 @F1@ FAM', '1 HUSB @I1@', '1 CHIL @I2@', '0 @F2@ FAM', '1 HUSB @I3@', '1 CHIL @I1@', '0 TRLR'].join('\n');
    await a.upload(async () => { await a.menu('Add', /GEDCOM file/); await a.button('Choose a file', a.dialog).click(); }, [{ name: 'cousin.ged', mimeType: 'text/plain', buffer: Buffer.from(ged) }]);
    await a.dialog.getByText('3 people').waitFor();
    assert.equal(await a.dialog.getByRole('checkbox', { checked: true }).count(), 2);
    await a.button('Add to my tree', a.dialog).click();
    const tree = await until(async () => { const x = await a.tree(); return Object.keys(x.people).length > before && x; }, 'importing');
    assert.equal(Object.keys(tree.people).length, before + 1);
    assert.equal(tree.people.walt.events[0].date.a.y, 1921);
    await a.page.getByText(/Added 1 person and updated 1/).waitFor();
    return a;
  },

  'computer: backs everything up and restores it into an empty tree': async () => {
    const a = await open(COMPUTER);
    await a.upload(() => a.menu('Add', /Documents or photos/), [scan('Dora Ellery photo.png')]);
    await a.page.getByRole('heading', { name: 'Dora Ellery photo' }).waitFor();
    await a.menu('More', 'Back up or export');
    await a.button('Save a backup', a.dialog).click();
    await a.page.getByText('Backup saved.').waitFor();
    const [name, zip] = await a.page.evaluate(async () => {
      const { filename, data } = window.__fake.log.saved[0];
      return [filename, await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(data); })];
    });
    assert.match(name, /^Ellery family tree \d{4}-\d\d-\d\d\.zip$/);
    const before = await a.tree();
    await a.ctx.close();
    const b = await open({ ...COMPUTER, docs: {} });
    await b.upload(() => b.button('Choose a file').click(), [{ name, mimeType: 'application/zip', buffer: Buffer.from(zip, 'base64') }]);
    await b.button('Restore', b.dialog).click();
    const after = await until(async () => { const x = await b.tree(); return Object.keys(x.docs).length && Object.keys(x.people).length === 7 && x; }, 'restoring');
    const plain = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'at' || k === 'key' || k === 'thumb' ? undefined : v)));
    for (const table of ['people', 'families', 'docs', 'questions']) assert.deepEqual(plain(after[table]), plain(before[table]), table);
    const stored = await b.page.evaluate((key) => window.__fake.files.get(key)?.size, listOf(after.docs)[0].files[0].key);
    assert.equal(stored, picture.length);
    await b.ctx.close();
    // A backup from before the family had a story doesn't take the story away.
    const c = await open({ ...COMPUTER, docs: familyWithStory() });
    await c.menu('Add', /GEDCOM file/);
    await c.upload(() => c.dialog.getByText(/Choose/).first().click(), [{ name, mimeType: 'application/zip', buffer: Buffer.from(zip, 'base64') }]);
    await c.button('Replace this tree', c.dialog).click();
    const kept = await until(async () => { const x = await c.tree(); return Object.keys(x.docs).length && x; }, 'replacing');
    assert.equal(kept.sagas.over.title, 'Over the water');
    // Looking for each scan before storing it again is a request that comes back empty.
    return { ...c, errors: [...a.errors, ...b.errors, ...c.errors].filter((e) => !/404/.test(e)) };
  },

  'phone: opens on the family story once, and on the tree after that': async () => {
    const a = await open({ ...PHONE, docs: familyWithStory(), hash: '' }), story = a.page.locator('.saga'), tree = a.button(/Fill in what you know/);
    await a.page.getByRole('heading', { name: 'Over the water' }).waitFor();
    assert.equal(await a.page.locator('.app').count(), 0, 'the tree waits until the story makes way');
    await a.button(/^Watch, 1 min/).click();
    for (const words of ['The boat', 'Ingrid packed two coats.', 'Harald packed none.', 'The farm', 'Walt grew corn.']) {
      await until(async () => (await story.locator('.sr').textContent()) === words, words);
      await a.button('Next').click();
    }
    await story.locator('canvas.reveal').waitFor();
    await a.button('Explore the tree').click();
    await tree.click();
    await a.page.keyboard.press('Escape');
    await a.page.reload();
    await tree.waitFor();
    assert.equal(await story.count(), 0);
    await a.menu('More', /The family story/);
    await a.button(/^Watch, 1 min/).waitFor();
    await a.button('Skip to the tree').click();
    await tree.waitFor();
    await until(async () => !(await story.count()), 'closing the story');
    assert.equal((await a.log()).writes, 0);
    return a;
  },

  'computer: leaves the story for a record and comes back to the same place': async () => {
    const a = await open({ ...COMPUTER, docs: familyWithStory(), hash: '#people' }), story = a.page.locator('.saga');
    await a.page.getByRole('link', { name: /Ingrid Quist/ }).waitFor();
    assert.equal(await story.count(), 0, 'an address that asks for something else comes first');
    await a.menu('More', /The family story/);
    await a.button(/^Watch/).click();
    await a.page.keyboard.press('ArrowRight');
    await a.button("What's true here?").click();
    await a.dialog.getByText('The coats.').waitFor();
    assert.equal(await a.dialog.getByRole('link', { name: 'example.org' }).getAttribute('href'), 'https://example.org/ships');
    await a.button('See Ingrid Quist', a.dialog).click();
    await a.page.getByRole('heading', { name: 'Ingrid Quist' }).waitFor();
    await a.button('Back to the story').click();
    await until(async () => (await story.locator('.sr').textContent()) === 'Ingrid packed two coats.', 'the same place');
    await a.page.keyboard.press('Escape');
    await until(async () => !(await story.count()), 'closing the story');
    assert.equal(await a.page.evaluate(() => location.hash), '#people');
    // Somebody who stopped halfway can go on from there.
    await a.page.evaluate(() => { location.hash = '#story'; });
    await a.button('Start over').waitFor();
    await a.button('Carry on').click();
    await until(async () => (await story.locator('.sr').textContent()) === 'Ingrid packed two coats.', 'going on');
    return a;
  },

  'phone: reads the story as a page and goes on watching from there': async () => {
    const a = await open({ ...PHONE, docs: familyWithStory(), hash: '#story' }), page = a.page.locator('.read');
    await a.button(/^Read/).click();
    await page.getByRole('heading', { name: 'The boat' }).waitFor();
    await page.getByText('What\'s true in this chapter').first().click();
    await page.getByText('Ingrid said so herself.').waitFor();
    assert.deepEqual(await page.evaluate((el) => [el.scrollWidth - el.clientWidth, el.querySelectorAll('h2').length]), [0, 2]);
    await a.button('Chapters').click();
    await a.dialog.getByText('The farm').click();
    await until(() => page.evaluate((el) => el.scrollTop > 300), 'going to the chapter');
    await a.page.waitForTimeout(400);
    await a.button('Watch').click();
    await until(async () => /The farm|Walt grew corn/.test(await a.page.locator('.saga .sr').textContent()), 'watching from there');
    await a.button('Read it instead').click();
    await a.button('Chapters').click();
    await a.page.keyboard.press('Escape');
    await until(async () => !(await a.dialog.count()), 'closing the list');
    await page.waitFor();
    await a.page.keyboard.press('Escape');
    await until(async () => !(await page.count()), 'closing the page');
    return a;
  },

  'phone: a long story gives back the pictures it has finished with': async () => {
    const arts = ['sky', 'harbor', 'sea', 'bluffs', 'prairie', 'farmhouse', 'church', 'village', 'depot', 'mine', 'lake', 'city'];
    const docs = familyWithStory();
    docs['sagas/b1'].items.over.parts = [{ id: 'way', title: 'The long way', scenes: arts.map((art, i) => ({ art, beats: [{ text: `Mile ${i + 1}.` }] })) }];
    const a = await open({ ...PHONE, docs, hash: '#story' });
    await a.button(/^Watch/).waitFor();
    await a.page.evaluate(() => {
      const make = document.createElement.bind(document);
      window.canvases = [];
      document.createElement = (...of) => {
        const el = make(...of);
        if (of[0] === 'canvas') window.canvases.push(el);
        return el;
      };
    });
    await a.button(/^Watch/).click();
    await a.page.keyboard.press('p');
    // All the way there, and back again.
    for (const key of ['ArrowRight', 'ArrowLeft']) for (const art of arts) {
      await a.page.keyboard.press(key);
      await a.page.waitForTimeout(60);
      const { shown, under, held } = await a.page.evaluate(() => {
        const shots = [...document.querySelectorAll('.shot')];
        return {
          shown: [...shots.at(-1).querySelectorAll('canvas')].map((c) => c.width * c.height),
          under: shots.slice(0, -1).map((s) => getComputedStyle(s).opacity),
          held: window.canvases.reduce((n, c) => n + c.width * c.height * 4, 0) / 2 ** 20,
        };
      });
      assert.ok(shown.length > 2 && shown.every(Boolean), `the picture is there, ${key} ${art}`);
      assert.ok(under.every((o) => o === '1'), `nothing dark in between, ${key} ${art}`);
      assert.ok(held < 50, `${Math.round(held)} MB held, ${key} ${art}`);
    }
    return a;
  },

  'computer: the sample family leaves the real tree alone': async () => {
    const a = await open(COMPUTER);
    await a.page.getByText('Ellery family tree').first().waitFor();
    await a.menu('More', /sample family/);
    await a.page.getByText(/made-up family/).waitFor();
    assert.equal(await a.page.locator('.saga').count(), 0, 'its story waits to be asked for');
    for (const view of ['People', 'Documents', 'Timeline', 'Map', 'Tree']) {
      await a.tab(view);
      await a.page.waitForTimeout(250);
    }
    await a.button('Back to my tree').click();
    await a.page.getByText('7 people,').waitFor();
    assert.equal((await a.log()).writes, 0);
    return a;
  },

  'phone: someone who may only look sees no way to change things': async () => onlyLooks(await open({ ...PHONE, canEdit: false })),

  'phone: a locked tree is only for looking, for its owner too': async () => {
    const docs = smallFamily();
    Object.values(docs['meta/tree'].items)[0].locked = true;
    return onlyLooks(await open({ ...PHONE, docs }));
  },

  'phone: explains itself when there is no storage': async () => {
    const a = await open({ ...PHONE, services: false });
    await a.page.getByRole('button', { name: /sample family/i }).waitFor();
    return a;
  },

  'computer: shows a change made on another device': async () => {
    const a = await open({ ...COMPUTER, hash: '#people-p-walt' });
    await a.page.getByRole('heading', { name: 'Walt Ellery' }).waitFor();
    await a.page.evaluate(() => window.__fake.db.doc('people/b1').update({ items: { walt: { names: [{ given: 'Walter', surname: 'Ellery' }] } } }));
    await a.page.getByRole('heading', { name: 'Walter Ellery' }).waitFor();
    return a;
  },

  'computer: works from the keyboard': async () => {
    const a = await open(COMPUTER);
    await a.page.getByRole('application').focus();
    await a.page.keyboard.press('ArrowUp');
    await a.page.getByText('Tom Ellery, your father', { exact: false }).waitFor({ state: 'attached' });
    await a.page.keyboard.press('ArrowRight');
    await a.page.keyboard.press('Enter');
    await a.page.getByRole('heading', { name: 'Nora Jean Ellery' }).waitFor();
    await a.page.keyboard.press('/');
    await a.page.keyboard.type('hara');
    await a.page.keyboard.press('Enter');
    await a.page.getByRole('heading', { name: 'Harald Quist' }).waitFor();
    await a.button('Edit name and details').press('Enter');
    await a.dialog.waitFor();
    await a.page.keyboard.press('Escape');
    await a.dialog.waitFor({ state: 'detached' });
    return a;
  },

  'computer: saves the chart as a picture': async () => {
    const a = await open(COMPUTER);
    await a.button('Save the chart as a picture').click();
    await until(async () => (await a.log()).saved.length, 'saving the chart');
    const { filename, size } = await a.page.evaluate(() => ({ filename: window.__fake.log.saved[0].filename, size: window.__fake.log.saved[0].data.size }));
    assert.match(filename, /\.png$/);
    assert.ok(size > 60_000, `${size} bytes`);
    return a;
  },

  'computer: answers a question, joins duplicates and removes someone': async () => {
    const docs = smallFamily();
    docs['people/b1'].items.twin = { id: 'twin', names: [{ given: 'Walter', surname: 'Ellery' }], sex: 'M', events: [{ id: 'e1', type: 'death', date: { raw: '1990', a: { y: 1990 } } }], at: '2026-01-05T12:00:00.000Z' };
    const a = await open({ ...COMPUTER, docs, hash: '#people-p-walt' });
    const profile = a.page.getByLabel('Profile').first();
    await profile.getByRole('button', { name: 'More', exact: true }).click();
    await a.page.getByRole('menuitem', { name: 'Join with a duplicate' }).click();
    await a.dialog.getByLabel('Name').focus();
    await a.dialog.getByRole('option', { name: /Walter Ellery/ }).click();
    await a.button('Join them', a.dialog).click();
    let tree = await until(async () => { const x = await a.tree(); return !x.people.twin && x; }, 'joining');
    assert.equal(tree.people.walt.events[0].date.a.y, 1990);
    await a.tab('Tree');
    await a.button(/Is Harald Nora's father/).click();
    await a.dialog.getByLabel('Answer, once you have it').fill('Yes. Named on her baptism.');
    await a.button('Save', a.dialog).click();
    await until(async () => (await a.tree()).questions.q1.done, 'answering');
    await a.tab('People');
    await a.page.getByRole('link', { name: /Harald Quist/ }).click();
    await profile.getByRole('button', { name: 'More', exact: true }).click();
    await a.page.getByRole('menuitem', { name: 'Remove from the tree' }).click();
    await a.button('Remove', a.dialog).click();
    tree = await until(async () => { const x = await a.tree(); return !x.people.harald && x; }, 'removing');
    assert.deepEqual(tree.families.f2.partners, ['ingrid']);
    return a;
  },

  ...Object.fromEntries([[360, 740], [390, 844], [700, 900], [820, 1100], [1080, 800], [1200, 700], [1400, 900]].map(([w, h]) => [
    `${w}px wide: every screen fits, is big enough to tap, and is large enough to read`, async () => {
      const problems = [];
      const a = await open({ w, h, hash: '#tree' });
      await a.menu('More', /sample family/);
      await a.page.getByText(/made-up family/).waitFor();
      for (const hash of ['tree', 'people', 'people-p-a57', 'people-p-a57-t-sources', 'documents', 'documents-d-docgunhild', 'timeline', 'map']) {
        await a.page.evaluate((x) => { location.hash = x; }, hash);
        await a.page.waitForTimeout(500);
        for (const p of await a.page.evaluate(measure, w < 720)) problems.push(`${hash}: ${p}`);
      }
      const look = async (where) => {
        await a.page.waitForTimeout(250);
        for (const p of await a.page.evaluate(measure, w < 720)) problems.push(`${where}: ${p}`);
      };
      await a.menu('More', /The family story/);
      await a.button(/^Watch/).waitFor();
      await look('story cover');
      await a.button(/^Watch/).click();
      for (let i = 0; i < 9; i++) await a.page.keyboard.press('ArrowRight');
      await look('story');
      await a.button("What's true here?").click();
      await look('what is true');
      await a.page.keyboard.press('Escape');
      await a.button('Read it instead').click();
      await look('story to read');
      assert.deepEqual(problems, []);
      return a;
    },
  ])),
};

/** Runs inside the page: finds sideways scrolling, small targets and small print. */
function measure(touch) {
  const out = [];
  const root = document.documentElement;
  if (root.scrollWidth > innerWidth + 1) out.push(`scrolls sideways by ${root.scrollWidth - innerWidth}px`);
  const seen = (el) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!r.width || !r.height || s.visibility === 'hidden' || s.opacity === '0' || r.bottom < 0 || r.top > innerHeight) return undefined;
    const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.x + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.y + r.height / 2)));
    return top && (el.contains(top) || top.contains(el)) ? r : undefined;
  };
  const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`;
  for (const el of document.querySelectorAll('button, a, input, select, textarea, label.tick, [role=tab]')) {
    const r = seen(el);
    // Links inside a sentence are as tall as the text around them.
    if (!r || el.closest('.sr, .skip') || (el.matches('a, .link') && getComputedStyle(el).display.startsWith('inline')) || el.matches('input[type=radio], input[type=checkbox]')) continue;
    const least = touch ? 40 : 24;
    if (r.height < least - 0.5 || r.width < least - 0.5) out.push(`${name(el)} is ${Math.round(r.width)} by ${Math.round(r.height)}`);
    if (r.right > innerWidth + 1 && !el.closest('.table, .time-lives, .scroll')) out.push(`${name(el)} runs off the right edge`);
    const bar = el.closest('.toolbar, .viewer-bar, .list-head, .panel, .fan-view, header, dialog')?.getBoundingClientRect();
    if (bar && r.right > bar.right + 1) out.push(`${name(el)} sticks out ${Math.round(r.right - bar.right)}px`);
    if (touch && el.matches('input, select, textarea') && parseFloat(getComputedStyle(el).fontSize) < 16) out.push(`${name(el)} makes iPhones zoom in`);
  }
  const small = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement;
    if (!walk.currentNode.data.trim() || !el || el.closest('script, style, .sr, svg, .avatar') || !seen(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 13) small.add(`${name(el)} is ${size}px`);
    const s = getComputedStyle(el);
    const cut = s.webkitLineClamp !== 'none' ? el.scrollHeight - el.clientHeight : s.textOverflow === 'ellipsis' ? el.scrollWidth - el.clientWidth : 0;
    // The bar over a scan has one line. The whole title is under Details.
    if (cut > 2 && !el.closest('.viewer-title')) small.add(`${name(el)} is cut off`);
  }
  return [...new Set([...out, ...small])].slice(0, 12);
}

await run(checks, started);
