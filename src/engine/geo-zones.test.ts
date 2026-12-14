import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DESTINATION_RADIUS_M,
  formatRadiusLabel,
  getDefaultSpotRadiusMeters,
  haversineDistanceMeters,
  matchPointToGeoZones,
  resolveEffectiveRadiusMeters,
  validateRadiusMeters,
  type Destination,
  type GeoZoneCandidate,
  type Spot,
} from './index';

const DEST_BURT: Destination = {
  id: 'd1',
  name: 'Burt Lake, MI',
  latitude: 45.4744,
  longitude: -84.6669,
  radius_m: null,
  notes: '',
};

const SPOT_PARK: Spot = {
  id: 's-park',
  destination: 'd1',
  name: 'Burt Lake State Park',
  category: 'park',
  stance: 'recommended',
  recommended_by: '',
  url: '',
  address: '',
  latitude: 45.4744,
  longitude: -84.6669,
  radius_m: 1_500,
  estimated_cost: null,
  estimated_cost_currency: 'USD',
  estimated_cost_unit: null,
  attributes: {},
  notes: '',
};

const SPOT_CAFE: Spot = {
  ...SPOT_PARK,
  id: 's-cafe',
  name: 'Lakeside Coffee',
  category: 'restaurant',
  radius_m: null, // defaults to 150 m
};

describe('geo-zones defaults & validation', () => {
  it('resolves explicit radius_m and falls back to category defaults when unset', () => {
    expect(resolveEffectiveRadiusMeters({ kind: 'destination', entity: DEST_BURT })).toEqual({
      radiusM: DEFAULT_DESTINATION_RADIUS_M,
      isDefault: true,
    });
    expect(resolveEffectiveRadiusMeters({ kind: 'spot', entity: SPOT_PARK })).toEqual({
      radiusM: 1_500,
      isDefault: false,
    });
    expect(resolveEffectiveRadiusMeters({ kind: 'spot', entity: SPOT_CAFE })).toEqual({
      radiusM: getDefaultSpotRadiusMeters('restaurant'),
      isDefault: true,
    });
  });

  it('rejects non-positive radius or radius without coordinates', () => {
    expect(validateRadiusMeters(null, null, null)).toBeNull();
    expect(validateRadiusMeters(500, 45.4, -84.6)).toBeNull();
    expect(validateRadiusMeters(0, 45.4, -84.6)).not.toBeNull();
    expect(validateRadiusMeters(-100, 45.4, -84.6)).not.toBeNull();
    expect(validateRadiusMeters(500, null, null)).not.toBeNull();
  });

  it('formats imperial and metric labels cleanly', () => {
    expect(formatRadiusLabel(150, 'metric')).toBe('150 m');
    expect(formatRadiusLabel(1_500, 'metric')).toBe('1.5 km');
    expect(formatRadiusLabel(150, 'imperial')).toContain('ft');
    expect(formatRadiusLabel(1_609.344, 'imperial')).toBe('1 mi');
  });
});

describe('matchPointToGeoZones', () => {
  const candidates: GeoZoneCandidate[] = [
    { kind: 'destination', entity: DEST_BURT },
    { kind: 'spot', entity: SPOT_PARK },
    { kind: 'spot', entity: SPOT_CAFE },
  ];

  it('ranks narrow Spot over broader Spot and parent Destination', () => {
    // Point ~50 m north of shared center: inside Cafe (150m), Park (1500m), and Destination (10km)
    const matches = matchPointToGeoZones(45.47485, -84.6669, candidates);
    expect(matches.map((m) => m.candidate.entity.id)).toEqual(['s-cafe', 's-park', 'd1']);
  });

  it('matches broader Park when outside Cafe radius, still ahead of Destination', () => {
    // Point ~600 m north: outside Cafe (150m), inside Park (1500m) and Destination (10km)
    const lat = 45.4744 + 0.0054;
    const dist = haversineDistanceMeters(45.4744, -84.6669, lat, -84.6669);
    expect(dist).toBeGreaterThan(500);
    expect(dist).toBeLessThan(700);

    const matches = matchPointToGeoZones(lat, -84.6669, candidates);
    expect(matches.map((m) => m.candidate.entity.id)).toEqual(['s-park', 'd1']);
  });

  it('matches only parent Destination when outside all Spot zones, and returns [] when far away', () => {
    // ~4 km north: inside 10km Destination only
    const matchesNear = matchPointToGeoZones(45.51, -84.6669, candidates);
    expect(matchesNear.map((m) => m.candidate.entity.id)).toEqual(['d1']);

    // Detroit (~350 km away): matches nothing
    const matchesFar = matchPointToGeoZones(42.3314, -83.0458, candidates);
    expect(matchesFar).toEqual([]);
  });
});
