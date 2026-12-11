/**
 * Titles, descriptions, canonical URLs and the index policy (SEO plan 1.5,
 * 1.6, 1.7). Pure: the edge Worker (edge/worker.ts) puts these into the HTML
 * it serves, and the app applies the same values when the route changes in
 * the browser, so the two never disagree.
 */
import type { CatalogFire, FireSummary } from '../api/types';
import { isPrescribed } from '../api/fireFields';
import { slugToUrlId } from '../app/fireUrl';

/** Canonical URLs always name the production site, whichever host served. */
export const SITE_ORIGIN = 'https://responderbrief.com';
export const SITE_NAME = 'Responder Brief';

export interface Head {
  title: string;
  description: string;
  /** Canonical path on SITE_ORIGIN, no query string. Null: no canonical. */
  path: string | null;
  /** `noindex, follow`: kept out of search results, links still followed. */
  noindex: boolean;
}

const DEFAULT_DESCRIPTION =
  'Wildfire situational awareness for responders: incident maps, perimeters, hotspots, and forecasts all in one place.';

/** Routes with fixed head tags (everything but fire pages). */
export type StaticPage =
  | 'directory'
  | 'sources'
  | 'release_notes'
  | 'privacy'
  | 'terms'
  | 'health'
  | 'account'
  | 'share';

const STATIC: Record<StaticPage, Head> = {
  directory: {
    title: 'Responder Brief: Wildfire Incident Maps, IR and Spread Forecasts for Responders',
    description:
      'Every active US wildfire with incident-team maps (IAP, operations, IR), perimeters, hotspots and spread forecasts, for fire crews and responders. Works offline.',
    path: '/',
    noindex: false,
  },
  sources: {
    title: `Data Sources | ${SITE_NAME}`,
    description: 'Where Responder Brief gets its fire data, incident maps, perimeters, hotspots and forecasts, and how often each updates.',
    path: '/sources',
    noindex: false,
  },
  release_notes: {
    title: `Release Notes | ${SITE_NAME}`,
    description: 'What changed in Responder Brief, day by day.',
    path: '/release_notes',
    noindex: false,
  },
  privacy: {
    title: `Privacy Policy | ${SITE_NAME}`,
    description: 'How Responder Brief handles your data.',
    path: '/privacy',
    noindex: false,
  },
  terms: {
    title: `Terms of Use | ${SITE_NAME}`,
    description: 'The terms for using Responder Brief.',
    path: '/terms',
    noindex: false,
  },
  // Utility routes: no search value, kept out of results (1.7).
  health: { title: `Data Health | ${SITE_NAME}`, description: DEFAULT_DESCRIPTION, path: '/health', noindex: true },
  account: { title: `Account | ${SITE_NAME}`, description: DEFAULT_DESCRIPTION, path: '/account', noindex: true },
  share: { title: `Shared Map | ${SITE_NAME}`, description: DEFAULT_DESCRIPTION, path: '/s', noindex: true },
};

export function staticHead(page: StaticPage): Head {
  return STATIC[page];
}

/** What a fire page can show, from the fires index plus the catalog. */
export interface FireFacts {
  name: string;
  state: string;
  acres: number | null;
  containment: number | null;
  prescribed: boolean;
  mapCount: number;
  irCount: number;
  hasIncidentMaps: boolean;
  hasPerimeter: boolean;
  hasForecast: boolean;
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function fireFacts(summary: FireSummary, catalog?: CatalogFire | null): FireFacts {
  const mapCount = count(catalog?.incident_map_count);
  const irCount = count(catalog?.incident_ir_count);
  return {
    name: (summary.post_title || catalog?.name || 'Unnamed').trim(),
    state: (summary.state || catalog?.state || '').trim(),
    acres: numOrNull(summary.acres) ?? numOrNull(catalog?.acres),
    containment: numOrNull(summary.containment) ?? numOrNull(catalog?.containment),
    prescribed: isPrescribed(summary.firetype),
    mapCount,
    irCount,
    hasIncidentMaps: catalog?.has_incident_maps === true || mapCount > 0 || irCount > 0,
    hasPerimeter: !!summary.poly_last_updated || !!catalog?.poly_last_updated || count(catalog?.perimeter_count) > 0,
    hasForecast: catalog?.has_spread_forecast === true,
  };
}

/** Prescribed burns at least this size are indexed even without other data. */
export const RX_INDEX_MIN_ACRES = 100;

/**
 * Index policy (1.5): every wildfire; a prescribed burn only with some
 * substance (about 100 acres or more, incident maps, a perimeter or a
 * forecast). The rest, mostly small pile burns, get `noindex, follow` and
 * stay out of the sitemap.
 */
export function shouldIndexFire(f: FireFacts): boolean {
  if (!f.prescribed) return true;
  return (f.acres ?? 0) >= RX_INDEX_MIN_ACRES || f.hasIncidentMaps || f.hasPerimeter || f.hasForecast;
}

/** "Big Grass" → "Big Grass Fire"; names that already say what they are stay. */
export function fireLabel(name: string, prescribed: boolean): string {
  const n = name.trim().replace(/\s+/g, ' ') || 'Unnamed';
  if (prescribed) return /\b(rx|burns?|prescribed)\b/i.test(n) ? n : `${n} Prescribed Burn`;
  return /\b(fires?|complex)$/i.test(n) ? n : `${n} Fire`;
}

const withCommas = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function fireTitle(f: FireFacts): string {
  const label = fireLabel(f.name, f.prescribed);
  const where = f.state ? `, ${f.state}` : '';
  let what: string;
  if (f.mapCount > 0) {
    what = `Incident Maps${f.irCount > 0 ? ' & IR' : ''} (${plural(f.mapCount, 'map', 'maps')})`;
  } else if (f.irCount > 0) {
    what = 'IR & Incident Maps';
  } else if (f.hasIncidentMaps) {
    what = 'Incident Maps';
  } else if (f.hasForecast) {
    what = 'Perimeter & Spread Forecast';
  } else if (f.hasPerimeter) {
    what = 'Perimeter Map';
  } else {
    return `${label}${where}: Map & Fire Data | ${SITE_NAME}`;
  }
  return `${label} ${what}${where} | ${SITE_NAME}`;
}

export function fireDescription(f: FireFacts): string {
  const label = fireLabel(f.name, f.prescribed);
  const stats: string[] = [];
  if (f.acres != null) stats.push(`${withCommas(f.acres)} acres`);
  if (f.containment != null) stats.push(`${Math.round(f.containment)}% contained`);
  const first = `${label}${f.state ? `, ${f.state}` : ''}${stats.length ? `: ${stats.join(', ')}` : ''}.`;
  const has: string[] = [];
  if (f.mapCount > 0) has.push(plural(f.mapCount, 'incident map', 'incident maps'));
  else if (f.hasIncidentMaps) has.push('incident maps');
  if (f.irCount > 0) has.push(plural(f.irCount, 'IR flight', 'IR flights'));
  if (f.hasPerimeter) has.push('the latest perimeter');
  if (f.hasForecast) has.push('a spread forecast');
  has.push('satellite hotspots');
  const list = has.length > 1 ? `${has.slice(0, -1).join(', ')} and ${has[has.length - 1]}` : has[0];
  const second = `${list[0].toUpperCase()}${list.slice(1)} for responders, offline-ready.`;
  return `${first} ${second}`;
}

/** Canonical path of a fire page: the readable slug form. */
export function firePath(summary: FireSummary): string {
  return `/fire/${encodeURIComponent(slugToUrlId(summary.unique_slug))}`;
}

export function fireHead(summary: FireSummary, catalog?: CatalogFire | null): Head {
  const f = fireFacts(summary, catalog);
  return {
    title: fireTitle(f),
    description: fireDescription(f),
    path: summary.unique_slug ? firePath(summary) : null,
    noindex: !shouldIndexFire(f),
  };
}

/** Newest of the dates that change what a fire page shows (sitemap lastmod). */
export function fireLastmod(summary: FireSummary, catalog?: CatalogFire | null): string | null {
  const candidates = [
    summary.last_updated,
    summary.poly_last_updated,
    catalog?.last_updated,
    catalog?.poly_last_updated,
    catalog?.incident_latest_upload_ts,
    catalog?.spread_latest_run,
  ];
  let best: number | null = null;
  for (const c of candidates) {
    const t = typeof c === 'string' ? Date.parse(c) : NaN;
    if (Number.isFinite(t) && (best === null || t > best)) best = t;
  }
  return best === null ? null : new Date(best).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
