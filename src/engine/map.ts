import { addDaysIso, parseIsoDateUtc } from './derived';
import type { Destination, Spot, Visit } from './places';
import type { TripStatus } from './types';

export const DAY_ROUTE_COLORS = [
  '#7fb069', // sage
  '#e0a458', // amber
  '#6c9bcf', // sky
  '#d47fa6', // rose
  '#66c2a5', // teal
  '#b39ddb', // lavender
  '#f08a5d', // coral
] as const;

export interface BaseStayPin {
  visit: Visit;
  spot: Spot;
  destination: Destination | null;
  latitude: number;
  longitude: number;
  inheritedFromDestination: boolean;
  startDate: string;
  /** Checkout date (exclusive of nights slept, inclusive of morning departure). */
  checkoutDate: string;
}

export interface TripDayRoute {
  date: string;
  dayNumber: number;
  color: string;
  departureBase: BaseStayPin | null;
  arrivalBase: BaseStayPin | null;
  stops: MappedRouteStop[];
  polyline: Array<[number, number]>;
}

export interface TripDayRoutesProjection {
  bases: BaseStayPin[];
  baseHopPolyline: Array<[number, number]>;
  days: TripDayRoute[];
  undatedStops: MappedRouteStop[];
  unmappedVisits: Visit[];
}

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

function isHomeBaseVisit(visit: Visit, spot: Spot): boolean {
  if (!visit.date) return false;
  if (visit.end_date && visit.end_date > visit.date) return true;
  if (spot.category === 'lodging') return true;
  return false;
}

function compareByTimeAndOrder(
  a: { time: string | null; sort_order: number },
  b: { time: string | null; sort_order: number },
): number {
  const ta = a.time?.trim() || '99:99';
  const tb = b.time?.trim() || '99:99';
  if (ta !== tb) return ta.localeCompare(tb);
  return a.sort_order - b.sort_order;
}

function pushPointIfDistinct(
  pts: Array<[number, number]>,
  lat: number,
  lng: number,
): void {
  const prev = pts[pts.length - 1];
  if (prev && prev[0] === lat && prev[1] === lng) return;
  pts.push([lat, lng]);
}

/**
 * Projects a trip's Visits into zero-config Home-Base Day Loops:
 * - Multi-night stays (`end_date > date`) and `lodging` spots act as Home Base anchors.
 * - Each day computes a clean loop or transfer leg from morning base -> day stops -> evening base.
 * - On check-in day, explicit `time` on the hotel slots it chronologically; without `time`,
 *   check-in is assumed first before exploring.
 */
export function buildTripDayRoutes(
  visits: Visit[],
  spotsById: Map<string, Spot>,
  destinationsById: Map<string, Destination>,
  includeSkipped = false,
): TripDayRoutesProjection {
  const active = visits.filter((v) => includeSkipped || v.status !== 'skipped');

  const bases: BaseStayPin[] = [];
  const datedDayVisits: Array<{
    visit: Visit;
    spot: Spot;
    destination: Destination | null;
    latitude: number;
    longitude: number;
    inheritedFromDestination: boolean;
  }> = [];
  const undatedStops: MappedRouteStop[] = [];
  const unmappedVisits: Visit[] = [];

  for (const visit of active) {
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

    const destination = destinationsById.get(spot.destination) ?? null;

    if (!visit.date) {
      undatedStops.push({
        stopNumber: undatedStops.length + 1,
        visit,
        spot,
        destination,
        latitude: coords.latitude,
        longitude: coords.longitude,
        inheritedFromDestination: coords.inheritedFromDestination,
      });
      continue;
    }

    if (isHomeBaseVisit(visit, spot)) {
      const checkoutDate =
        visit.end_date && visit.end_date > visit.date
          ? visit.end_date
          : (addDaysIso(visit.date, 1) ?? visit.date);
      bases.push({
        visit,
        spot,
        destination,
        latitude: coords.latitude,
        longitude: coords.longitude,
        inheritedFromDestination: coords.inheritedFromDestination,
        startDate: visit.date,
        checkoutDate,
      });
    } else {
      datedDayVisits.push({
        visit,
        spot,
        destination,
        latitude: coords.latitude,
        longitude: coords.longitude,
        inheritedFromDestination: coords.inheritedFromDestination,
      });
    }
  }

  bases.sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate) || compareByTimeAndOrder(a.visit, b.visit),
  );

  const baseHopPolyline: Array<[number, number]> = [];
  for (const b of bases) {
    pushPointIfDistinct(baseHopPolyline, b.latitude, b.longitude);
  }

  // Collect all calendar dates that have day visits or base check-in/checkout transitions
  const dateSet = new Set<string>();
  for (const dv of datedDayVisits) {
    if (dv.visit.date) dateSet.add(dv.visit.date);
  }
  for (const b of bases) {
    dateSet.add(b.startDate);
    if (b.checkoutDate > b.startDate) {
      const sTs = parseIsoDateUtc(b.startDate);
      const eTs = parseIsoDateUtc(b.checkoutDate);
      if (sTs !== null && eTs !== null) {
        const span = Math.min(60, Math.round((eTs - sTs) / 86_400_000));
        for (let i = 1; i <= span; i++) {
          const d = addDaysIso(b.startDate, i);
          if (d) dateSet.add(d);
        }
      }
    }
  }

  const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
  const firstDateTs = sortedDates.length > 0 ? parseIsoDateUtc(sortedDates[0]) : null;

  const visitsByDate = new Map<string, typeof datedDayVisits>();
  for (const dv of datedDayVisits) {
    const d = dv.visit.date!;
    const arr = visitsByDate.get(d) ?? [];
    arr.push(dv);
    visitsByDate.set(d, arr);
  }

  const days: TripDayRoute[] = [];

  for (const date of sortedDates) {
    const prevDate = addDaysIso(date, -1);

    // Base you woke up at: stay covering previous night (startDate <= prevDate && checkoutDate >= date)
    const departureBase = prevDate
      ? (bases.find((b) => b.startDate <= prevDate && b.checkoutDate >= date) ?? null)
      : null;

    // Base you sleep at tonight: stay where startDate <= date && checkoutDate > date
    const arrivalBase =
      bases.find((b) => b.startDate <= date && b.checkoutDate > date) ?? null;

    const rawDayStops = (visitsByDate.get(date) ?? [])
      .slice()
      .sort((a, b) => compareByTimeAndOrder(a.visit, b.visit));

    // Skip empty stay-in-place days that have neither stops nor a base transfer
    const isTransferDay =
      departureBase !== null &&
      arrivalBase !== null &&
      departureBase.visit.id !== arrivalBase.visit.id;
    const isCheckInDay = arrivalBase !== null && arrivalBase.startDate === date;

    if (rawDayStops.length === 0 && !isTransferDay) {
      continue;
    }

    const stops: MappedRouteStop[] = rawDayStops.map((dv, idx) => ({
      stopNumber: idx + 1,
      visit: dv.visit,
      spot: dv.spot,
      destination: dv.destination,
      latitude: dv.latitude,
      longitude: dv.longitude,
      inheritedFromDestination: dv.inheritedFromDestination,
    }));

    const polyline: Array<[number, number]> = [];

    if (departureBase) {
      pushPointIfDistinct(polyline, departureBase.latitude, departureBase.longitude);
    }

    if (isCheckInDay && arrivalBase) {
      const checkInTime = arrivalBase.visit.time?.trim();
      if (checkInTime) {
        // Slot check-in chronologically among day stops using explicit time
        let inserted = false;
        for (const stop of stops) {
          const stopTime = stop.visit.time?.trim() || '99:99';
          if (!inserted && checkInTime <= stopTime) {
            pushPointIfDistinct(polyline, arrivalBase.latitude, arrivalBase.longitude);
            inserted = true;
          }
          pushPointIfDistinct(polyline, stop.latitude, stop.longitude);
        }
        if (!inserted) {
          pushPointIfDistinct(polyline, arrivalBase.latitude, arrivalBase.longitude);
        }
        // Return to arrivalBase for the night if stops happened after check-in
        pushPointIfDistinct(polyline, arrivalBase.latitude, arrivalBase.longitude);
      } else {
        // No check-in time specified -> assume check-in first before exploring, then return
        pushPointIfDistinct(polyline, arrivalBase.latitude, arrivalBase.longitude);
        for (const stop of stops) {
          pushPointIfDistinct(polyline, stop.latitude, stop.longitude);
        }
        if (stops.length > 0) {
          pushPointIfDistinct(polyline, arrivalBase.latitude, arrivalBase.longitude);
        }
      }
    } else {
      for (const stop of stops) {
        pushPointIfDistinct(polyline, stop.latitude, stop.longitude);
      }
      if (arrivalBase) {
        pushPointIfDistinct(polyline, arrivalBase.latitude, arrivalBase.longitude);
      }
    }

    const dTs = parseIsoDateUtc(date);
    const dayNumber =
      firstDateTs !== null && dTs !== null
        ? Math.round((dTs - firstDateTs) / 86_400_000) + 1
        : days.length + 1;

    days.push({
      date,
      dayNumber,
      color: DAY_ROUTE_COLORS[days.length % DAY_ROUTE_COLORS.length],
      departureBase,
      arrivalBase,
      stops,
      polyline,
    });
  }

  return {
    bases,
    baseHopPolyline,
    days,
    undatedStops,
    unmappedVisits,
  };
}
