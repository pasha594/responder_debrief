/**
 * PREVIEW ONLY. Sample vehicles around the map center, for checking the
 * fleet layer without a GPS Insight account. Reached only when a build sets
 * VITE_FLEET_DEMO (the deploy never does — see fleetLayer.ensureSync), so no
 * responder ever sees invented positions.
 */
import type { Map as MlMap } from 'maplibre-gl';
import { useFleet } from './fleetStore';
import { toFeatureCollection, type Vehicle } from './gpsInsight';

export function startFleetDemo(map: MlMap): void {
  const c = map.getCenter();
  const now = Date.now();
  const at = (dx: number, dy: number) => ({ lon: c.lng + dx * 0.02, lat: c.lat + dy * 0.014 });
  const base = { ignitionOn: true, address: 'Forest Road 4410' };
  const vehicles: Vehicle[] = [
    { ...base, id: 'd1', label: 'Engine 7', ...at(-1.2, 0.6), heading: 45, speedMph: 34, fixTime: now - 40_000, status: null },
    { ...base, id: 'd2', label: 'Water Tender 12', ...at(0.4, 1.1), heading: 200, speedMph: 18, fixTime: now - 90_000, status: null },
    { ...base, id: 'd3', label: 'Crew Buggy 3A', ...at(1.3, -0.3), heading: 0, speedMph: 0, fixTime: now - 5 * 60_000, status: 'Stopped 12 min' },
    { ...base, id: 'd4', label: 'Dozer Transport', ...at(-0.5, -0.9), heading: 310, speedMph: 0, fixTime: now - 9 * 3_600_000, status: 'Stopped 9 hrs', ignitionOn: false },
    { ...base, id: 'd5', label: 'Command 1', ...at(0.1, -0.1), heading: 120, speedMph: 6, fixTime: now - 20_000, status: null },
  ];
  const publish = () => {
    if (!useFleet.getState().visible) return;
    const t = Date.now();
    useFleet.getState().set({ status: 'ok', vehicles: toFeatureCollection(vehicles, t), updatedAt: t });
  };
  publish();
  useFleet.subscribe((s, prev) => {
    if (s.visible && !prev.visible) publish();
  });
}
