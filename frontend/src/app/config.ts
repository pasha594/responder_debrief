/** Central configuration. Everything URL-shaped flows through here. */
import type { StyleSpecification } from 'maplibre-gl';

/** Fire data API (cornea). Browser-callable directly: CORS `*`, no auth. */
export const FIRE_API = 'https://fire-api-prod.web.app';

/**
 * User accounts: the "Responder Brief" Firebase project (Google Cloud project
 * `responder-brief`, nothing else lives there). Every value is a public
 * identifier — Firebase web config ships in the page by design; access is
 * governed by the sign-in settings and the Firestore rules (firebase/).
 *
 * authDomain hosts the sign-in helper pages (/__/auth/*). On the hosts in
 * SELF_HOSTED_AUTH_DOMAINS the build serves them itself
 * (scripts/fetch-auth-helper.mjs): Google's account chooser then says
 * "continue to responderbrief.com", and redirect sign-in works in Safari (no
 * cross-site storage). Everywhere else (localhost, previews) Firebase's own
 * domain hosts them. Each host must be a Firebase authorized domain, and its
 * /__/auth/handler a redirect URI on the Google OAuth client.
 */
export const FIREBASE_PROJECT_ID = 'responder-brief';
export const FIREBASE_DEFAULT_AUTH_DOMAIN = `${FIREBASE_PROJECT_ID}.firebaseapp.com`;
/** responderbrief.com is the site. incibrief.com 301-redirects to it and
 * stays listed while that redirect can still be rolled back. */
export const SELF_HOSTED_AUTH_DOMAINS: readonly string[] = ['responderbrief.com', 'incibrief.com'];
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAR10k3wNXLkTYM-peTTjfZBKlCtPdYqRw',
  projectId: FIREBASE_PROJECT_ID,
  appId: '1:310183239018:web:aadb8a6cfc0162ca301913',
  messagingSenderId: '310183239018',
  storageBucket: `${FIREBASE_PROJECT_ID}.firebasestorage.app`,
  authDomain: FIREBASE_DEFAULT_AUTH_DOMAIN,
} as const;
/** The project's Google OAuth web client (public id), for Google One Tap. */
export const GOOGLE_OAUTH_CLIENT_ID =
  '310183239018-r0t4p8ccilfpitaal9v1jkqbf09h0ucd.apps.googleusercontent.com';

/** Where worker-produced catalogs/frames/tiles/PDFs live (B2 in prod, /data in dev). */
export const DATA_BASE_URL: string =
  import.meta.env.VITE_DATA_BASE_URL || `${import.meta.env.BASE_URL}data`;

/** AWS Open Data terrain tiles (terrarium encoding, keyless): the 3D
 * terrain, and the Relief map style's hillshade. */
export const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/**
 * Basemap style catalog — all free and keyless, straight from the provider
 * (OpenFreeMap serves the OpenMapTiles styles; CARTO's GL styles are public),
 * plus Relief, built here. The first entry is each theme's default.
 * `swatch` is just the picker chip color, roughly the style's ground tone.
 */
export interface MapStyleDef {
  id: string;
  label: string;
  /** A style URL, or the style itself. */
  url: string | StyleSpecification;
  swatch: string;
}

/** Shaded terrain and nothing else: MapLibre's stock hillshade of the 3D
 * terrain's own DEM tiles (the browser cache shares them) on a slate ground.
 * Its own DEM source — MapLibre advises against one raster-dem for both
 * terrain and hillshade — and OpenFreeMap's glyphs for our own labels. */
const RELIEF_STYLE: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    relief: {
      type: 'raster-dem',
      tiles: [DEM_TILES],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
      attribution: 'Terrain: Mapzen/AWS Open Data',
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#555566' } },
    { id: 'relief', type: 'hillshade', source: 'relief' },
  ],
};

export const MAP_STYLES: Record<'dark' | 'light', MapStyleDef[]> = {
  dark: [
    { id: 'dark-matter', label: 'Dark Matter', url: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json', swatch: '#0e0e0e' },
    { id: 'fiord', label: 'Fiord', url: 'https://tiles.openfreemap.org/styles/fiord', swatch: '#232f41' },
    { id: 'dark', label: 'Classic dark', url: 'https://tiles.openfreemap.org/styles/dark', swatch: '#161313' },
    { id: 'relief', label: 'Relief', url: RELIEF_STYLE, swatch: '#555566' },
  ],
  light: [
    { id: 'positron', label: 'Positron', url: 'https://tiles.openfreemap.org/styles/positron', swatch: '#f4f4f2' },
    { id: 'liberty', label: 'Liberty', url: 'https://tiles.openfreemap.org/styles/liberty', swatch: '#efe9e1' },
    { id: 'voyager', label: 'Voyager', url: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json', swatch: '#fbf6ef' },
  ],
};

export function mapStyleDef(theme: 'dark' | 'light', id: string): MapStyleDef {
  const list = MAP_STYLES[theme];
  return list.find((s) => s.id === id) ?? list[0];
}

/** Playback speed default: model-hours advanced per wall-clock second. */
export const DEFAULT_PLAYBACK_SPEED = 10;

/** The ground a fire map opens on (the Map / Satellite / Topo pills). Share
 * links carry `bm` only when the view differs from it. */
export const DEFAULT_BASEMAP: 'map' | 'satellite' | 'topo' = 'topo';

/** Hotspot fetch settings. */
export const HOTSPOT_LIMIT = 50000;
export const HOTSPOT_NATIONAL_MIN_ZOOM = 6;
export const HOTSPOT_HISTORY_MAX_DAYS = 45;
export const HOTSPOT_BBOX_SNAP_DEG = 0.25;

/** Weather frame snapping tolerance (ms). */
export const WEATHER_SNAP_TOLERANCE_MS = 90 * 60 * 1000;

/** National timeline: past extent (ms). Future extent comes from weather runs. */
export const NATIONAL_PAST_MS = 7 * 24 * 3600 * 1000;

/** Fraction of the timeline track allotted to the past (rest is future). */
export const TIMELINE_PAST_FRACTION = 0.55;
