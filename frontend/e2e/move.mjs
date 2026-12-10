#!/usr/bin/env node
/**
 * The data mover end to end (docs/seo-plan.md 1.12), in a real browser, on
 * the real origins. Playwright answers every request to incibrief.com and
 * responderbrief.com from a built dist/, the way Cloudflare's static assets
 * do, so the pages run with the production origin checks. Nothing goes to
 * the network: other hosts are refused.
 *
 *   1. Seeds incibrief.com's storage: a 9 MB imported PDF and its images,
 *      an offline fire, drawings and a setting.
 *   2. Opens responderbrief.com, clicks "Bring my data", picks Copy in the
 *      popup, and checks every file arrived byte for byte, the drawings
 *      and setting were copied, and the app shows the offline fire.
 *   3. Checks another site can't use the move page: its popup never
 *      answers it, and a forged reply doesn't start a move.
 *
 *   node e2e/move.mjs dist
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const dist = resolve(process.argv[2] || 'dist');
const OLD = 'https://incibrief.com';
const NEW = 'https://responderbrief.com';
const EVIL = 'https://evil.example';
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};
const BLANK = '<!doctype html><meta charset="utf-8"><title>blank</title>';

/** Cloudflare static assets: /x serves x.html when it exists; any other
 * unknown page serves index.html (single-page app); unknown files 404. */
function serveDist(route, url) {
  if (url.pathname === '/__blank') return route.fulfill({ contentType: 'text/html', body: BLANK });
  const p = decodeURIComponent(url.pathname);
  const candidates = p.endsWith('/') ? [`${p}index.html`] : [p, `${p}.html`];
  for (const c of candidates) {
    const file = join(dist, c);
    if (file.startsWith(dist) && existsSync(file) && statSync(file).isFile()) {
      return route.fulfill({ contentType: TYPES[extname(file)] || 'application/octet-stream', body: readFileSync(file) });
    }
  }
  if (route.request().resourceType() === 'document') {
    return route.fulfill({ contentType: 'text/html', body: readFileSync(join(dist, 'index.html')) });
  }
  return route.fulfill({ status: 404, body: '' });
}

const DOC = '0123456789abcdef';
const FIRE_ID = '{8A1B2C3D-0000-4000-8000-000000000001}';
const SEED = {
  doc: DOC,
  fireId: FIRE_ID,
  pdfBytes: 9 * 1024 * 1024 + 4321,
  packMeta: {
    version: 1,
    slug: 'mover-test-fire',
    corneaId: FIRE_ID,
    name: 'Mover Test',
    state: 'OR',
    downloadedAt: '2026-12-01T00:00:00.000Z',
    bytes: 1024,
    fileCount: 1,
    files: {},
    prefixes: [],
  },
};

/** Runs in the page: writes the old origin's saved data, returns the PDF's hash. */
async function seed(s) {
  const top = await navigator.storage.getDirectory();
  async function put(path, data) {
    const parts = path.split('/');
    let dir = top;
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
    const w = await (await dir.getFileHandle(parts.at(-1), { create: true })).createWritable();
    await w.write(data);
    await w.close();
  }
  const pdf = new Uint8Array(s.pdfBytes);
  for (let o = 0; o < pdf.length; o += 65536) crypto.getRandomValues(pdf.subarray(o, Math.min(pdf.length, o + 65536)));
  await put(`user-maps/${s.doc}/source.pdf`, pdf);
  await put(`user-maps/${s.doc}/p1.jpg`, new Uint8Array(70_000).fill(7));
  await put(`user-maps/${s.doc}/p1.thumb.jpg`, new Uint8Array(3_000).fill(9));
  await put(`user-maps/${s.doc}/meta.json`, JSON.stringify([{ fileName: 'Mover Test IAP.pdf' }]));
  await put('packs/mover-test-fire/0123456789abcdef.png', new Uint8Array(1024).fill(1));
  await put('packs/mover-test-fire/pack.json', JSON.stringify(s.packMeta));
  localStorage.setItem(
    `rd-draw:${s.fireId}`,
    JSON.stringify([{ type: 'Feature', geometry: { type: 'Point', coordinates: [-120, 45] }, properties: { fid: 'd1', kind: 'point' } }]),
  );
  localStorage.setItem('rd-theme', 'light');
  localStorage.setItem('rd-auth-email', 'not-moved@example.invalid');
  const hash = await crypto.subtle.digest('SHA-256', pdf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Runs in the page: what this origin holds. */
async function inspect(doc) {
  const top = await navigator.storage.getDirectory();
  async function file(path) {
    try {
      const parts = path.split('/');
      let dir = top;
      for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
      return await (await dir.getFileHandle(parts.at(-1))).getFile();
    } catch {
      return null;
    }
  }
  const pdf = await file(`user-maps/${doc}/source.pdf`);
  const hash = pdf
    ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', await pdf.arrayBuffer()))]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
    : null;
  const sizes = {};
  for (const p of [`user-maps/${doc}/p1.jpg`, `user-maps/${doc}/p1.thumb.jpg`, `user-maps/${doc}/meta.json`,
    'packs/mover-test-fire/0123456789abcdef.png', 'packs/mover-test-fire/pack.json']) {
    sizes[p] = (await file(p))?.size ?? null;
  }
  return {
    hash,
    sizes,
    drawings: Object.keys(localStorage).filter((k) => k.startsWith('rd-draw:')),
    theme: localStorage.getItem('rd-theme'),
    authEmail: localStorage.getItem('rd-auth-email'),
    done: localStorage.getItem('rd-move-done'),
  };
}

const browser = await chromium.launch();
const failures = [];
const check = (ok, what) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === OLD || url.origin === NEW) return serveDist(route, url);
    if (url.origin === EVIL) return route.fulfill({ contentType: 'text/html', body: BLANK });
    return route.abort();
  });

  // 1. Old origin's data.
  const seeder = await context.newPage();
  await seeder.goto(`${OLD}/__blank`);
  const pdfHash = await seeder.evaluate(seed, SEED);
  const oldBefore = await seeder.evaluate(inspect, DOC);
  await seeder.close();

  // 2. The move.
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`  page error: ${e.message}`));
  await page.goto(`${NEW}/`);
  const start = page.getByTestId('rd-move-start');
  await start.waitFor({ timeout: 20_000 });
  check(true, 'banner offers the move on responderbrief.com');
  const [popup] = await Promise.all([page.waitForEvent('popup'), start.click()]);
  check(new URL(popup.url()).origin === OLD && new URL(popup.url()).pathname === '/move', `popup opens ${OLD}/move (${popup.url()})`);
  const copy = popup.locator('[data-action=copy]');
  await copy.waitFor({ timeout: 20_000 });
  const listed = await popup.locator('ul.items').innerText();
  check(/Drawings on 1 fire/.test(listed), 'popup lists the drawings');
  check(/1 added map file · 9\.\d MB/.test(listed), 'popup lists the added map with its size');
  check(/1 offline fire/.test(listed) && /Mover Test, OR/.test(listed), 'popup lists the offline fire');
  check(/Settings/.test(listed), 'popup lists the settings');
  const reloaded = page.waitForEvent('load', { timeout: 30_000 });
  await copy.click();
  await page.locator('[data-phase=done]').waitFor({ timeout: 30_000 });
  check(true, 'app reports the move done');
  await reloaded;
  check(true, 'app reloads to load the moved data');

  const moved = await page.evaluate(inspect, DOC);
  check(moved.hash === pdfHash, 'the 9 MB PDF arrived byte for byte');
  for (const [p, size] of Object.entries(oldBefore.sizes)) check(moved.sizes[p] === size, `${p} arrived (${moved.sizes[p]} bytes)`);
  check(moved.drawings.length === 1 && moved.drawings[0] === `rd-draw:${FIRE_ID}`, 'drawings copied');
  check(moved.theme === 'light', 'setting copied');
  check(moved.authEmail === null, 'sign-in leftovers not copied');
  check(!!moved.done, 'move marked done');
  await page.getByText('Mover Test · OR').waitFor({ timeout: 15_000 });
  check(true, 'app lists the moved offline fire');
  check((await page.getByTestId('rd-move-start').count()) === 0, 'banner gone after the move');

  const oldPage = await context.newPage();
  await oldPage.goto(`${OLD}/__blank`);
  const oldAfter = await oldPage.evaluate(inspect, DOC);
  check(oldAfter.hash === pdfHash && JSON.stringify(oldAfter.sizes) === JSON.stringify(oldBefore.sizes), 'old origin still has everything');
  await oldPage.close();

  // 3. Another site can't drive the move page.
  const evil = await context.newPage();
  await evil.goto(`${EVIL}/`);
  await evil.evaluate(() => {
    window.got = [];
    addEventListener('message', (e) => window.got.push(e.data));
  });
  const [p1] = await Promise.all([
    evil.waitForEvent('popup'),
    evil.evaluate((u) => window.open(u, 'a'), `${OLD}/move?to=${encodeURIComponent(NEW)}`),
  ]);
  const [p2] = await Promise.all([
    evil.waitForEvent('popup'),
    evil.evaluate((u) => window.open(u, 'b'), `${OLD}/move?to=${encodeURIComponent(EVIL)}`),
  ]);
  // A forged welcome, sent the moment the page could be listening.
  await evil.evaluate(() => {
    const w = window.open('', 'a');
    const forged = { p: 'rd-move', v: 1, t: 'welcome', files: true, have: { packs: [], 'user-maps': [] }, freeBytes: null };
    for (let i = 0; i < 20; i++) setTimeout(() => w.postMessage(forged, '*'), i * 250);
  });
  await p2.getByText('choose “Bring my data”').waitFor({ timeout: 5_000 });
  check(true, 'move page refuses a receiver that is not responderbrief.com');
  await p1.getByText('choose “Bring my data”').waitFor({ timeout: 20_000 });
  check((await p1.locator('[data-action=copy]').count()) === 0, 'forged reply from another site does not start a move');
  const got = await evil.evaluate(() => window.got.filter((m) => m && m.p === 'rd-move').length);
  check(got === 0, `another site receives nothing from the move page (${got} messages)`);
} catch (err) {
  failures.push(err instanceof Error ? err.message.split('\n')[0] : String(err));
  console.log(`FAIL ${failures.at(-1)}`);
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`FAIL data mover: ${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('PASS data mover: incibrief.com data moves to responderbrief.com, and only there');
