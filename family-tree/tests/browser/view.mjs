/**
 * Uses the build that only shows a tree, the way a relative would: on a phone, story first.
 *
 *   npm run build:view && npm run test:view
 */
import assert from 'node:assert/strict';
import { familyWithStory } from './family.mjs';
import { profile, run, start } from './harness.mjs';

const started = await start('dist-view');
const { base, browser } = started;
const PHONE = { w: 390, h: 844 }, COMPUTER = { w: 1440, h: 900 };

const shot = await browser.newPage({ viewport: { width: 500, height: 320 } });
await shot.setContent('<body style="background:#f1e8d2;font:30px serif;padding:40px">Duluth, 1921');
const picture = await shot.screenshot();
await shot.close();

const at = '2026-01-05T12:00:00.000Z';
const shown = () => {
  const tree = {};
  for (const [path, { items }] of Object.entries(familyWithStory())) Object.assign((tree[path.split('/')[0]] ??= {}), items);
  tree.docs = { d1: { id: 'd1', title: 'Birth notice 1921', files: [{ key: 'k1', name: 'notice.png', type: 'image/png', size: picture.length }], people: ['walt'], at } };
  return { tree, files: { k1: 'k1.png' } };
};

async function open({ w, h, hash = '', tree = 200 }) {
  const a = await profile(browser, { w, h });
  const asked = [];
  a.page.on('request', (r) => asked.push({ method: r.method(), url: r.url() }));
  await a.ctx.route('**/tree/**', (route) => (route.request().url().endsWith('tree.json')
    ? route.fulfill(tree === 200 ? { json: shown() } : { status: tree })
    : route.request().url().endsWith('/files/k1.png') ? route.fulfill({ contentType: 'image/png', body: picture }) : route.fulfill({ status: 404 })));
  await a.page.goto(base + hash);
  return { ...a, asked };
}
const onlyReads = (a) => {
  assert.deepEqual(a.asked.filter((r) => r.method !== 'GET'), [], 'nothing is sent');
  assert.deepEqual(a.asked.filter((r) => /^https?:/.test(r.url) && !r.url.startsWith(base)), [], 'nothing is asked of other hosts');
};

const checks = {
  'opens on the story': async () => {
    const a = await open(PHONE);
    await a.page.getByText('Over the water').first().waitFor();
    onlyReads(a);
    return a;
  },
  ...Object.fromEntries([['phone', PHONE], ['computer', COMPUTER]].map(([name, size]) => [`${name}: every view shows the tree and offers no way to change it`, async () => {
    const a = await open({ ...size, hash: '#people' });
    for (const view of ['Tree', 'Documents', 'Timeline', 'Map', 'People']) {
      await a.tab(view);
      await a.page.waitForTimeout(300);
      assert.equal(await a.page.getByRole('button', { name: /^(Add|Edit|Remove|Rename|Place it|Fill in)/ }).count(), 0, view);
    }
    await a.button('More').click();
    await a.page.getByRole('menuitem', { name: /family story/ }).waitFor();
    assert.equal(await a.page.getByText(/API key|Back up|Rename|sample/).count(), 0);
    await a.page.keyboard.press('Escape');
    await a.page.getByRole('link', { name: /Walt Ellery/ }).click();
    await a.page.getByRole('heading', { name: 'Walt Ellery' }).waitFor();
    assert.equal(await a.page.getByText('Still to find out').count(), 0, 'no empty list of questions');
    assert.equal(await a.page.locator('.chip.add, [aria-label^="Edit"]').count(), 0);
    onlyReads(a);
    return a;
  }])),
  'shows a scan': async () => {
    const a = await open({ ...PHONE, hash: '#documents' });
    await a.page.getByRole('link', { name: /Birth notice 1921/ }).click();
    const scan = a.page.locator('.stage img, .stage canvas').first();
    await scan.waitFor();
    assert.ok((await scan.boundingBox()).width > 200);
    onlyReads(a);
    return a;
  },
  'says so when the tree cannot be read': async () => {
    const a = await open({ ...PHONE, tree: 500 });
    await a.page.getByText("Your tree couldn't be loaded").waitFor();
    assert.equal(await a.page.getByText(/sample family/).count(), 0);
    a.errors.length = 0;
    return a;
  },
};

await run(checks, started);
