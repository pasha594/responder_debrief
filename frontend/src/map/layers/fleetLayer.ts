/**
 * Fleet tracking (GPS Insight): the user's own vehicles, from fleetStore.
 * Moving units are an arrowhead turned to their heading, stopped ones a dot,
 * and anything whose last fix is over 30 minutes old goes grey. Each carries
 * its vehicle label; a tap opens speed, last report and address.
 *
 * Self-driven like the trails layer: it subscribes to fleetStore rather than
 * LayerContext. Mounting costs one empty source and three small images.
 *
 * The layer is on by default wherever the account has GPS Insight connected
 * (fleetStore). fleet/fleetSync — the lazy chunk with Firebase and the GPS
 * Insight polling — is pulled in when the layer is on, or, on a device left
 * on automatic, when someone is signed in here (so it can ask whether their
 * account is connected). A signed-out visitor never loads it.
 */
import type { GeoJSONSource, Map as MlMap, MapLayerMouseEvent } from 'maplibre-gl';
import { Popup } from 'maplibre-gl';
import { peekSignedIn } from '../../account/sessionPeek';
import { FLEET_COLOR, FLEET_STALE_COLOR, useFleet } from '../../fleet/fleetStore';
import { ago, compass, type FleetFC } from '../../fleet/gpsInsight';
import { routeClickClaims, useStore } from '../../state/store';
import { rdLabelFont } from '../glyphFonts';
import { beforeIdFor } from '../zOrder';
import type { LayerManager } from '../layerTypes';

const SRC = 'rd-fleet';
export const FLEET_PT = 'rd-fleet-pt';
const LABEL = 'rd-fleet-label';

const IMG_MOVING = 'rd-fleet-moving';
const IMG_STOPPED = 'rd-fleet-stopped';
const IMG_STALE = 'rd-fleet-stale';

const EMPTY: FleetFC = { type: 'FeatureCollection', features: [] };
const PIXEL_RATIO = 2;
const SIZE = 26; // CSS px

function draw(kind: 'moving' | 'stopped' | 'stale'): ImageData | null {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE * PIXEL_RATIO;
  canvas.height = SIZE * PIXEL_RATIO;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  const c = SIZE / 2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.fillStyle = kind === 'stale' ? FLEET_STALE_COLOR : FLEET_COLOR;
  ctx.beginPath();
  if (kind === 'moving') {
    // Arrowhead pointing north (icon-rotate turns it to the heading).
    ctx.moveTo(c, 2.5);
    ctx.lineTo(c + 8, SIZE - 4);
    ctx.lineTo(c, SIZE - 8.5);
    ctx.lineTo(c - 8, SIZE - 4);
    ctx.closePath();
  } else {
    ctx.arc(c, c, 6.5, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function ensureImages(map: MlMap): void {
  for (const [id, kind] of [
    [IMG_MOVING, 'moving'],
    [IMG_STOPPED, 'stopped'],
    [IMG_STALE, 'stale'],
  ] as const) {
    if (map.hasImage(id)) continue;
    const data = draw(kind);
    if (data) map.addImage(id, data, { pixelRatio: PIXEL_RATIO });
  }
}

/** Text needs the style's glyph server; the offline boot style has none. */
function ensureLabelLayer(map: MlMap, visible: boolean): void {
  if (map.getLayer(LABEL) || !map.getSource(SRC) || !map.getGlyphs()) return;
  map.addLayer(
    {
      id: LABEL,
      type: 'symbol',
      source: SRC,
      layout: {
        visibility: visible ? 'visible' : 'none',
        'text-field': ['get', 'label'],
        'text-font': rdLabelFont(map),
        'text-size': 12,
        'text-anchor': 'top',
        'text-offset': [0, 1.0],
        'text-max-width': 9,
        'text-padding': 2,
        'text-optional': true,
      },
      paint: {
        'text-color': ['case', ['==', ['get', 'state'], 'stale'], '#4a4f57', '#0f3a8a'],
        'text-halo-color': 'rgba(255, 255, 255, 0.94)',
        'text-halo-width': 1.6,
      },
    },
    beforeIdFor(map, 'rd-fleet-label'),
  );
}

function esc(x: string): string {
  return x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

let popup: Popup | null = null;

function onClick(this: MlMap, e: MapLayerMouseEvent): void {
  if (routeClickClaims(useStore.getState().directions)) return;
  const f = e.features?.[0];
  if (!f || f.geometry.type !== 'Point') return;
  const p = f.properties ?? {};
  const now = Date.now();
  const fixTime = Number.isFinite(Number(p.fixTime)) && p.fixTime != null ? Number(p.fixTime) : null;
  const speed = Number(p.speedMph) || 0;
  const line =
    p.state === 'moving'
      ? `Moving ${speed} mph ${compass(Number(p.heading) || 0)}`
      : typeof p.status === 'string' && p.status
        ? p.status
        : 'Stopped';
  popup ??= new Popup({ closeButton: false, offset: 12 });
  popup
    .setLngLat(f.geometry.coordinates as [number, number])
    .setHTML(
      `<strong>${esc(String(p.label ?? 'Vehicle'))}</strong>` +
        `<br>${esc(line)}` +
        `<br>Last report ${esc(ago(fixTime, now))}` +
        (typeof p.address === 'string' && p.address ? `<br>${esc(p.address)}` : ''),
    )
    .addTo(this);
}
function onEnter(this: MlMap): void {
  this.getCanvas().style.cursor = 'pointer';
}
function onLeave(this: MlMap): void {
  this.getCanvas().style.cursor = '';
}

let lastData: FleetFC | null | undefined;
let lastVisible: boolean | null = null;
let unsubscribe: (() => void) | null = null;
let syncRequested = false;
const handlersInstalled = new WeakSet<MlMap>();

let autoAsked = false;

/** On automatic and not showing: if someone is signed in on this device,
 * load the sync code so it can ask whether their account is connected (and
 * turn the layer on if so). Signed out: nothing loads. Once per page. */
function askIfConnected(map: MlMap): void {
  if (autoAsked) return;
  autoAsked = true;
  void peekSignedIn().then((who) => {
    if (who && useFleet.getState().pref === 'auto') ensureSync(map);
  });
}

/** Pull in the polling code (once). */
function ensureSync(map: MlMap): void {
  if (syncRequested) return;
  syncRequested = true;
  if (import.meta.env.VITE_FLEET_DEMO) {
    // Preview builds only (never set in the deploy): sample vehicles around
    // the map center, so the layer can be checked without a GPS Insight account.
    void import('../../fleet/fleetDemo').then((m) => m.startFleetDemo(map));
  } else {
    void import('../../fleet/fleetSync').then((m) => m.startFleetSync());
  }
}

function apply(map: MlMap): void {
  if (!map.getLayer(FLEET_PT)) return;
  const { visible, vehicles, pref } = useFleet.getState();
  if (visible) ensureSync(map);
  else if (pref === 'auto') askIfConnected(map);
  ensureLabelLayer(map, visible);
  if (visible !== lastVisible) {
    lastVisible = visible;
    const v = visible ? 'visible' : 'none';
    map.setLayoutProperty(FLEET_PT, 'visibility', v);
    if (map.getLayer(LABEL)) map.setLayoutProperty(LABEL, 'visibility', v);
    if (!visible) popup?.remove();
  }
  if (vehicles !== lastData) {
    lastData = vehicles;
    (map.getSource(SRC) as GeoJSONSource | undefined)?.setData(vehicles ?? EMPTY);
  }
}

export const fleetLayer: LayerManager = {
  mount(map) {
    lastData = undefined;
    lastVisible = null;
    ensureImages(map);
    if (!map.getSource(SRC)) map.addSource(SRC, { type: 'geojson', data: EMPTY });
    if (!map.getLayer(FLEET_PT)) {
      map.addLayer(
        {
          id: FLEET_PT,
          type: 'symbol',
          source: SRC,
          layout: {
            visibility: 'none',
            'icon-image': [
              'match',
              ['get', 'state'],
              'moving', IMG_MOVING,
              'stale', IMG_STALE,
              IMG_STOPPED,
            ],
            'icon-rotate': ['case', ['==', ['get', 'state'], 'moving'], ['get', 'heading'], 0],
            'icon-rotation-alignment': 'map',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            // moving units draw over parked ones where they stack up
            'symbol-sort-key': ['match', ['get', 'state'], 'moving', 2, 'stopped', 1, 0],
          },
        },
        beforeIdFor(map, 'rd-fleet-pt'),
      );
    }
    if (!handlersInstalled.has(map)) {
      handlersInstalled.add(map);
      map.on('click', FLEET_PT, onClick);
      map.on('mouseenter', FLEET_PT, onEnter);
      map.on('mouseleave', FLEET_PT, onLeave);
    }
    unsubscribe ??= useFleet.subscribe(() => apply(map));
    apply(map);
  },

  update(map) {
    apply(map); // cheap; also re-adds the label layer once glyphs exist
  },

  unmount(map) {
    unsubscribe?.();
    unsubscribe = null;
    map.off('click', FLEET_PT, onClick);
    map.off('mouseenter', FLEET_PT, onEnter);
    map.off('mouseleave', FLEET_PT, onLeave);
    handlersInstalled.delete(map);
    popup?.remove();
    popup = null;
    lastData = undefined;
    lastVisible = null;
    for (const id of [LABEL, FLEET_PT]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(SRC)) map.removeSource(SRC);
  },
};
