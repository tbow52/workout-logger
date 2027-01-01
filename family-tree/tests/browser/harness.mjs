/** What both sets of browser checks share: a small server, a browser, and a runner. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

/** Serves a built folder on this machine only, and starts a browser. */
export async function start(folder) {
  const dist = resolve(import.meta.dirname, '../..', folder);
  if (!existsSync(join(dist, 'index.html'))) {
    console.error(`Build it first: npm run ${{ dist: 'build', 'dist-view': 'build:view' }[folder] ?? 'build:page'}`);
    process.exit(1);
  }
  const server = createServer((req, res) => {
    const path = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const file = existsSync(path) && statSync(path).isDirectory() ? join(path, 'index.html') : path;
    if (!file.startsWith(dist) || !existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch();
  return { base: `http://127.0.0.1:${server.address().port}/`, browser, stop: async () => { await browser.close(); server.close(); } };
}

/** The pages each check has open, so that a failure is pictured where it happened. */
const mine = new AsyncLocalStorage();

/** A fresh browser profile, with short names for what people do in the app. */
export async function profile(browser, { w = 1440, h = 900, theme = 'light', ...more } = {}) {
  const phone = w < 720;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, hasTouch: phone, isMobile: phone, reducedMotion: 'reduce', ...more });
  const page = await ctx.newPage();
  mine.getStore()?.push(page);
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(`uncaught ${e.stack ?? e}`));
  return {
    page, errors, ctx,
    button: (name, within = page) => within.getByRole('button', { name, exact: typeof name === 'string' }).first(),
    dialog: page.locator('dialog[open]'),
    tab: (name) => page.getByRole('navigation', { name: 'Main' }).getByText(name, { exact: true }).click(),
    menu: async (label, item) => {
      await page.getByRole('button', { name: label, exact: true }).first().click();
      await page.getByRole('menuitem', { name: item }).click();
    },
    upload: async (press, files) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), press()]);
      await chooser.setFiles(files);
    },
  };
}

/** Waits until something in the page is true, for changes that take a moment to be saved. */
export async function until(ask, what) {
  for (let i = 0; i < 60; i++) {
    const last = await ask();
    if (last) return last;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`never happened: ${what}`);
}

/** Runs the checks whose name holds one of the words given on the command line, four at a time. */
export async function run(checks, { stop }) {
  const wanted = process.argv.slice(2).map((s) => s.toLowerCase()), shots = process.env.SHOTS;
  const list = Object.entries(checks).filter(([name]) => !wanted.length || wanted.some((w) => name.toLowerCase().includes(w)));
  if (shots) mkdirSync(shots, { recursive: true });
  const began = Date.now();
  let failed = 0;
  // The slow ones go first, so that all four workers finish at about the same time.
  const queue = [...list].sort(([x], [y]) => Number(y.includes('px wide')) - Number(x.includes('px wide')));
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, check] = next;
      const since = Date.now(), pages = [];
      try {
        const done = await mine.run(pages, check);
        if (shots && done.page) await done.page.screenshot({ path: join(shots, `${name.replace(/\W+/g, '-')}.png`) });
        assert.deepEqual(done.errors, [], 'errors in the console');
        await done.ctx?.close();
        console.log(`ok    ${name} (${((Date.now() - since) / 1000).toFixed(1)} s)`);
      } catch (e) {
        failed++;
        const where = String(e.stack).match(/(?:run|site|view)\.mjs:(\d+)/)?.[1];
        console.log(`FAIL  ${name}, line ${where}\n      ${String(e.message).split('\n').slice(0, 14).join('\n      ')}`);
        const page = pages.at(-1);
        if (shots && page) await page.screenshot({ path: join(shots, `FAIL-${name.replace(/\W+/g, '-')}.png`) }).catch(() => undefined);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
  console.log(`${list.length - failed} of ${list.length} passed in ${Math.round((Date.now() - began) / 1000)} s`);
  await stop();
  process.exitCode = failed ? 1 : 0;
}
