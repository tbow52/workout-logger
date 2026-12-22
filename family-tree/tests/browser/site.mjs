/**
 * Uses the version you host yourself the way a person would. The tree lives in the browser's own
 * storage here, print is read offline, and Claude is reached with an API key (a stand-in answers).
 *
 *   npm run build && npm run test:site
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { reading } from './family.mjs';
import { profile, run, start, until } from './harness.mjs';

const started = await start('dist');
const { base, browser } = started;
const COMPUTER = { w: 1440, h: 900 }, PHONE = { w: 390, h: 844 };

/** Opens the site in a fresh browser profile, and keeps a list of everything it asks other hosts for. */
async function open(size = COMPUTER, hash = '') {
  const a = await profile(browser, size);
  const outside = [];
  await a.ctx.route((url) => !url.href.startsWith(base) && /^https?:/.test(url.protocol), (route) => {
    outside.push(route.request().url());
    return route.abort();
  });
  await a.page.goto(base + hash);
  return { ...a, outside };
}
async function begin(size) {
  const a = await open(size);
  await a.page.getByLabel('Your given names').fill('Jamie Rowan');
  await a.page.getByLabel('Your surname').fill('Ellery');
  await a.button('Start the tree').click();
  await a.page.getByRole('heading', { name: 'Ellery family tree' }).or(a.page.getByText('Ellery family tree', { exact: true })).first().waitFor();
  return a;
}
/** What this browser has stored, read straight from its database. */
const stored = (page) => page.evaluate(() => new Promise((ok, bad) => {
  const open = indexedDB.open('family-tree', 1);
  open.onerror = () => bad(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction(['rows', 'files']);
    const rows = tx.objectStore('rows').getAllKeys(), files = tx.objectStore('files').getAllKeys();
    tx.oncomplete = () => { open.result.close(); ok({ rows: rows.result, files: files.result }); };
  };
}));
const page = async (html, width = 900, height = 420) => {
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await p.setContent(`<body style="margin:0;padding:48px;background:#fff;color:#111;font:26px/1.6 'DejaVu Serif',serif">${html}`);
  const out = await p.screenshot();
  await p.close();
  return out;
};
const printed = await page('<p>Walter Ellery was born in Duluth on 3 February 1921.<br>The family moved to Chicago in 1930.</p>');
const scan = (name, buffer = printed) => ({ name, mimeType: 'image/png', buffer });

const checks = {
  'keeps the tree and its scans when the page is closed and opened again': async () => {
    const a = await begin();
    await a.upload(() => a.menu('Add', /Documents or photos/), [scan('Birth notice 1921.png')]);
    await until(async () => { const s = await stored(a.page); return s.files.length > 0 && s.rows.some((k) => k.startsWith('docs/')); }, 'storing the scan');
    await a.page.goto('about:blank');
    await a.page.goto(`${base}#documents`);
    await a.page.getByRole('link', { name: /Birth notice 1921/ }).click();
    const picture = a.page.locator('.stage img, .stage canvas').first();
    await picture.waitFor();
    assert.ok((await picture.boundingBox()).width > 200, 'the scan is drawn again');
    assert.deepEqual(a.outside, [], 'nothing is asked of other hosts');
    return a;
  },

  'reads clear print offline': async () => {
    const a = await begin();
    await a.upload(() => a.menu('Add', /Documents or photos/), [scan('Birth notice 1921.png')]);
    await a.button('Read printed text offline').click();
    await a.page.getByText(/born in Duluth on 3 February 1921/).waitFor({ timeout: 30000 });
    assert.deepEqual(a.outside, [], 'nothing is asked of other hosts');
    return a;
  },

  'reads a scan with an API key, which it keeps only when asked to': async () => {
    const a = await begin();
    const asked = [];
    await a.ctx.route('https://api.anthropic.com/**', async (route) => {
      const request = route.request();
      asked.push({ url: request.url(), headers: await request.allHeaders(), body: request.postDataJSON() });
      const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' },
        body: event('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'stand-in', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })
          + event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
          + event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify(reading) } })
          + event('content_block_stop', { index: 0 })
          + event('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 400 } })
          + event('message_stop', {}),
      });
    });
    await a.upload(() => a.menu('Add', /Documents or photos/), [scan('IMG_2041.png')]);
    await a.button('Set up reading with Claude').click();
    await a.dialog.getByLabel('Key').fill('sk-ant-not-a-real-key');
    await a.dialog.getByLabel('Remember it in this browser').uncheck();
    await a.button('Save', a.dialog).click();
    await a.button('Read with Claude').click();
    await a.page.getByText('Baptized on 14 October 1951 in Lund:').waitFor();
    assert.equal(asked.length, 1);
    const [{ url, headers, body }] = asked;
    assert.match(url, /^https:\/\/api\.anthropic\.com\/v1\/messages/);
    assert.equal(headers.authorization, 'Bearer sk-ant-not-a-real-key');
    assert.equal(headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
    assert.deepEqual([body.stream, body.thinking, body.output_config.effort, body.output_config.format.type, body.fallbacks], [true, { type: 'adaptive' }, 'high', 'json_schema', 'default']);
    assert.ok(body.messages[0].content.some((c) => c.type === 'image' && c.source.data.length > 1000), 'the scan goes along');
    assert.ok(!JSON.stringify(body.messages[0].content.filter((c) => c.type === 'text')).includes('Ellery'), "the family's names do not");
    assert.equal(await a.page.evaluate(() => JSON.stringify(localStorage).includes('sk-ant')), false, 'the key is not stored');
    await a.page.reload();
    await a.menu('More', 'Claude API key');
    assert.equal(await a.dialog.getByLabel('Key').inputValue(), '');
    await a.dialog.getByLabel('Key').fill('sk-ant-not-a-real-key');
    await a.button('Save', a.dialog).click();
    await a.page.reload();
    await a.menu('More', 'Claude API key');
    assert.equal(await a.dialog.getByLabel('Key').inputValue(), 'sk-ant-not-a-real-key');
    await a.button('Remove', a.dialog).click();
    assert.equal(await a.page.evaluate(() => JSON.stringify(localStorage).includes('sk-ant')), false, 'removing it clears it');
    return a;
  },

  'says so when the key is not accepted': async () => {
    const a = await begin(PHONE);
    await a.ctx.route('https://api.anthropic.com/**', (route) => route.fulfill({
      status: 401, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
      body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }),
    }));
    await a.upload(() => a.menu('Add', /Documents or photos/), [scan('IMG_2041.png')]);
    await a.button('Set up reading with Claude').click();
    await a.dialog.getByLabel('Key').fill('sk-ant-wrong');
    await a.button('Save', a.dialog).click();
    await a.button('Read with Claude').click();
    await a.page.getByText("That API key wasn't accepted.").first().waitFor();
    // The browser itself logs the refused request.
    a.errors.splice(0, a.errors.length, ...a.errors.filter((e) => !/status of 401/.test(e)));
    return a;
  },

  'saves a GEDCOM file and a backup, and puts the backup back in another browser': async () => {
    const a = await begin();
    await a.upload(() => a.menu('Add', /Documents or photos/), [scan('Birth notice 1921.png')]);
    await until(async () => (await stored(a.page)).files.length > 0, 'storing the scan');
    await a.menu('More', /Back up or export/);
    const save = async (name) => {
      const [file] = await Promise.all([a.page.waitForEvent('download'), a.button(name, a.dialog).click()]);
      return { name: file.suggestedFilename(), path: await file.path() };
    };
    const ged = await save('Export GEDCOM');
    assert.equal(ged.name, 'Ellery family tree.ged');
    const text = readFileSync(ged.path, 'utf8');
    assert.match(text, /^\uFEFF?0 HEAD\r?\n/);
    assert.match(text, /\r?\n1 NAME Jamie Rowan \/Ellery\/\r?\n/);
    assert.match(text, /\r?\n0 TRLR\r?\n?$/);
    const zip = await save('Save a backup');
    assert.match(zip.name, /^Ellery family tree \d{4}-\d\d-\d\d\.zip$/);
    const inside = unzipSync(readFileSync(zip.path));
    assert.deepEqual(Object.keys(inside).filter((n) => !n.startsWith('previews/')), ['tree.json', 'family-tree.ged', 'scans/Birth notice 1921.png']);
    assert.match(strFromU8(inside['family-tree.ged']), /\r\n2 FILE scans\/Birth notice 1921\.png\r\n/, 'other programs find the scan');

    const b = await open(PHONE);
    await b.upload(() => b.button('Choose a file').click(), { name: zip.name, mimeType: 'application/zip', buffer: readFileSync(zip.path) });
    await b.button('Restore', b.dialog).click();
    await b.page.getByText(/Restored 1 person, 1 document/).waitFor();
    await until(async () => (await stored(b.page)).files.length > 0, 'storing the scan again');
    assert.deepEqual([...a.outside, ...b.outside], [], 'nothing is asked of other hosts');
    a.errors.push(...b.errors);
    await b.ctx.close();
    return a;
  },

  'shows what another tab saved': async () => {
    const a = await begin();
    const other = await a.ctx.newPage();
    await other.goto(`${base}#people`);
    await other.getByText('Jamie Rowan Ellery').first().waitFor();
    await a.menu('More', /Rename/);
    await a.dialog.getByLabel('Name').fill('The Ellerys of Duluth');
    await a.button('Save', a.dialog).click();
    await other.getByText('The Ellerys of Duluth').first().waitFor();
    return a;
  },

  'opens the sample family, map and all, without asking other hosts for anything': async () => {
    const a = await open();
    await a.button('Look at a sample family first').click();
    await a.page.getByText(/made-up family/).waitFor();
    for (const tab of ['People', 'Documents', 'Timeline', 'Map', 'Tree']) {
      await a.tab(tab);
      await a.page.waitForTimeout(600);
    }
    assert.deepEqual(a.outside, []);
    assert.deepEqual((await stored(a.page)).rows, [], 'the sample is not saved as your tree');
    return a;
  },
};

await run(checks, started);
