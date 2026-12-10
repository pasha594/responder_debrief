#!/usr/bin/env node
/**
 * Offline shell check (release gate, SEO plan 0.6). Serves a built dist/ the
 * way Cloudflare's static assets do (app routes fall back to index.html, and
 * /index.html redirects to /), lets the service worker install, goes offline,
 * and opens a fire page. Crews rely on this in the field.
 *
 *   node e2e/offline-shell.mjs dist
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const dist = resolve(process.argv[2] || 'dist');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

const server = createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/index.html') {
    res.writeHead(307, { Location: '/' });
    res.end();
    return;
  }
  let file = join(dist, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

const browser = await chromium.launch();
let failure = '';
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled by the service worker
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) throw new Error('service worker never took control');
  await context.setOffline(true);
  await page.goto(`${base}/fire/hagen-or-2026-07-17`);
  await page.waitForSelector('#root *', { timeout: 15_000 });
} catch (err) {
  failure = err instanceof Error ? err.message.split('\n')[0] : String(err);
} finally {
  await browser.close();
  server.close();
}

if (failure) {
  console.error(`FAIL offline shell: ${failure}`);
  process.exit(1);
}
console.log('PASS offline shell: a fire page opens offline from the service worker');
