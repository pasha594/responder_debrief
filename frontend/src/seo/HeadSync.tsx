/**
 * Keeps <title>, the description, Open Graph tags and the canonical link in
 * step with the route as the app navigates (SEO plan 1.6). The edge Worker
 * serves the same values in the first HTML (edge/worker.ts); this only
 * matters after in-app navigation: browser tabs, bookmarks, shares.
 *
 * Robots tags are left alone: the Worker decides indexing per URL, and a
 * browser-side noindex set before the data loads could stick in Google's
 * render.
 */
import { useEffect } from 'react';
import { useFires, useMasterCatalog } from '../api/queries';
import { sameFire } from '../api/fireKey';
import { useStore } from '../state/store';
import type { Route } from '../app/router';
import { fireHead, SITE_ORIGIN, staticHead, type Head, type StaticPage } from './head';

function setMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  if (el.content !== content) el.content = content;
}

export function applyHead(head: Head): void {
  if (document.title !== head.title) document.title = head.title;
  setMeta('name', 'description', head.description);
  setMeta('property', 'og:title', head.title);
  setMeta('property', 'og:description', head.description);
  if (!head.path) return;
  const url = `${SITE_ORIGIN}${head.path}`;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  if (link.href !== url) link.href = url;
  setMeta('property', 'og:url', url);
}

/** Head tags for every route but fire pages. */
export function useStaticHead(route: Route): void {
  const page: StaticPage | null = route.name === 'fire' ? null : route.name;
  useEffect(() => {
    if (page) applyHead(staticHead(page));
  }, [page]);
}

/** Head tags for the open fire, once the fires index knows it. */
export function FireHeadSync() {
  const view = useStore((s) => s.view);
  const { data: fires } = useFires();
  const { data: catalog } = useMasterCatalog();
  const corneaId = view.mode === 'fire' ? view.corneaId : null;
  useEffect(() => {
    if (!corneaId) return;
    const summary = fires?.fires?.find((f) => sameFire(f.cornea_id, corneaId));
    if (!summary?.unique_slug) return;
    const entry = catalog?.fires?.find((f) => sameFire(f.cornea_id, corneaId)) ?? null;
    applyHead(fireHead(summary, entry));
  }, [corneaId, fires, catalog]);
  return null;
}
