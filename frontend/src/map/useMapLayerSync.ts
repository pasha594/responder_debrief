/**
 * The single integration point: assembles LayerContext from store + queries
 * and drives every layer manager's update(). One subscription, cheap diffs.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MlMap } from 'maplibre-gl';
import { useMap } from './MapRoot';
import { routeClickClaims, useStore } from '../state/store';
import {
  latestRun,
  latestWeatherRun,
  useFire,
  useFires,
  useFireManifest,
  useHotspots,
  useInvalidateForecasts,
  useMasterCatalog,
  usePerimeterIndex,
  usePerimeterVersion,
  usePrefetchPerimeterNeighbors,
  usePyrecastRuns,
  useWeatherRuns,
} from '../api/queries';
import { useFireHotspots } from '../api/useFireHotspots';
import { useOriginWeather } from '../api/openMeteo';
import { HOTSPOT_BBOX_SNAP_DEG, HOTSPOT_NATIONAL_MIN_ZOOM } from '../app/config';
import {
  boundsToLatFirst,
  fireAreaBox,
  parseFireCoordinates,
  snapBoundsOut,
  type Bounds4326,
  geometryBounds,
} from '../api/geo';
import { resolvePerimeterVersion } from '../timeline/framePlan';
import type { LayerContext, LayerManager } from './layerTypes';

import { firePinsLayer } from './layers/firePinsLayer';
import { perimeterLayer } from './layers/perimeterLayer';
import { useFireLandStatus, useHistoricPerimeters, useIncidents } from '../api/queries';

import { hotspotLayer } from './layers/hotspotLayer';
import { hotspotFlamesLayer } from './layers/hotspotFlamesLayer';
import { spreadForecastLayer } from './layers/spreadForecastLayer';
import { weatherLayers } from './layers/weatherLayers';
import { windArrowsLayer } from './layers/windArrowsLayer';
import { incidentMapLayer } from './layers/incidentMapLayer';
import { userMapLayer } from './layers/userMapLayer';
import { labelContrastLayer } from './layers/labelContrast';
import { basemapUnderlay } from './layers/basemapUnderlay';
import { drawLayer } from './layers/drawLayer';
import { terrainControl } from './layers/terrainControl';
import { irHeatLayer } from './layers/irHeatLayer';
import { historicPerimetersLayer } from './layers/historicPerimetersLayer';
import { routeLayer } from './layers/routeLayer';
import { trafficLayer } from './layers/trafficLayer';
import { landStatusLayer } from './layers/landStatusLayer';
import { incidentsLayer } from './layers/incidentsLayer';
import { rangeLayer } from './layers/rangeLayer';
import { trailsLayer } from './layers/trailsLayer';
import { vegetationLayer } from './layers/vegetationLayer';
import { routingAreaLayer } from './layers/routingAreaLayer';
import { fleetLayer } from './layers/fleetLayer';

// The directory pivot retired nationalPerimetersLayer: the map now only ever
// shows one incident, so the CONUS perimeter raster has nowhere to render.
const MANAGERS: LayerManager[] = [
  basemapUnderlay,
  weatherLayers,
  incidentMapLayer,
  userMapLayer, // My maps: the user's own PDF, in the incident sheet's slot
  trailsLayer, // self-driven: resolves its PMTiles archive from the store
  vegetationLayer, // self-driven: the routing bundle's veg classes
  spreadForecastLayer,
  windArrowsLayer,
  irHeatLayer,
  trafficLayer,
  landStatusLayer,
  historicPerimetersLayer,
  perimeterLayer,
  hotspotLayer,
  hotspotFlamesLayer,
  firePinsLayer,
  fleetLayer, // self-driven: the user's GPS Insight vehicles (behind ?accounts=1)
  drawLayer,
  terrainControl,
  labelContrastLayer, // paints no layers of its own — tunes basemap halos
  incidentsLayer,
  rangeLayer,
  routingAreaLayer,
  routeLayer,
];

/** Track the viewport as a grid-snapped Bounds4326 (fallback hotspot query). */
function useViewportBounds(map: MlMap | null): { bounds: Bounds4326; zoom: number } | null {
  const [vp, setVp] = useState<{ bounds: Bounds4326; zoom: number } | null>(null);
  useEffect(() => {
    if (!map) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      const b = map.getBounds();
      setVp({
        bounds: snapBoundsOut(
          [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
          HOTSPOT_BBOX_SNAP_DEG,
        ),
        zoom: map.getZoom(),
      });
    };
    const onMove = () => {
      clearTimeout(timer);
      timer = setTimeout(read, 400);
    };
    read();
    map.on('moveend', onMove);
    return () => {
      clearTimeout(timer);
      map.off('moveend', onMove);
    };
  }, [map]);
  return vp;
}

/**
 * False once maplibre's `remove()` has run: the map object survives but its
 * style is gone, so every getLayer/removeSource call throws.
 */
function isMapUsable(map: MlMap): boolean {
  const internals = map as unknown as { _removed?: boolean; style?: unknown };
  return !internals._removed && !!internals.style;
}

export function useMapLayerSync(): boolean {
  const map = useMap();
  const view = useStore((s) => s.view);
  const layers = useStore((s) => s.layers);
  const directions = useStore((s) => s.directions);
  const range = useStore((s) => s.range);
  const currentTime = useStore((s) => s.time.currentTime);
  const now = useStore((s) => s.time.now);
  const userMaps = useStore((s) => s.userMaps.list);
  const actions = useStore((s) => s.actions);
  const invalidateForecasts = useInvalidateForecasts();

  const corneaId = view.mode === 'fire' ? view.corneaId : null;

  const { data: fires } = useFires();
  const { data: selectedFire } = useFire(corneaId);
  const { data: perimeterIndex } = usePerimeterIndex(corneaId);
  const { data: catalog } = useMasterCatalog();
  const { data: pyrecastRuns } = usePyrecastRuns();
  const { data: weatherRuns } = useWeatherRuns();

  const catalogFire = useMemo(
    () => catalog?.fires.find((f) => f.cornea_id === corneaId) ?? null,
    [catalog, corneaId],
  );
  const selectedFireSlug = catalogFire?.fire_slug ?? selectedFire?.unique_slug ?? null;

  const spreadRun = useMemo(
    () => latestRun(pyrecastRuns, corneaId, selectedFireSlug),
    [pyrecastRuns, corneaId, selectedFireSlug],
  );
  const weatherRun = useMemo(() => latestWeatherRun(weatherRuns), [weatherRuns]);

  // The timeline weather strip's own query (same key, one shared download):
  // the hotspot flames lean with its hourly wind at the fire origin.
  const domainStart = useStore((s) => s.time.domain[0]);
  const { data: originWeather, coords: originCoords } = useOriginWeather(corneaId, domainStart);

  const { data: incidentManifest } = useFireManifest(corneaId);

  // The fire's origin. An inactive fire has no catalog entry, so the API's
  // own coordinates stand in.
  const fireOrigin = useMemo(
    () => catalogFire?.coordinates ?? parseFireCoordinates(selectedFire?.fire_coordinates),
    [catalogFire, selectedFire],
  );

  // Road incidents: lazy, short-lived (closures change), same box family.
  const { data: incidents } = useIncidents(
    fireAreaBox(fireOrigin),
    view.mode === 'fire' && layers.incidents.visible,
  );

  // Historic burn scars: lazy — the query runs only once the layer is on.
  const histBox = useMemo(() => fireAreaBox(fireOrigin), [fireOrigin]);
  const { data: historicPerimeters } = useHistoricPerimeters(
    histBox, corneaId, view.mode === 'fire' && layers.historicPerimeters.visible,
  );

  // Land status: lazy too, and shared with the legend and the pin card.
  const { data: landStatus } = useFireLandStatus(
    corneaId, view.mode === 'fire' && layers.land.visible,
  );

  // Perimeter version resolved for the scrub time, fetched via verbatim path.
  const versionItem = useMemo(
    () => resolvePerimeterVersion(perimeterIndex, currentTime),
    [perimeterIndex, currentTime],
  );
  const { data: perimeterFeature } = usePerimeterVersion(versionItem?.path ?? null);
  // Scrubbing crosses version boundaries constantly — keep the neighbors warm.
  usePrefetchPerimeterNeighbors(perimeterIndex, versionItem?.path ?? null);

  // Hotspots: fire mode goes through the archive-aware hook — the SAME
  // cache entry the timeline throughline reads, so the map and the sparkline
  // share one download (archive chunks when advertised, paged API when not).
  // The timeline needs the data even when the layer is hidden, so there is
  // nothing to save by gating the fetch on visibility. The viewport query
  // stays as a guard for the retired national mode.
  const vp = useViewportBounds(map);
  const { data: fireHotspots } = useFireHotspots(view.mode === 'fire' ? corneaId : null);
  const viewportQuery = useMemo(() => {
    if (view.mode === 'fire' || !layers.hotspots.visible) return null;
    if (!vp || vp.zoom < HOTSPOT_NATIONAL_MIN_ZOOM) return null;
    return { bbox: boundsToLatFirst(vp.bounds) };
  }, [layers.hotspots.visible, view.mode, vp]);
  const { data: viewportHotspots } = useHotspots(viewportQuery);
  const hotspots = view.mode === 'fire' ? fireHotspots : viewportHotspots;

  const ctx: LayerContext = useMemo(
    () => ({
      view,
      layers,
      currentTime,
      now,
      fires,
      selectedFire,
      selectedFireSlug,
      perimeterIndex,
      perimeterFeature,
      hotspots,
      historicPerimeters,
      landStatus,
      directions,
      range,
      incidents,
      catalog,
      spreadRun,
      weatherRun,
      incidentManifest,
      originWeather,
      originCoords,
      userMaps,
      onSelectFire: actions.selectFire,
      onFrameError: () => {
        invalidateForecasts();
        actions.showToast('Forecast updated to a newer run — reloading');
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      view,
      layers,
      currentTime,
      now,
      fires,
      selectedFire,
      selectedFireSlug,
      perimeterIndex,
      perimeterFeature,
      hotspots,
      historicPerimeters,
      landStatus,
      directions,
      range,
      incidents,
      catalog,
      spreadRun,
      weatherRun,
      incidentManifest,
      originWeather,
      originCoords,
      userMaps,
    ],
  );

  // Mount managers once per map instance.
  const mountedOn = useRef<MlMap | null>(null);
  useEffect(() => {
    if (!map || mountedOn.current === map) return;
    mountedOn.current = map;
    for (const m of MANAGERS) m.mount(map);
    return () => {
      if (mountedOn.current !== map) return;
      mountedOn.current = null;
      // Leaving fire mode deletes this whole subtree, and the style may be
      // gone by the time we get here (MapRoot's map.remove() can precede us).
      // Managers must STILL unmount: several hold store subscriptions and
      // map/DOM listeners, and a leaked subscription later rendering into a
      // removed map crashes the NEXT map ("reading 'getSource'" on first
      // fire entry). Style-touching teardown throws harmlessly into the
      // per-manager catch.
      for (const m of MANAGERS) {
        try {
          m.unmount(map);
        } catch {
          /* style vanished mid-teardown */
        }
      }
    };
  }, [map]);

  // Drive updates. A ctx tick can land after map.remove() mid-transition —
  // updating a dead map throws deep inside maplibre, so gate on usability.
  useEffect(() => {
    if (!map || mountedOn.current !== map || !isMapUsable(map)) return;
    for (const m of MANAGERS) m.update(map, ctx);
  }, [map, ctx]);

  // Map clicks drop route pins. MapLibre only fires 'click' on non-drag
  // clicks, so panning never drops. Arbitration: an active draw tool always
  // wins; while exactly one endpoint is missing the fill CLAIMS the click
  // (even over hotspots — the burn area is carpeted with them and popups
  // would otherwise swallow every destination click); with both ends set,
  // feature clicks open popups and empty-map clicks move the destination.
  useEffect(() => {
    if (!map) return;
    const INTERACTIVE = [
      'rd-hotspots', 'rd-hist-perims-fill', 'rd-incidents-line',
      'rd-incidents-pt', 'rd-ir-heat-fill', 'rd-fire-pins', 'rd-trails-hit',
      'rd-fleet-pt',
    ];
    const onClick = (e: {
      lngLat: { lng: number; lat: number };
      point: { x: number; y: number };
    }) => {
      const st = useStore.getState();
      if (st.draw.tool !== 'none') return;
      const d = st.directions;
      if (!d.armed && !d.a && !d.b) return; // idle browsing — panels/DroppedPin's click
      const p = {
        coords: [e.lngLat.lng, e.lngLat.lat] as [number, number],
        label: `${e.lngLat.lat.toFixed(5)}, ${e.lngLat.lng.toFixed(5)}`,
      };
      if (routeClickClaims(d)) {
        st.actions.setDirectionsPoint(d.a ? 'b' : 'a', p);
        return;
      }
      // both set: features keep their popups; empty map moves the destination
      const present = INTERACTIVE.filter((l) => map.getLayer(l));
      if (present.length && map.queryRenderedFeatures(
            [e.point.x, e.point.y] as unknown as [number, number], { layers: present },
          ).length) {
        return;
      }
      st.actions.setDirectionsPoint('b', p);
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map]);

  // Initial camera. Best framing is the NEWEST PERIMETER with padding — the
  // forecast-domain bbox or a fixed zoom is often far too wide. The
  // perimeter loads async, so: fly to the best target available now, then
  // upgrade ONCE to the perimeter fit when it arrives — unless the user has
  // already taken the camera somewhere themselves.
  const flownTo = useRef<string | null>(null);
  const perimeterFit = useRef<string | null>(null);
  const userMoved = useRef(false);
  const sharedCamera = useStore((s) =>
    s.share.pending && s.share.pending.corneaId === corneaId ? s.share.pending.camera : null);
  useEffect(() => {
    if (!map) return;
    const onUserMove = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) userMoved.current = true;
    };
    map.on('movestart', onUserMove);
    return () => {
      map.off('movestart', onUserMove);
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    if (view.mode !== 'fire') {
      flownTo.current = null;
      perimeterFit.current = null;
      return;
    }
    if (flownTo.current !== view.corneaId) {
      userMoved.current = false;
      perimeterFit.current = null;
    }
    // A scanned share's camera beats every automatic framing — now, and when
    // the perimeter lands later (it counts as the user having moved).
    if (sharedCamera) {
      flownTo.current = view.corneaId;
      perimeterFit.current = view.corneaId;
      userMoved.current = true;
      map.jumpTo({
        center: sharedCamera.center,
        zoom: sharedCamera.zoom,
        bearing: sharedCamera.bearing,
        pitch: sharedCamera.pitch,
      });
      actions.settleShared('camera');
      return;
    }
    const FIT_PADDING = { top: 60, bottom: 120, left: 60, right: 420 };

    const perimBox = perimeterFeature ? geometryBounds(perimeterFeature.geometry) : null;
    if (perimBox && perimeterFit.current !== view.corneaId && !userMoved.current) {
      flownTo.current = view.corneaId;
      perimeterFit.current = view.corneaId;
      map.fitBounds(
        [
          [perimBox[0], perimBox[1]],
          [perimBox[2], perimBox[3]],
        ],
        { padding: FIT_PADDING, duration: 1200, maxZoom: 12 },
      );
      return;
    }
    if (flownTo.current === view.corneaId) return;

    const target = spreadRun?.bbox ?? null;
    if (target) {
      flownTo.current = view.corneaId;
      map.fitBounds(
        [
          [target[0], target[1]],
          [target[2], target[3]],
        ],
        { padding: FIT_PADDING, duration: 1200 },
      );
      return;
    }
    const center =
      spreadRun?.centroid ??
      catalogFire?.coordinates ??
      parseFireCoordinates(
        fires?.fires.find((x) => x.cornea_id === view.corneaId)?.fire_coordinates,
      ) ??
      parseFireCoordinates(selectedFire?.fire_coordinates);
    if (center) {
      flownTo.current = view.corneaId;
      map.flyTo({ center, zoom: 10, duration: 1200 });
    }
  }, [map, view, spreadRun, catalogFire, fires, selectedFire, perimeterFeature, sharedCamera, actions]);

  // Diffalo records once this is true — the perimeter GeoJSON has landed.
  return perimeterFeature != null;
}
