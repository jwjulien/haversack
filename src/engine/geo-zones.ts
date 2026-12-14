import type { Destination, Spot, SpotCategory } from './places';

export type DistanceUnitSystem = 'imperial' | 'metric';

export const DEFAULT_DESTINATION_RADIUS_M = 10_000;

export const DEFAULT_SPOT_RADIUS_BY_CATEGORY: Record<SpotCategory, number> = {
  restaurant: 150,
  shop: 150,
  tip: 250,
  other: 250,
  activity: 300,
  lodging: 500,
  park: 1_000,
};

export const SPOT_RADIUS_PRESETS_M = [100, 250, 500, 1_000, 2_000] as const;
export const DESTINATION_RADIUS_PRESETS_M = [2_000, 5_000, 10_000, 25_000] as const;

const EARTH_RADIUS_M = 6_371_000;
const METERS_PER_FOOT = 0.3048;
const METERS_PER_MILE = 1_609.344;

export function getDefaultSpotRadiusMeters(category: SpotCategory): number {
  return DEFAULT_SPOT_RADIUS_BY_CATEGORY[category] ?? 250;
}

export type GeoZoneCandidate =
  | { kind: 'destination'; entity: Destination }
  | { kind: 'spot'; entity: Spot };

export interface GeoZoneMatch {
  candidate: GeoZoneCandidate;
  distanceM: number;
  effectiveRadiusM: number;
  isDefaultRadius: boolean;
}

/**
 * Returns the effective zone radius in meters for a Destination or Spot:
 * uses the explicit positive `radius_m` when set, otherwise falls back to
 * category-appropriate defaults.
 */
export function resolveEffectiveRadiusMeters(candidate: GeoZoneCandidate): {
  radiusM: number;
  isDefault: boolean;
} {
  const raw = candidate.entity.radius_m;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return { radiusM: Math.round(raw), isDefault: false };
  }
  if (candidate.kind === 'destination') {
    return { radiusM: DEFAULT_DESTINATION_RADIUS_M, isDefault: true };
  }
  return {
    radiusM: getDefaultSpotRadiusMeters(candidate.entity.category),
    isDefault: true,
  };
}

/**
 * Validates an optional `radius_m` alongside `latitude`/`longitude`.
 * Rejects non-positive / non-finite numbers and rejects setting a radius without coordinates.
 */
export function validateRadiusMeters(
  radiusM: number | null | undefined,
  latitude: number | null,
  longitude: number | null,
): string | null {
  if (radiusM === null || radiusM === undefined) return null;
  if (!Number.isFinite(radiusM) || radiusM <= 0) {
    return 'Zone radius must be a positive distance.';
  }
  if (latitude === null || longitude === null) {
    return 'Coordinates must be set before specifying a zone radius.';
  }
  return null;
}

/**
 * Formats a radius in meters into a human-friendly imperial (`ft`/`mi`) or metric (`m`/`km`) label.
 */
export function formatRadiusLabel(
  meters: number,
  unit: DistanceUnitSystem = 'imperial',
): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  if (unit === 'metric') {
    if (meters >= 1_000) {
      const km = meters / 1_000;
      return `${km >= 10 ? Math.round(km) : Number(km.toFixed(1))} km`;
    }
    return `${Math.round(meters)} m`;
  }

  const miles = meters / METERS_PER_MILE;
  if (miles >= 0.2) {
    return `${miles >= 10 ? Math.round(miles) : Number(miles.toFixed(1))} mi`;
  }
  const feet = Math.round(meters / METERS_PER_FOOT / 10) * 10;
  return `${Math.max(10, feet).toLocaleString()} ft`;
}

/**
 * Great-circle Haversine distance in meters between two WGS84 points.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Checks Haversine containment of `(lat, lng)` against all mapped Destination and Spot
 * candidates (using explicit `radius_m` or category defaults) and ranks matches by specificity:
 * 1. Spots beat Destinations
 * 2. Narrower `effectiveRadiusM` wins
 * 3. Closest center (`distanceM`) breaks ties
 */
export function matchPointToGeoZones(
  lat: number,
  lng: number,
  candidates: readonly GeoZoneCandidate[],
): GeoZoneMatch[] {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];

  const matches: GeoZoneMatch[] = [];
  for (const candidate of candidates) {
    const cLat = candidate.entity.latitude;
    const cLng = candidate.entity.longitude;
    if (
      cLat === null ||
      cLng === null ||
      !Number.isFinite(cLat) ||
      !Number.isFinite(cLng) ||
      (cLat === 0 && cLng === 0)
    ) {
      continue;
    }

    const { radiusM, isDefault } = resolveEffectiveRadiusMeters(candidate);
    const distanceM = haversineDistanceMeters(lat, lng, cLat, cLng);
    if (distanceM <= radiusM) {
      matches.push({
        candidate,
        distanceM,
        effectiveRadiusM: radiusM,
        isDefaultRadius: isDefault,
      });
    }
  }

  return matches.sort((a, b) => {
    // Spots are more specific than parent Destinations
    if (a.candidate.kind !== b.candidate.kind) {
      return a.candidate.kind === 'spot' ? -1 : 1;
    }
    // Narrower radius wins
    if (a.effectiveRadiusM !== b.effectiveRadiusM) {
      return a.effectiveRadiusM - b.effectiveRadiusM;
    }
    // Closest center breaks ties
    return a.distanceM - b.distanceM;
  });
}
