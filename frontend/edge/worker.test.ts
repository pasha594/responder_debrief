import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { handle, headBlock, resetSiteDataCache, type Env } from './worker';
import { buildSiteData, fireSitemapUrls, findFire, pageRoute, redirectPath, robotsTxt } from './seo';
import type { CatalogFire, FireSummary } from '../src/api/types';

const ORIGIN = 'https://responderbrief.com';

const fire = (over: Partial<FireSummary>): FireSummary => ({
  cornea_id: '{00000000-0000-0000-0000-000000000001}',
  unique_slug: '2026-08-05-NM-Frijoles',
  post_title: 'Frijoles',
  fire_coordinates: null,
  acres: 1000,
  containment: 10,
  state: 'NM',
  firetype: 'Wildfire',
  created_on: '2026-08-05T00:00:00Z',
  last_updated: '2026-12-11T10:00:00Z',
  poly_last_updated: null,
  active: true,
  ...over,
});

const FIRES: FireSummary[] = [
  fire({}),
  fire({
    cornea_id: '{00000000-0000-0000-0000-000000000002}',
    unique_slug: '2026-12-07-NM-San-Antonio-Pile-Rx',
    post_title: 'San Antonio Pile Rx',
    firetype: 'Prescribed',
    acres: 5,
    last_updated: '2026-12-11T12:00:00Z',
  }),
  fire({
    cornea_id: '{00000000-0000-0000-0000-000000000003}',
    unique_slug: '2026-12-01-OR-Unit-9',
    post_title: 'Unit 9',
    firetype: 'Prescribed',
    acres: 40,
    last_updated: '2026-12-11T09:00:00Z',
  }),
];
// Unit 9's incident maps put it in the sitemap despite its size.
const CATALOG = [{ cornea_id: '00000000-0000-0000-0000-000000000003', has_incident_maps: true, incident_map_count: 2 }] as CatalogFire[];

describe('redirectPath', () => {
  it('drops trailing slashes and maps old spellings', () => {
    expect(redirectPath('/sources/')).toBe('/sources');
    expect(redirectPath('/fire/x//')).toBe('/fire/x');
    expect(redirectPath('/release-notes')).toBe('/release_notes');
    expect(redirectPath('/release-notes/')).toBe('/release_notes');
    expect(redirectPath('/privacy-policy')).toBe('/privacy');
    expect(redirectPath('/terms-of-use')).toBe('/terms');
    expect(redirectPath('//')).toBe('/');
  });

  it('leaves canonical paths alone', () => {
    for (const p of ['/', '/sources', '/release_notes', '/fire/frijoles-nm-2026-08-05', '/robots.txt']) {
      expect(redirectPath(p)).toBeNull();
    }
  });
});

describe('pageRoute', () => {
  it('knows the app pages', () => {
    expect(pageRoute('/')).toEqual({ kind: 'static', page: 'directory' });
    expect(pageRoute('/s')).toEqual({ kind: 'static', page: 'share' });
    expect(pageRoute('/fire/%7Babc%7D')).toEqual({ kind: 'fire', id: '{abc}' });
    expect(pageRoute('/fire/%E0%A4%A')).toEqual({ kind: 'fire', id: '%E0%A4%A' });
    expect(pageRoute('/fire/a/b')).toBeNull();
    expect(pageRoute('/nope')).toBeNull();
  });
});

describe('site data', () => {
  const data = buildSiteData(FIRES, CATALOG);

  it('finds fires by slug in any case, or by GUID in any form', () => {
    expect(findFire(data, 'frijoles-nm-2026-08-05')?.post_title).toBe('Frijoles');
    expect(findFire(data, 'FRIJOLES-NM-2026-08-05')?.post_title).toBe('Frijoles');
    expect(findFire(data, '{00000000-0000-0000-0000-000000000002}')?.post_title).toBe('San Antonio Pile Rx');
    expect(findFire(data, '00000000-0000-0000-0000-000000000002')?.post_title).toBe('San Antonio Pile Rx');
    expect(findFire(data, 'hagen-or-2026-07-17')).toBeNull();
  });

  it('lists indexable fires only, newest change first', () => {
    expect(fireSitemapUrls(data, ORIGIN)).toEqual([
      { loc: `${ORIGIN}/fire/frijoles-nm-2026-08-05`, lastmod: '2026-12-11T10:00:00Z' },
      { loc: `${ORIGIN}/fire/unit-9-or-2026-12-01`, lastmod: '2026-12-11T09:00:00Z' },
    ]);
  });

  it('robots.txt points at the sitemap and blocks only the sign-in helper', () => {
    const txt = robotsTxt(ORIGIN);
    expect(txt).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    expect(txt).toContain('Disallow: /__/');
    expect(txt).not.toMatch(/Disallow: \/(s|account|health)\b/);
  });
});

describe('headBlock', () => {
  it('escapes values and adds robots only when asked', () => {
    const html = headBlock({ title: 'A "B" <C>', description: 'x & y', path: '/fire/a', noindex: true }, ORIGIN);
    expect(html).toContain('<link rel="canonical" href="https://responderbrief.com/fire/a" />');
    expect(html).toContain('content="A &quot;B&quot; &lt;C&gt;"');
    expect(html).toContain('content="x &amp; y"');
    expect(html).toContain('<meta name="robots" content="noindex, follow" />');
    expect(headBlock({ title: 't', description: 'd', path: null, noindex: false }, ORIGIN)).not.toMatch(/canonical|robots/);
  });
});

describe('handle', () => {
  const assets = vi.fn(async (req: Request) => new Response(`asset ${new URL(req.url).pathname}`));
  const env: Env = { ASSETS: { fetch: assets }, SITE_ORIGIN: ORIGIN };
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/fires?')) return Response.json({ fires: FIRES, pagination: { total: FIRES.length } });
    if (url.endsWith('/catalogs/catalog.json')) return Response.json({ fires: CATALOG });
    return new Response('nope', { status: 404 });
  });

  beforeEach(() => {
    resetSiteDataCache();
    assets.mockClear();
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const get = (path: string, init?: RequestInit) => handle(new Request(`https://staging.example${path}`, init), env);

  it('301s duplicates and keeps the query', async () => {
    const res = await get('/privacy-policy/?a=1');
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('/privacy?a=1');
  });

  it('301s a GUID fire link to its slug URL', async () => {
    const res = await get('/fire/%7B00000000-0000-0000-0000-000000000001%7D?layers=ir');
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('/fire/frijoles-nm-2026-08-05?layers=ir');
  });

  it('does not bounce a slug that differs only in percent-encoding', async () => {
    const env2: Env = { ...env, ASSETS: { fetch: async () => new Response('<html><head></head></html>', { headers: { 'Content-Type': 'text/html' } }) } };
    // Stop before the HTML rewrite (no HTMLRewriter under Node): a redirect
    // would be returned before it is needed.
    vi.stubGlobal('HTMLRewriter', class {
      on() { return this; }
      transform(r: Response) { return r; }
    });
    FIRES.push(fire({ cornea_id: '{00000000-0000-0000-0000-000000000004}', unique_slug: "2026-07-17-OR-Pat's-Cabin" }));
    try {
      const res = await handle(new Request("https://x/fire/pat%27s-cabin-or-2026-07-17"), env2);
      expect(res.status).toBe(200);
      const upper = await handle(new Request("https://x/fire/PAT'S-CABIN-OR-2026-07-17"), env2);
      expect(upper.status).toBe(301);
    } finally {
      FIRES.pop();
    }
  });

  it('serves robots.txt as plain text', async () => {
    const res = await get('/robots.txt');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
  });

  it('serves the sitemap index and the fire sitemap from the live data', async () => {
    const index = await get('/sitemap.xml');
    expect(index.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
    const xml = await index.text();
    expect(xml).toContain(`<loc>${ORIGIN}/sitemaps/fires.xml</loc><lastmod>2026-12-11T10:00:00Z</lastmod>`);
    expect(xml).toContain(`<loc>${ORIGIN}/sitemaps/pages.xml</loc>`);
    const fires = await (await get('/sitemaps/fires.xml')).text();
    expect(fires).toContain('/fire/frijoles-nm-2026-08-05');
    expect(fires).not.toContain('san-antonio');
    // One fetch of each source, reused for the second request.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('answers 503, not an empty sitemap, when the fire data is down', async () => {
    fetchMock.mockImplementation(async () => new Response('down', { status: 502 }));
    const res = await worker.fetch(new Request('https://x/sitemaps/fires.xml'), env);
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('300');
  });

  it('marks everything noindex on staging', async () => {
    const res = await handle(new Request('https://x/robots.txt'), { ...env, NOINDEX_ALL: 'true' });
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it('passes other methods and unknown paths to the assets', async () => {
    expect(await (await get('/fire/x', { method: 'POST' })).text()).toBe('asset /fire/x');
    expect(await (await get('/nope')).text()).toBe('asset /nope');
    expect((await get('/sitemaps/other.xml')).status).toBe(404);
  });
});
