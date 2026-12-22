import { haversineDistanceMeters } from './geo-zones';

const METERS_PER_MILE = 1609.344;

/**
 * Lightweight, trip-scoped rough route anchor stored directly on `trips.waypoints`.
 * Never written to the global `destinations` library; ideal for sketching a road-trip
 * outline before committing to dates, Lodging bookings, or specific Places.
 */
export interface TripWaypoint {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  approx_nights: number | null;
  notes: string;
}

export interface WaypointLegSummary {
  fromId: string;
  toId: string;
  distanceM: number;
  miles: number;
}

export interface WaypointRouteSummary {
  count: number;
  totalNights: number;
  hasNightEstimates: boolean;
  totalDistanceM: number;
  totalMiles: number;
  legs: WaypointLegSummary[];
}

function generateWaypointId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `wp_${Date.now().toString(36)}_${rand}`;
}

export function normalizeApproxNights(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.min(365, Math.round(num));
}

export function parseTripWaypoints(raw: unknown): TripWaypoint[] {
  if (!Array.isArray(raw)) return [];
  const out: TripWaypoint[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const lat = typeof obj.latitude === 'number' ? obj.latitude : Number(obj.latitude);
    const lng = typeof obj.longitude === 'number' ? obj.longitude : Number(obj.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;

    let id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `wp_${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}_${i + 1}`;
    }
    seenIds.add(id);

    const label =
      typeof obj.label === 'string' && obj.label.trim()
        ? obj.label.trim()
        : `Waypoint ${out.length + 1}`;
    const notes = typeof obj.notes === 'string' ? obj.notes.trim() : '';
    const approx_nights = normalizeApproxNights(obj.approx_nights);

    out.push({
      id,
      label,
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      approx_nights,
      notes,
    });
  }

  return out;
}

export function createTripWaypoint(input: {
  id?: string;
  label: string;
  latitude: number;
  longitude: number;
  approx_nights?: number | null;
  notes?: string;
}): TripWaypoint {
  return {
    id: input.id?.trim() || generateWaypointId(),
    label: input.label.trim() || 'Waypoint',
    latitude: Number(input.latitude.toFixed(6)),
    longitude: Number(input.longitude.toFixed(6)),
    approx_nights: normalizeApproxNights(input.approx_nights),
    notes: (input.notes ?? '').trim(),
  };
}

export function reorderTripWaypoints(
  waypoints: readonly TripWaypoint[],
  fromIndex: number,
  toIndex: number,
): TripWaypoint[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= waypoints.length ||
    toIndex >= waypoints.length ||
    fromIndex === toIndex
  ) {
    return [...waypoints];
  }
  const next = [...waypoints];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function computeWaypointRouteSummary(
  waypoints: readonly TripWaypoint[],
): WaypointRouteSummary {
  let totalNights = 0;
  let hasNightEstimates = false;
  let totalDistanceM = 0;
  const legs: WaypointLegSummary[] = [];

  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    if (typeof wp.approx_nights === 'number' && wp.approx_nights > 0) {
      totalNights += wp.approx_nights;
      hasNightEstimates = true;
    }
    if (i > 0) {
      const prev = waypoints[i - 1];
      const distanceM = Math.round(
        haversineDistanceMeters(prev.latitude, prev.longitude, wp.latitude, wp.longitude),
      );
      totalDistanceM += distanceM;
      legs.push({
        fromId: prev.id,
        toId: wp.id,
        distanceM,
        miles: Math.round(distanceM / METERS_PER_MILE),
      });
    }
  }

  return {
    count: waypoints.length,
    totalNights,
    hasNightEstimates,
    totalDistanceM,
    totalMiles: Math.round(totalDistanceM / METERS_PER_MILE),
    legs,
  };
}
