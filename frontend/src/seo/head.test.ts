import { describe, expect, it } from 'vitest';
import type { CatalogFire, FireSummary } from '../api/types';
import {
  fireDescription,
  fireFacts,
  fireHead,
  fireLabel,
  fireLastmod,
  fireTitle,
  shouldIndexFire,
  staticHead,
  type FireFacts,
} from './head';

const summary = (over: Partial<FireSummary> = {}): FireSummary => ({
  cornea_id: '{AD65FF54-337F-4938-AF35-BB1744CEBF48}',
  unique_slug: '2026-08-05-NM-Frijoles',
  post_title: 'Frijoles',
  fire_coordinates: '36.1, -105.2',
  acres: 15956,
  containment: 100,
  state: 'NM',
  firetype: 'Wildfire',
  created_on: '2026-08-05T10:00:00Z',
  last_updated: '2026-12-11T10:00:00Z',
  poly_last_updated: null,
  active: true,
  ...over,
});

const catalog = (over: Partial<CatalogFire> = {}): CatalogFire =>
  ({
    fire_slug: 'frijoles',
    cornea_id: 'ad65ff54-337f-4938-af35-bb1744cebf48',
    unique_fire_id: null,
    name: 'Frijoles',
    coordinates: [-105.2, 36.1],
    state: 'NM',
    acres: 15956,
    containment: 100,
    active: true,
    last_updated: '2026-12-11T09:00:00Z',
    poly_last_updated: '2026-12-10T09:00:00Z',
    timezone: null,
    has_incident_maps: true,
    incident_manifest: '/x.json',
    incident_map_count: 83,
    incident_ir_count: 3,
    perimeter_count: 4,
    ftp_match: null,
    has_spread_forecast: true,
    spread_latest_run: '2026-12-11T11:30:00Z',
    ...over,
  }) as CatalogFire;

const facts = (over: Partial<FireFacts> = {}): FireFacts => ({
  name: 'Pile Burn 7',
  state: 'OR',
  acres: 5,
  containment: null,
  prescribed: true,
  mapCount: 0,
  irCount: 0,
  hasIncidentMaps: false,
  hasPerimeter: false,
  hasForecast: false,
  ...over,
});

describe('index policy (1.5)', () => {
  it('indexes every wildfire, however small', () => {
    expect(shouldIndexFire(facts({ prescribed: false, acres: 0.1 }))).toBe(true);
  });

  it('keeps a bare small prescribed burn out', () => {
    expect(shouldIndexFire(facts())).toBe(false);
    expect(shouldIndexFire(facts({ acres: null }))).toBe(false);
    expect(shouldIndexFire(facts({ acres: 99 }))).toBe(false);
  });

  it('indexes a prescribed burn with substance', () => {
    expect(shouldIndexFire(facts({ acres: 100 }))).toBe(true);
    expect(shouldIndexFire(facts({ hasIncidentMaps: true }))).toBe(true);
    expect(shouldIndexFire(facts({ hasPerimeter: true }))).toBe(true);
    expect(shouldIndexFire(facts({ hasForecast: true }))).toBe(true);
  });

  it('reads "Prescribed" and "Prescribed Fire" alike', () => {
    expect(fireFacts(summary({ firetype: 'Prescribed' })).prescribed).toBe(true);
    expect(fireFacts(summary({ firetype: 'Prescribed Fire' })).prescribed).toBe(true);
    expect(fireFacts(summary()).prescribed).toBe(false);
  });

  it('counts a perimeter from either source', () => {
    expect(fireFacts(summary({ poly_last_updated: '2026-12-01T00:00:00Z' })).hasPerimeter).toBe(true);
    expect(fireFacts(summary(), catalog({ poly_last_updated: null, perimeter_count: 2 })).hasPerimeter).toBe(true);
    expect(fireFacts(summary(), catalog({ poly_last_updated: null, perimeter_count: 0 })).hasPerimeter).toBe(false);
  });
});

describe('fire titles and descriptions', () => {
  it('never doubles the noun', () => {
    expect(fireLabel('Big Grass', false)).toBe('Big Grass Fire');
    expect(fireLabel('Rowe Creek Complex', false)).toBe('Rowe Creek Complex');
    expect(fireLabel('Sinlahekin Fire', false)).toBe('Sinlahekin Fire');
    expect(fireLabel('San Antonio Pile Rx', true)).toBe('San Antonio Pile Rx');
    expect(fireLabel('Unit 4', true)).toBe('Unit 4 Prescribed Burn');
  });

  it('leads with incident maps when there are any', () => {
    const f = fireFacts(summary(), catalog());
    expect(fireTitle(f)).toBe('Frijoles Fire Incident Maps & IR (83 maps), NM | Responder Brief');
    expect(fireDescription(f)).toBe(
      'Frijoles Fire, NM: 15,956 acres, 100% contained. 83 incident maps, 3 IR flights, the latest perimeter, a spread forecast and satellite hotspots for responders, offline-ready.',
    );
  });

  it('falls back through forecast, perimeter, then plain data', () => {
    const base = facts({ prescribed: false, name: 'Hagen' });
    expect(fireTitle({ ...base, hasForecast: true, hasPerimeter: true })).toBe(
      'Hagen Fire Perimeter & Spread Forecast, OR | Responder Brief',
    );
    expect(fireTitle({ ...base, hasPerimeter: true })).toBe('Hagen Fire Perimeter Map, OR | Responder Brief');
    expect(fireTitle(base)).toBe('Hagen Fire, OR: Map & Fire Data | Responder Brief');
    expect(fireTitle({ ...base, mapCount: 1 })).toBe('Hagen Fire Incident Maps (1 map), OR | Responder Brief');
  });

  it('describes a bare record without empty clauses', () => {
    expect(fireDescription(facts({ acres: null, state: '' }))).toBe(
      'Pile Burn 7. Satellite hotspots for responders, offline-ready.',
    );
  });
});

describe('fireHead', () => {
  it('canonicalizes to the readable slug, without a query', () => {
    const h = fireHead(summary(), catalog());
    expect(h.path).toBe('/fire/frijoles-nm-2026-08-05');
    expect(h.noindex).toBe(false);
  });

  it('marks thin prescribed burns noindex', () => {
    const h = fireHead(summary({ firetype: 'Prescribed', post_title: 'Pile 3', acres: 2, unique_slug: '2026-12-07-NM-Pile-3' }));
    expect(h.noindex).toBe(true);
    expect(h.path).toBe('/fire/pile-3-nm-2026-12-07');
  });
});

describe('static pages', () => {
  it('keeps utility routes out of search (1.7)', () => {
    expect(staticHead('account').noindex).toBe(true);
    expect(staticHead('health').noindex).toBe(true);
    expect(staticHead('share').noindex).toBe(true);
    expect(staticHead('directory').noindex).toBe(false);
    expect(staticHead('release_notes').path).toBe('/release_notes');
  });
});

describe('fireLastmod', () => {
  it('takes the newest change from either source', () => {
    expect(fireLastmod(summary(), catalog())).toBe('2026-12-11T11:30:00Z');
    expect(fireLastmod(summary())).toBe('2026-12-11T10:00:00Z');
    expect(fireLastmod(summary({ last_updated: 'garbage' }))).toBeNull();
  });
});
