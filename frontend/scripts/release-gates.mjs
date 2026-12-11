#!/usr/bin/env node
/**
 * Release gates (SEO plan, project 0.6): HTTP-level checks that a deployed
 * site still (1) shows the data the jobs ingest into Backblaze, (2) can sign
 * people in, and (3) can track GPS location. Run it against staging before a
 * change ships and against production right after:
 *
 *   node scripts/release-gates.mjs https://responderbrief.com
 *
 * Exit code 1 if any check FAILs. WARN lines are known gaps that don't block
 * (for example GitHub Pages answering deep links with a 404 status).
 *
 * Env: DATA_BASE_URL (default: the production B2 bucket),
 *      SETTLE_SECONDS (default 0: after a deploy, re-run the checks while any
 *      fails, for up to this many seconds),
 *      MAX_DATA_AGE_HOURS (default 3: the Cron Worker, project 1.11, starts
 *      the catalogs job every hour and a run takes about 15 minutes, so 3 h
 *      allows one missed run before this fails).
 */
import { readFileSync } from 'node:fs';

const site = new URL(process.argv[2] || process.env.SITE_URL || 'https://responderbrief.com');
const origin = site.origin;
const DATA = (process.env.DATA_BASE_URL || 'https://f005.backblazeb2.com/file/responder-debrief-data').replace(/\/$/, '');
const MAX_AGE_H = Number(process.env.MAX_DATA_AGE_HOURS || 3);
// An archived fire: its page must keep opening (and, after 1.2, answer 200).
const DEEP_LINK = '/fire/hagen-or-2026-07-17';

// The public Firebase web key, from the app's own config.
const config = readFileSync(new URL('../src/app/config.ts', import.meta.url), 'utf8');
const FIREBASE_KEY = /apiKey:\s*'([^']+)'/.exec(config)?.[1];

const results = [];
const record = (gate, status, check, detail = '') => results.push({ gate, status, check, detail });

async function check(gate, name, fn) {
  try {
    const out = await fn();
    if (out && typeof out === 'object' && 'warn' in out) record(gate, 'WARN', name, out.warn);
    else record(gate, 'PASS', name, out || '');
  } catch (err) {
    record(gate, 'FAIL', name, err instanceof Error ? err.message : String(err));
  }
}

const get = (url, init = {}) => fetch(url, { redirect: 'manual', ...init });
function expect(cond, message) {
  if (!cond) throw new Error(message);
}
const allows = (res, o) => {
  const v = res.headers.get('access-control-allow-origin');
  return v === '*' || v === o;
};
const ageHours = (iso) => (Date.now() - Date.parse(iso)) / 3_600_000;

const PROD = 'https://responderbrief.com';

/** Every check, once. Re-run as a whole while a fresh deploy settles. */
async function runAll() {
  results.length = 0;
  // ---------- the site itself ----------

  await check('site', 'home page serves the app', async () => {
    const res = await get(site.href);
    expect(res.status === 200, `status ${res.status}`);
    expect((await res.text()).includes('id="root"'), 'no #root in the HTML');
    return `200 from ${site.host}`;
  });

  await check('site', 'deep link opens the app', async () => {
    const res = await get(new URL(DEEP_LINK, site).href);
    const body = await res.text();
    expect(body.includes('id="root"'), `status ${res.status} without the app`);
    if (res.status !== 200) return { warn: `app served, but with status ${res.status} (Google drops non-200 pages; fixed by Cloudflare hosting)` };
    return '200';
  });

  await check('site', '/index.html for the offline shell', async () => {
    const res = await get(new URL('/index.html', site).href);
    // The service worker precaches /index.html and serves it for navigations
    // when offline; browsers reject a cached redirect there.
    if (res.status >= 300 && res.status < 400) {
      return { warn: `${res.status} → ${res.headers.get('location')}; the service worker re-wraps it (build-sw.mjs), check offline in a browser` };
    }
    expect(res.status === 200, `status ${res.status}`);
    return '200';
  });

  await check('site', 'service worker served', async () => {
    const res = await get(new URL('/sw.js', site).href);
    expect(res.status === 200, `status ${res.status}`);
    expect(/javascript/.test(res.headers.get('content-type') || ''), `content-type ${res.headers.get('content-type')}`);
    return `cache-control: ${res.headers.get('cache-control') || '(none)'}`;
  });

  // ---------- SEO (plan 1.3-1.7): served by the site Worker, edge/worker.ts ----------

  let sampleFirePath = null;

  await check('seo', 'robots.txt points at the sitemap', async () => {
    const res = await get(new URL('/robots.txt', site).href);
    expect(res.status === 200, `status ${res.status}`);
    expect(/^text\/plain/.test(res.headers.get('content-type') || ''), `content-type ${res.headers.get('content-type')}`);
    expect((await res.text()).includes(`Sitemap: ${PROD}/sitemap.xml`), 'no Sitemap line');
    return 'text/plain with Sitemap';
  });

  await check('seo', 'sitemaps list fire pages', async () => {
    const index = await get(new URL('/sitemap.xml', site).href);
    expect(index.status === 200, `sitemap.xml status ${index.status}`);
    expect(/xml/.test(index.headers.get('content-type') || ''), `content-type ${index.headers.get('content-type')}`);
    expect((await index.text()).includes(`${PROD}/sitemaps/fires.xml`), 'index lacks fires.xml');
    const fires = await get(new URL('/sitemaps/fires.xml', site).href);
    expect(fires.status === 200, `fires.xml status ${fires.status}`);
    const locs = [...(await fires.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.length > 0, 'no fire URLs');
    expect(locs.every((l) => l.startsWith(`${PROD}/fire/`)), `unexpected URL ${locs.find((l) => !l.startsWith(`${PROD}/fire/`))}`);
    sampleFirePath = new URL(locs[0]).pathname;
    return `${locs.length} fire URLs`;
  });

  await check('seo', 'fire page has its own title and canonical', async () => {
    expect(sampleFirePath, 'no fire URL from the sitemap');
    const res = await get(new URL(sampleFirePath, site).href);
    expect(res.status === 200, `status ${res.status}`);
    const html = await res.text();
    expect(html.includes('id="root"'), 'not the app');
    const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
    expect(canonical === `${PROD}${sampleFirePath}`, `canonical ${canonical}`);
    const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] || '';
    expect(title && title !== 'Responder Brief', `title "${title}"`);
    return title;
  });

  await check('seo', 'duplicate URLs 301 to one spelling', async () => {
    for (const [from, to] of [['/release-notes', '/release_notes'], ['/sources/', '/sources']]) {
      const res = await get(new URL(from, site).href);
      expect(res.status === 301, `${from}: status ${res.status}`);
      expect(res.headers.get('location') === to, `${from} → ${res.headers.get('location')}`);
    }
    return '/release-notes, /sources/';
  });

  await check('seo', 'utility pages are noindex', async () => {
    const res = await get(new URL('/account', site).href);
    expect(res.status === 200, `status ${res.status}`);
    expect(/noindex/.test(res.headers.get('x-robots-tag') || ''), `x-robots-tag ${res.headers.get('x-robots-tag')}`);
    return '/account noindex';
  });

  await check('seo', 'production pages are indexable', async () => {
    if (origin !== PROD) return 'skipped (not production)';
    for (const path of ['/', sampleFirePath].filter(Boolean)) {
      const res = await get(new URL(path, site).href);
      const html = await res.text();
      expect(!/noindex/.test(res.headers.get('x-robots-tag') || ''), `${path}: x-robots-tag ${res.headers.get('x-robots-tag')}`);
      expect(!/<meta name="robots" content="[^"]*noindex/.test(html), `${path}: robots meta noindex`);
    }
    return `/ and ${sampleFirePath}`;
  });

  // ---------- gate 1: ingest into Backblaze shows up on the site ----------

  let catalog;
  await check('1 data', 'catalog.json readable from the site', async () => {
    const res = await get(`${DATA}/catalogs/catalog.json`, { headers: { Origin: origin } });
    expect(res.status === 200, `status ${res.status}`);
    expect(allows(res, origin), `B2 doesn't allow ${origin} (access-control-allow-origin: ${res.headers.get('access-control-allow-origin')})`);
    catalog = await res.json();
    expect(Array.isArray(catalog.fires) && catalog.fires.length > 0, 'no fires in the catalog');
    return `${catalog.fires.length} fires, schema ${catalog.schema_version}`;
  });

  await check('1 data', 'incident maps reachable', async () => {
    const fire = catalog?.fires.find((f) => f.has_incident_maps && f.incident_manifest);
    expect(fire, 'no fire with incident maps in the catalog');
    const res = await get(`${DATA}/${fire.incident_manifest.replace(/^\//, '')}`, { headers: { Origin: origin } });
    expect(res.status === 200, `manifest status ${res.status}`);
    expect(allows(res, origin), `B2 doesn't allow ${origin} for the manifest`);
    return `${fire.name}: ${fire.incident_map_count} maps`;
  });

  await check('1 data', 'ingest heartbeat (health.json)', async () => {
    const res = await get(`${DATA}/catalogs/health.json`);
    expect(res.status === 200, `status ${res.status}`);
    const h = await res.json();
    expect(h.mirror?.ok === true, `mirror.ok is ${h.mirror?.ok}: ${h.mirror?.note || ''}`);
    expect(h.catalogs?.ok === true, `catalogs.ok is ${h.catalogs?.ok}: ${h.catalogs?.note || ''}`);
    const age = ageHours(h.catalogs.finished_at);
    expect(age <= MAX_AGE_H, `catalogs last finished ${age.toFixed(1)} h ago (limit ${MAX_AGE_H} h)`);
    return `catalogs ${age.toFixed(1)} h ago, mirror ${ageHours(h.mirror.finished_at).toFixed(1)} h ago`;
  });

  // ---------- gate 2: sign-in ----------

  for (const page of ['handler', 'iframe']) {
    await check('2 sign-in', `/__/auth/${page} served`, async () => {
      const res = await get(new URL(`/__/auth/${page}`, site).href);
      expect(res.status === 200, `status ${res.status}`);
      expect(/text\/html/.test(res.headers.get('content-type') || ''), `content-type ${res.headers.get('content-type')}`);
      expect(!(await res.text()).includes('id="root"'), 'served the app instead of the sign-in helper');
      return '200 HTML';
    });
  }

  await check('2 sign-in', '/__/firebase/init.json valid', async () => {
    const res = await get(new URL('/__/firebase/init.json', site).href);
    expect(res.status === 200, `status ${res.status}`);
    const init = await res.json();
    expect(init.projectId === 'responder-brief', `projectId ${init.projectId}`);
    return `authDomain ${init.authDomain}`;
  });

  await check('2 sign-in', 'domain authorized in Firebase', async () => {
    expect(FIREBASE_KEY, 'Firebase key not found in src/app/config.ts');
    const res = await fetch(
      `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${FIREBASE_KEY}`,
      { headers: { Referer: `${origin}/` } },
    );
    const cfg = await res.json();
    expect(res.ok, `status ${res.status}: ${cfg.error?.message || ''}`);
    expect(cfg.authorizedDomains.includes(site.hostname), `${site.hostname} not in [${cfg.authorizedDomains.join(', ')}]`);
    return site.hostname;
  });

  // ---------- gate 3: GPS location ----------

  await check('3 GPS', 'served over HTTPS (browsers allow location only on secure sites)', async () => {
    expect(site.protocol === 'https:' || site.hostname === 'localhost', site.protocol);
    return 'https';
  });

  await check('3 GPS', 'no header blocks geolocation', async () => {
    const res = await get(site.href);
    const pp = res.headers.get('permissions-policy') || res.headers.get('feature-policy') || '';
    expect(!/geolocation=\(\)|geolocation 'none'/.test(pp), `permissions-policy: ${pp}`);
    return pp ? `permissions-policy: ${pp}` : 'no permissions-policy header';
  });

  await check('3 GPS', 'GPS Insight accepts requests from the site', async () => {
    const res = await fetch('https://api.gpsinsight.com/v2/userauth/login', {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
    });
    expect(res.status < 300, `preflight status ${res.status}`);
    expect(allows(res, origin), `access-control-allow-origin: ${res.headers.get('access-control-allow-origin')}`);
    return `allow-origin ${res.headers.get('access-control-allow-origin')}`;
  });
}

// A new Worker version takes a few seconds to reach every Cloudflare
// location, so right after a deploy some answers still come from the old
// one. SETTLE_SECONDS (set by the deploy workflow) re-runs the suite while
// anything fails, for up to that long.
const SETTLE_S = Number(process.env.SETTLE_SECONDS || 0);
const RETRY_S = 15;
const startedAt = Date.now();
await runAll();
for (;;) {
  const failing = results.filter((r) => r.status === 'FAIL');
  if (failing.length === 0 || (Date.now() - startedAt) / 1000 + RETRY_S > SETTLE_S) break;
  console.log(`${failing.length} failing (${failing.map((r) => r.check).join('; ')}); retrying in ${RETRY_S} s while the deploy settles.`);
  await new Promise((r) => setTimeout(r, RETRY_S * 1000));
  await runAll();
}

// ---------- report ----------

const width = Math.max(...results.map((r) => r.check.length));
console.log(`Release gates for ${origin} (data: ${DATA})\n`);
for (const r of results) console.log(`${r.status.padEnd(4)}  ${r.gate.padEnd(9)}  ${r.check.padEnd(width)}  ${r.detail}`);
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} passed or warned; ${failed} failed.`);
process.exit(failed ? 1 : 0);
