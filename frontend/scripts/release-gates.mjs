#!/usr/bin/env node
/**
 * Release gates (SEO plan, project 0.6): HTTP-level checks that a deployed
 * site still (1) shows the data the jobs ingest into Backblaze, (2) can sign
 * people in, and (3) can track GPS location. Run it against staging before a
 * change ships and against production right after:
 *
 *   node scripts/release-gates.mjs https://incibrief.com
 *
 * Exit code 1 if any check FAILs. WARN lines are known gaps that don't block
 * (for example GitHub Pages answering deep links with a 404 status).
 *
 * Env: DATA_BASE_URL (default: the production B2 bucket),
 *      MAX_DATA_AGE_HOURS (default 18: GitHub drops scheduled runs, so the
 *      data jobs drift 8–15 h apart today; tighten once project 1.11 lands).
 */
import { readFileSync } from 'node:fs';

const site = new URL(process.argv[2] || process.env.SITE_URL || 'https://incibrief.com');
const origin = site.origin;
const DATA = (process.env.DATA_BASE_URL || 'https://f005.backblazeb2.com/file/responder-debrief-data').replace(/\/$/, '');
const MAX_AGE_H = Number(process.env.MAX_DATA_AGE_HOURS || 18);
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

await check('site', 'data mover page served (/move)', async () => {
  // docs/seo-plan.md 1.12: the page that hands incibrief.com's saved data
  // to responderbrief.com. The redirect rule must leave it alone.
  const res = await get(new URL('/move', site).href);
  expect(res.status === 200, `status ${res.status}`);
  expect((await res.text()).includes('data-move-page'), 'not the move page (the app shell instead?)');
  return '200';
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

// ---------- report ----------

const width = Math.max(...results.map((r) => r.check.length));
console.log(`Release gates for ${origin} (data: ${DATA})\n`);
for (const r of results) console.log(`${r.status.padEnd(4)}  ${r.gate.padEnd(9)}  ${r.check.padEnd(width)}  ${r.detail}`);
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} passed or warned; ${failed} failed.`);
process.exit(failed ? 1 : 0);
