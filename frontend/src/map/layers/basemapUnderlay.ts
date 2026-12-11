/**
 * Satellite / topo grounds under the vector basemap — keyless USGS National
 * Map tiles (public domain, US coverage: right for this app).
 *
 * Satellite is a HYBRID: the imagery slides in above the vector style's
 * background/fill layers (which get hidden) but below its roads and labels,
 * Google-hybrid style. Topo is self-sufficient (it has its own roads and
 * labels), so the whole vector basemap hides. Every rd- layer stays exactly
 * where it was — no setStyle, nothing rebuilt. Self-driven off ui.basemap.
 *
 * USGS imagery is worldwide only through z8; from z9 up it covers the US
 * alone and paints everywhere else opaque WHITE inside the JPEG (whole tiles
 * past the border, the far side of border tiles). A fire near Canada or
 * Mexico showed big white patches. So satellite is two layers: the z8
 * imagery overzoomed as a worldwide floor, and the detailed imagery on top,
 * loaded through a protocol that clears that white so the floor shows.
 */
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import { useStore } from '../../state/store';
import type { LayerManager } from '../layerTypes';

const USGS = 'basemap.nationalmap.gov/arcgis/rest/services';
const IMAGERY_SCHEME = 'rd-usgs-imagery';

interface Underlay {
  /** Source id, and the layer id too (separate namespaces in MapLibre). */
  id: string;
  tiles: string;
  attribution: string;
  minzoom?: number;
  maxzoom: number;
}

/** Bottom to top. */
const UNDERLAYS: Record<'satellite' | 'topo', Underlay[]> = {
  satellite: [
    {
      id: 'rd-underlay-satellite-world',
      tiles: `https://${USGS}/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}`,
      attribution: 'Imagery: USGS',
      maxzoom: 8,
    },
    {
      id: 'rd-underlay-satellite',
      tiles: `${IMAGERY_SCHEME}://${USGS}/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}`,
      attribution: 'Imagery: USGS',
      minzoom: 9,
      maxzoom: 16,
    },
  ],
  topo: [
    {
      id: 'rd-underlay-topo',
      tiles: `https://${USGS}/USGSTopo/MapServer/tile/{z}/{y}/{x}`,
      attribution: 'Topo: USGS',
      maxzoom: 16,
    },
  ],
};
const ALL_LAYERS = [...UNDERLAYS.satellite, ...UNDERLAYS.topo].map((u) => u.id);

/** All three channels at least this bright counts as USGS's no-data white
 * (it is 255; JPEG ringing along the coverage edge runs 240-254). */
const NO_DATA_MIN = 240;

/**
 * Clear (to transparent) the near-white pixels connected to the tile's edge.
 * No-data always reaches the edge — it is the outside of a coverage boundary
 * far bigger than a tile — while white roofs and snow inside the imagery
 * mostly don't, so they keep their pixels. Returns whether anything changed.
 */
export function clearNoData({ data, width: w, height: h }: ImageData): boolean {
  const n = w * h;
  const seen = new Uint8Array(n);
  const stack: number[] = [];
  const push = (p: number) => {
    if (seen[p]) return;
    seen[p] = 1;
    const i = p * 4;
    if (data[i + 3] > 0 && data[i] >= NO_DATA_MIN && data[i + 1] >= NO_DATA_MIN && data[i + 2] >= NO_DATA_MIN) {
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push(n - w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  if (!stack.length) return false;
  while (stack.length) {
    const p = stack.pop()!;
    data.fill(0, p * 4, p * 4 + 4);
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < n - w) push(p + w);
  }
  return true;
}

let protocolAdded = false;

/** Main-thread fetch → decode → clear the no-data white → ImageBitmap. */
function ensureImageryProtocol(): void {
  if (protocolAdded) return;
  protocolAdded = true;
  maplibregl.addProtocol(IMAGERY_SCHEME, async (params, abort) => {
    const res = await fetch(params.url.replace(`${IMAGERY_SCHEME}://`, 'https://'), {
      signal: abort.signal,
    });
    if (!res.ok) throw new Error(`USGS imagery tile: HTTP ${res.status}`);
    const bitmap = await createImageBitmap(await res.blob());
    if (typeof OffscreenCanvas === 'undefined') return { data: bitmap };
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', {
      willReadFrequently: true,
    });
    if (!ctx) return { data: bitmap };
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    if (!clearNoData(pixels)) return { data: bitmap };
    bitmap.close();
    return { data: await createImageBitmap(pixels) };
  });
}

let unsubscribe: (() => void) | null = null;
let appliedFor: 'map' | 'satellite' | 'topo' | null = null;
/** Basemap layer ids we hid, to restore on switch-back. */
let hidden: string[] = [];

function isBasemapLayer(id: string): boolean {
  return !id.startsWith('rd-');
}

/** First basemap line/symbol layer — the hybrid imagery slots below it. */
function firstLinework(map: MlMap): string | undefined {
  return (map.getStyle()?.layers ?? []).find(
    (l) => isBasemapLayer(l.id) && (l.type === 'line' || l.type === 'symbol'),
  )?.id;
}

function hideBasemap(map: MlMap, kinds: 'ground' | 'all'): void {
  for (const l of map.getStyle()?.layers ?? []) {
    if (!isBasemapLayer(l.id)) continue;
    if (kinds === 'ground' && l.type !== 'background' && l.type !== 'fill') continue;
    if (map.getLayoutProperty(l.id, 'visibility') === 'none') continue;
    map.setLayoutProperty(l.id, 'visibility', 'none');
    hidden.push(l.id);
  }
}

function restoreBasemap(map: MlMap): void {
  for (const id of hidden) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
  }
  hidden = [];
}

function apply(map: MlMap): void {
  const want = useStore.getState().ui.basemap;
  if (want === appliedFor) return;

  for (const id of ALL_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  restoreBasemap(map);

  if (want !== 'map') {
    if (want === 'satellite') ensureImageryProtocol();
    // hybrid: below the vector linework; for topo the anchor barely
    // matters since the whole basemap hides next
    const before = firstLinework(map);
    for (const u of UNDERLAYS[want]) {
      if (!map.getSource(u.id)) {
        map.addSource(u.id, {
          type: 'raster',
          tiles: [u.tiles],
          tileSize: 256,
          minzoom: u.minzoom ?? 0,
          maxzoom: u.maxzoom,
          attribution: u.attribution,
        });
      }
      map.addLayer({ id: u.id, type: 'raster', source: u.id }, before);
    }
    hideBasemap(map, want === 'satellite' ? 'ground' : 'all');
  }
  appliedFor = want;
}

/**
 * After a setStyle swap the old style's layers are gone but our module state
 * still thinks satellite/topo is applied (and the carried-over imagery layer
 * sits above the NEW basemap's roads/labels, breaking the hybrid). Reset and
 * re-apply against the fresh style.
 */
export function resyncBasemapUnderlay(map: MlMap): void {
  // Restore (not wipe) first: if the resync runs while the CURRENT style's
  // layers are hidden, dropping hidden[] would orphan them as invisible
  // forever (hideBasemap skips already-'none' layers). Stale ids from a
  // replaced style are skipped by restoreBasemap's getLayer guard.
  try {
    restoreBasemap(map);
  } catch {
    hidden = [];
  }
  appliedFor = null;
  try {
    apply(map);
  } catch {
    /* style mid-swap — the next update retries */
  }
}

export const basemapUnderlay: LayerManager = {
  mount(map) {
    appliedFor = null;
    hidden = [];
    unsubscribe = useStore.subscribe((state, prev) => {
      const gone = map as unknown as { style?: unknown; _removed?: boolean };
      if (gone._removed || !gone.style) return; // map died — unmount releases us
      if (state.ui.basemap !== prev.ui.basemap) {
        try {
          apply(map);
        } catch {
          /* style mid-swap */
        }
      }
    });
  },

  update(map) {
    try {
      apply(map);
    } catch {
      /* style not ready — next update retries */
    }
  },

  unmount(map) {
    unsubscribe?.();
    unsubscribe = null;
    try {
      for (const id of ALL_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
      restoreBasemap(map);
    } catch {
      /* style gone */
    }
    appliedFor = null;
  },
};
