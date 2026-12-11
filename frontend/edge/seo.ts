/**
 * Pure pieces of the site Worker (edge/worker.ts): redirects, robots.txt and
 * sitemaps (SEO plan 1.4, 1.7). No Workers APIs here, so Vitest covers it.
 */
import type { CatalogFire, FireSummary } from '../src/api/types';
import { fireKey } from '../src/api/fireKey';
import { slugToUrlId } from '../src/app/fireUrl';
import { fireFacts, fireLastmod, firePath, shouldIndexFire, type StaticPage } from '../src/seo/head';

/** Old spellings of app routes (the app still reads them; search engines get one URL). */
const ALIASES: Record<string, string> = {
  '/release-notes': '/release_notes',
  '/privacy-policy': '/privacy',
  '/terms-of-use': '/terms',
};

/**
 * Where a path should 301 to, or null. Drops trailing slashes and maps the
 * old spellings; the caller keeps the query string.
 */
export function redirectPath(pathname: string): string | null {
  let p = pathname;
  if (p.length > 1 && p.endsWith('/')) p = p.replace(/\/+$/, '') || '/';
  p = ALIASES[p] ?? p;
  return p === pathname ? null : p;
}

/** App pages answered with index.html plus head tags. */
const STATIC_ROUTES: Record<string, StaticPage> = {
  '/': 'directory',
  '/sources': 'sources',
  '/release_notes': 'release_notes',
  '/privacy': 'privacy',
  '/terms': 'terms',
  '/health': 'health',
  '/account': 'account',
  '/s': 'share',
};

export type PageRoute = { kind: 'static'; page: StaticPage } | { kind: 'fire'; id: string };

export function pageRoute(pathname: string): PageRoute | null {
  const page = STATIC_ROUTES[pathname];
  if (page) return { kind: 'static', page };
  const m = /^\/fire\/([^/]+)$/.exec(pathname);
  if (!m) return null;
  let id = m[1];
  try {
    id = decodeURIComponent(id);
  } catch {
    // keep the raw segment
  }
  return { kind: 'fire', id };
}

/** The fires index and catalog, keyed for lookups. */
export interface SiteData {
  fires: FireSummary[];
  catalogByKey: Map<string, CatalogFire>;
  byUrlId: Map<string, FireSummary>;
  byKey: Map<string, FireSummary>;
  /** When the data was loaded (ms). */
  loadedAt: number;
}

export function buildSiteData(fires: FireSummary[], catalog: CatalogFire[] | null, now = Date.now()): SiteData {
  const catalogByKey = new Map<string, CatalogFire>();
  for (const c of catalog ?? []) {
    const k = fireKey(c?.cornea_id);
    if (k) catalogByKey.set(k, c);
  }
  const byUrlId = new Map<string, FireSummary>();
  const byKey = new Map<string, FireSummary>();
  for (const f of fires) {
    const k = fireKey(f?.cornea_id);
    if (!k || byKey.has(k)) continue;
    byKey.set(k, f);
    if (f.unique_slug) byUrlId.set(slugToUrlId(f.unique_slug), f);
  }
  return { fires: [...byKey.values()], catalogByKey, byUrlId, byKey, loadedAt: now };
}

/** A fire by URL id: the readable slug (any case) or the cornea_id GUID. */
export function findFire(data: SiteData, id: string): FireSummary | null {
  const bySlug = data.byUrlId.get(id.toLowerCase());
  if (bySlug) return bySlug;
  const k = fireKey(id);
  return (k && data.byKey.get(k)) || null;
}

export function catalogFor(data: SiteData, f: FireSummary): CatalogFire | null {
  const k = fireKey(f.cornea_id);
  return (k && data.catalogByKey.get(k)) || null;
}

export function robotsTxt(origin: string): string {
  return [
    '# Responder Brief',
    'User-agent: *',
    'Allow: /',
    // Firebase's sign-in helper pages.
    'Disallow: /__/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';

export interface SitemapUrl {
  loc: string;
  lastmod?: string | null;
}

export function urlsetXml(urls: SitemapUrl[]): string {
  const body = urls
    .map((u) => `  <url><loc>${xmlEscape(u.loc)}</loc>${u.lastmod ? `<lastmod>${xmlEscape(u.lastmod)}</lastmod>` : ''}</url>`)
    .join('\n');
  return `${XML_HEAD}<urlset xmlns="${NS}">\n${body}\n</urlset>\n`;
}

export function sitemapIndexXml(maps: SitemapUrl[]): string {
  const body = maps
    .map((m) => `  <sitemap><loc>${xmlEscape(m.loc)}</loc>${m.lastmod ? `<lastmod>${xmlEscape(m.lastmod)}</lastmod>` : ''}</sitemap>`)
    .join('\n');
  return `${XML_HEAD}<sitemapindex xmlns="${NS}">\n${body}\n</sitemapindex>\n`;
}

/** Indexable static pages (utility routes are noindex, so not listed). */
export const SITEMAP_PAGES = ['/', '/sources', '/release_notes', '/privacy', '/terms'];

export function pagesSitemap(origin: string): string {
  return urlsetXml(SITEMAP_PAGES.map((p) => ({ loc: `${origin}${p}` })));
}

/** Active fires that pass the index policy, newest change first. */
export function fireSitemapUrls(data: SiteData, origin: string): SitemapUrl[] {
  const out: SitemapUrl[] = [];
  for (const f of data.fires) {
    if (!f.unique_slug || f.active === false) continue;
    const c = catalogFor(data, f);
    if (!shouldIndexFire(fireFacts(f, c))) continue;
    out.push({ loc: `${origin}${firePath(f)}`, lastmod: fireLastmod(f, c) });
  }
  return out.sort((a, b) => (b.lastmod ?? '').localeCompare(a.lastmod ?? ''));
}

export function sitemapIndex(data: SiteData | null, origin: string): string {
  const fireUrls = data ? fireSitemapUrls(data, origin) : [];
  return sitemapIndexXml([
    { loc: `${origin}/sitemaps/pages.xml` },
    { loc: `${origin}/sitemaps/fires.xml`, lastmod: fireUrls[0]?.lastmod ?? null },
  ]);
}
