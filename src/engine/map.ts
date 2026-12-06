import type { Destination, Spot, Visit } from './places';
import type { TripStatus } from './types';

export interface ResolvedCoordinates {
  latitude: number;
  longitude: number;
  inheritedFromDestination: boolean;
}

export interface MappedRouteStop {
  stopNumber: number;
  visit: Visit;
  spot: Spot;
  destination: Destination | null;
  latitude: number;
  longitude: number;
  inheritedFromDestination: boolean;
}

export interface TripRouteProjection {
  mappedStops: MappedRouteStop[];
  unmappedVisits: Visit[];
}

export interface TripSummaryForMap {
  id: string;
  name: string;
  start: string | null;
  end: string | null;
  status: TripStatus;
  destinations: string[];
}

export interface DestinationMapPin {
  destination: Destination;
  latitude: number;
  longitude: number;
  spotCount: number;
  linkedTrips: TripSummaryForMap[];
  isVisited: boolean;
}

export interface SpotMapPin {
  spot: Spot;
  latitude: number;
  longitude: number;
}

/**
 * Resolves coordinates for a Spot, falling back to its parent Destination's coordinates if unset.
 */
export function resolveSpotCoordinates(
  spot: Spot,
  destinationsById: Map<string, Destination>,
): ResolvedCoordinates | null {
  if (spot.latitude !== null && spot.longitude !== null) {
    return {
      latitude: spot.latitude,
      longitude: spot.longitude,
      inheritedFromDestination: false,
    };
  }

  const dest = destinationsById.get(spot.destination);
  if (dest && dest.latitude !== null && dest.longitude !== null) {
    return {
      latitude: dest.latitude,
      longitude: dest.longitude,
      inheritedFromDestination: true,
    };
  }

  return null;
}

/**
 * Projects a trip's Visits into chronologically ordered mapped route stops (excluding `skipped`
 * visits by default) plus a list of unmapped Visits that lack coordinates on both Spot and Destination.
 */
export function buildTripRouteStops(
  visits: Visit[],
  spotsById: Map<string, Spot>,
  destinationsById: Map<string, Destination>,
  includeSkipped = false,
): TripRouteProjection {
  const ordered = visits
    .filter((v) => includeSkipped || v.status !== 'skipped')
    .slice()
    .sort(
      (a, b) =>
        (a.date ?? '9999-99-99').localeCompare(b.date ?? '9999-99-99') ||
        a.sort_order - b.sort_order,
    );

  const mappedStops: MappedRouteStop[] = [];
  const unmappedVisits: Visit[] = [];

  for (const visit of ordered) {
    const spot = spotsById.get(visit.spot);
    if (!spot) {
      unmappedVisits.push(visit);
      continue;
    }

    const coords = resolveSpotCoordinates(spot, destinationsById);
    if (!coords) {
      unmappedVisits.push(visit);
      continue;
    }

    mappedStops.push({
      stopNumber: mappedStops.length + 1,
      visit,
      spot,
      destination: destinationsById.get(spot.destination) ?? null,
      latitude: coords.latitude,
      longitude: coords.longitude,
      inheritedFromDestination: coords.inheritedFromDestination,
    });
  }

  return { mappedStops, unmappedVisits };
}

/**
 * Builds global map pin metadata for all Destinations that have coordinates.
 */
export function buildDestinationMapPins(
  destinations: Destination[],
  spots: Spot[],
  trips: TripSummaryForMap[],
): DestinationMapPin[] {
  const spotCounts = new Map<string, number>();
  for (const s of spots) {
    spotCounts.set(s.destination, (spotCounts.get(s.destination) ?? 0) + 1);
  }

  const pins: DestinationMapPin[] = [];

  for (const dest of destinations) {
    if (dest.latitude === null || dest.longitude === null) continue;

    const linkedTrips = trips
      .filter((t) => t.destinations.includes(dest.id))
      .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''));

    const isVisited = linkedTrips.some((t) => t.status === 'done' || t.status === 'active');

    pins.push({
      destination: dest,
      latitude: dest.latitude,
      longitude: dest.longitude,
      spotCount: spotCounts.get(dest.id) ?? 0,
      linkedTrips,
      isVisited,
    });
  }

  return pins;
}

/**
 * Returns map pins for Spots belonging to a Destination that have their own coordinates.
 */
export function buildDestinationSpotPins(destinationId: string, spots: Spot[]): SpotMapPin[] {
  const pins: SpotMapPin[] = [];
  for (const spot of spots) {
    if (spot.destination !== destinationId) continue;
    if (spot.latitude === null || spot.longitude === null) continue;
    pins.push({
      spot,
      latitude: spot.latitude,
      longitude: spot.longitude,
    });
  }
  return pins.sort((a, b) => a.spot.name.localeCompare(b.spot.name));
}
