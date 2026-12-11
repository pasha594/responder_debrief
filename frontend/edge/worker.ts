/**
 * The site Worker in front of the static app (SEO plan 1.3–1.7). It runs
 * only for the paths in wrangler.jsonc's `assets.run_worker_first`; every
 * other request (scripts, styles, icons, /__/auth/*, sw.js) goes straight to
 * the static assets as before.
 *
 *  - /robots.txt, /sitemap.xml, /sitemaps/{pages,fires}.xml
 *  - 301s: trailing slashes, old route spellings, GUID fire links → slug
 *  - app pages: index.html with a per-page <title>, description, canonical
 *    and, for utility routes and thin prescribed burns, `noindex, follow`
 *
 * Anything unexpected falls back to the plain static answer, so a bug here
 * can't take the app down.
 */
import type { CatalogFire, FireSummary, FiresListResponse } from '../src/api/types';
import { fireHead, SITE_NAME, SITE_ORIGIN, staticHead, type Head } from '../src/seo/head';
import {
  buildSiteData,
  catalogFor,
  fireSitemapUrls,
  findFire,
  pageRoute,
  pagesSitemap,
  redirectPath,
  robotsTxt,
  sitemapIndex,
  urlsetXml,
  type SiteData,
} from './seo';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  SITE_ORIGIN?: string;
  FIRE_API?: string;
  DATA_BASE_URL?: string;
  /** "true" on staging: every answer carries X-Robots-Tag: noindex. */
  NOINDEX_ALL?: string;
}

const FIRE_API = 'https://fire-api-prod.web.app';
const DATA_BASE_URL = 'https://f005.backblazeb2.com/file/responder-debrief-data';
const INDEX_FIELDS =
  'cornea_id,unique_slug,post_title,acres,containment,state,firetype,created_on,last_updated,poly_last_updated,active';
/** How long an isolate reuses the fires index and catalog. */
const DATA_TTL_MS = 5 * 60_000;
/** A fire page waits this long for data before serving generic head tags. */
const PAGE_DATA_WAIT_MS = 1500;

type CfInit = RequestInit & { cf?: { cacheTtl?: number; cacheEverything?: boolean } };

async function getJson<T>(url: string, timeoutMs: number): Promise<T> {
  const init: CfInit = {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json', 'User-Agent': 'responder-brief-site' },
    cf: { cacheTtl: 300, cacheEverything: true },
  };
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} for ${url.slice(0, 100)}`);
  return (await res.json()) as T;
}

async function fetchFires(api: string): Promise<FireSummary[]> {
  const base = `${api}/fires?active=true&limit=1000&fields=${INDEX_FIELDS}`;
  const first = await getJson<FiresListResponse>(base, 6000);
  const fires = [...(first.fires ?? [])];
  const step = fires.length;
  const total = first.pagination?.total ?? 0;
  for (let off = step; step > 0 && off < total && off < step * 5; off += step) {
    const page = await getJson<FiresListResponse>(`${base}&offset=${off}`, 6000).catch(() => null);
    fires.push(...(page?.fires ?? []));
  }
  return fires;
}

let cache: { at: number; data: Promise<SiteData> } | null = null;

/** Fires index (required) and catalog (optional), memoized per isolate. */
export function loadSiteData(env: Env): Promise<SiteData> {
  if (cache && Date.now() - cache.at < DATA_TTL_MS) return cache.data;
  const data = (async () => {
    const [fires, catalog] = await Promise.all([
      fetchFires(env.FIRE_API || FIRE_API),
      getJson<{ fires?: CatalogFire[] }>(`${env.DATA_BASE_URL || DATA_BASE_URL}/catalogs/catalog.json`, 6000)
        .then((c) => c.fires ?? null)
        .catch(() => null),
    ]);
    if (fires.length === 0) throw new Error('empty fires index');
    return buildSiteData(fires, catalog);
  })();
  const entry = { at: Date.now(), data };
  cache = entry;
  data.catch(() => {
    if (cache === entry) cache = null;
  });
  return data;
}

/** Test hook: forget the memoized data. */
export function resetSiteDataCache(): void {
  cache = null;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const htmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function robotsHeader(res: Response, env: Env, noindex: boolean): Response {
  if (env.NOINDEX_ALL === 'true') res.headers.set('X-Robots-Tag', 'noindex');
  else if (noindex) res.headers.set('X-Robots-Tag', 'noindex, follow');
  return res;
}

function text(body: string, type: string, env: Env, maxAge: number, status = 200): Response {
  const res = new Response(body, {
    status,
    headers: { 'Content-Type': type, 'Cache-Control': `public, max-age=${maxAge}` },
  });
  return robotsHeader(res, env, false);
}

function redirect(location: string): Response {
  return new Response(null, { status: 301, headers: { Location: location, 'Cache-Control': 'public, max-age=3600' } });
}

/** The tags appended to <head>; the old description/og tags are removed. */
export function headBlock(head: Head, origin: string): string {
  const canonical = head.path ? `${origin}${head.path}` : null;
  return [
    canonical && `<link rel="canonical" href="${htmlEscape(canonical)}" />`,
    `<meta name="description" content="${htmlEscape(head.description)}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${htmlEscape(head.title)}" />`,
    `<meta property="og:description" content="${htmlEscape(head.description)}" />`,
    canonical && `<meta property="og:url" content="${htmlEscape(canonical)}" />`,
    head.noindex && '<meta name="robots" content="noindex, follow" />',
  ]
    .filter(Boolean)
    .join('\n    ');
}

async function appPage(request: Request, env: Env, head: Head): Promise<Response> {
  // The app shell is index.html, served for "/". Conditional headers are
  // dropped: one ETag would otherwise cover pages with different tags.
  const headers = new Headers(request.headers);
  headers.delete('If-None-Match');
  headers.delete('If-Modified-Since');
  const shell = await env.ASSETS.fetch(new Request(new URL('/', request.url), { method: request.method, headers }));
  if (!shell.ok || !(shell.headers.get('Content-Type') || '').includes('text/html')) return shell;
  const remove = { element: (e: HTMLRewriterElement) => e.remove() };
  const rewritten = new HTMLRewriter()
    .on('title', { element: (e) => e.setInnerContent(head.title) })
    .on('meta[name="description"]', remove)
    .on('meta[property="og:title"]', remove)
    .on('meta[property="og:description"]', remove)
    .on('head', { element: (e) => e.append(`  ${headBlock(head, env.SITE_ORIGIN || SITE_ORIGIN)}\n  `, { html: true }) })
    .transform(shell);
  const res = new Response(rewritten.body, rewritten);
  res.headers.delete('ETag');
  return robotsHeader(res, env, head.noindex);
}

/** Head tags for a fire nobody can look up right now (archived, or data slow). */
function genericFireHead(id: string): Head {
  const guid = /^\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?$/i.test(id);
  return {
    title: `Wildfire Map, Incident Maps & Perimeter | ${SITE_NAME}`,
    description: staticHead('directory').description,
    path: `/fire/${encodeURIComponent(guid ? id : id.toLowerCase())}`,
    noindex: false,
  };
}

export async function handle(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request);
  const url = new URL(request.url);
  const origin = env.SITE_ORIGIN || SITE_ORIGIN;

  const to = redirectPath(url.pathname);
  if (to) return redirect(`${to}${url.search}`);

  switch (url.pathname) {
    case '/robots.txt':
      return text(robotsTxt(origin), 'text/plain; charset=utf-8', env, 3600);
    case '/sitemap.xml':
      return text(sitemapIndex(await loadSiteData(env), origin), 'application/xml; charset=utf-8', env, 900);
    case '/sitemaps/pages.xml':
      return text(pagesSitemap(origin), 'application/xml; charset=utf-8', env, 3600);
    case '/sitemaps/fires.xml':
      return text(urlsetXml(fireSitemapUrls(await loadSiteData(env), origin)), 'application/xml; charset=utf-8', env, 900);
  }
  if (url.pathname.startsWith('/sitemaps/')) return text('Not found\n', 'text/plain; charset=utf-8', env, 300, 404);

  const route = pageRoute(url.pathname);
  if (!route) return env.ASSETS.fetch(request);
  if (route.kind === 'static') return appPage(request, env, staticHead(route.page));

  const data = await withTimeout(loadSiteData(env), PAGE_DATA_WAIT_MS);
  const fire = data ? findFire(data, route.id) : null;
  if (!data || !fire) return appPage(request, env, genericFireHead(route.id));
  const head = fireHead(fire, catalogFor(data, fire));
  // GUID links and other spellings of a known fire move to its slug URL.
  // Compared decoded: a client that writes ' as %27 must not loop.
  if (head.path && safeDecode(head.path) !== safeDecode(url.pathname)) return redirect(`${head.path}${url.search}`);
  return appPage(request, env, head);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handle(request, env);
    } catch (err) {
      console.error('site worker:', err instanceof Error ? err.message : err);
      // Sitemaps without data: tell crawlers to come back, never an empty list.
      const path = new URL(request.url).pathname;
      if (path === '/sitemap.xml' || path.startsWith('/sitemaps/')) {
        const res = text('Fire data is unavailable; try again shortly.\n', 'text/plain; charset=utf-8', env, 60, 503);
        res.headers.set('Retry-After', '300');
        return res;
      }
      return env.ASSETS.fetch(request);
    }
  },
};
