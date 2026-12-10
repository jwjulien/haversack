import { addDaysIso, parseIsoDateUtc } from './derived';
import type { Destination, Spot } from './places';

export type LodgingKind =
  | 'hotel'
  | 'campground'
  | 'rental'
  | 'resort'
  | 'hostel'
  | 'friends_family'
  | 'other';

export type LodgingStatus = 'planned' | 'booked' | 'stayed' | 'cancelled';

export interface Lodging {
  id: string;
  trip: string;
  spot: string | null;
  destination: string | null;
  name: string;
  kind: LodgingKind;
  status: LodgingStatus;
  check_in: string;
  check_out: string;
  check_in_time: string | null;
  check_out_time: string | null;
  address: string;
  url: string;
  confirmation_number: string;
  latitude: number | null;
  longitude: number | null;
  estimated_cost: number | null;
  currency: string;
  notes: string;
}

export type TransitMode =
  | 'drive'
  | 'flight'
  | 'ferry'
  | 'train'
  | 'bus'
  | 'rental_car'
  | 'shuttle'
  | 'parking'
  | 'other';

export type TransitStatus = 'planned' | 'booked' | 'completed' | 'cancelled';

export interface Transit {
  id: string;
  trip: string;
  mode: TransitMode;
  title: string;
  status: TransitStatus;
  departure_date: string | null;
  departure_time: string | null;
  arrival_date: string | null;
  arrival_time: string | null;
  sort_order: number;
  from_lodging: string | null;
  to_lodging: string | null;
  origin_name: string;
  origin_lat: number | null;
  origin_lng: number | null;
  destination_name: string;
  destination_lat: number | null;
  destination_lng: number | null;
  carrier: string;
  reference_number: string;
  url: string;
  estimated_cost: number | null;
  currency: string;
  notes: string;
}

export interface UncoveredNightRange {
  start: string;
  /** Checkout date (day after the last uncovered night). */
  end: string;
  nights: number;
}

export interface OverlappingNight {
  date: string;
  lodgings: Lodging[];
}

export interface InterStayTransitGap {
  from: Lodging;
  to: Lodging;
  date: string;
}

export interface TripLogisticsCoverage {
  totalNights: number;
  coveredNights: number;
  uncoveredNights: string[];
  uncoveredRanges: UncoveredNightRange[];
  overlappingNights: OverlappingNight[];
  interStayGaps: InterStayTransitGap[];
  missingArrivalTransit: boolean;
  missingReturnTransit: boolean;
  firstLodging: Lodging | null;
  lastLodging: Lodging | null;
}

export interface ResolvedLodgingCoords {
  latitude: number;
  longitude: number;
  source: 'lodging' | 'spot' | 'destination';
}

export interface ResolvedTransitEndpoints {
  origin: { name: string; latitude: number; longitude: number } | null;
  destination: { name: string; latitude: number; longitude: number } | null;
}

const MS_PER_DAY = 86_400_000;

export function computeLodgingNights(
  lodging: Pick<Lodging, 'check_in' | 'check_out'>,
): number {
  const s = parseIsoDateUtc(lodging.check_in);
  const e = parseIsoDateUtc(lodging.check_out);
  if (s === null || e === null || e <= s) return 0;
  return Math.round((e - s) / MS_PER_DAY);
}

export function sortLodgings(lodgings: Lodging[]): Lodging[] {
  return [...lodgings].sort(
    (a, b) =>
      a.check_in.localeCompare(b.check_in) ||
      a.check_out.localeCompare(b.check_out) ||
      a.name.localeCompare(b.name),
  );
}

export function sortTransits(transits: Transit[]): Transit[] {
  return [...transits].sort((a, b) => {
    const da = a.departure_date ?? '9999-99-99';
    const db = b.departure_date ?? '9999-99-99';
    if (da !== db) return da.localeCompare(db);
    const ta = a.departure_time?.trim() || '99:99';
    const tb = b.departure_time?.trim() || '99:99';
    if (ta !== tb) return ta.localeCompare(tb);
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.title.localeCompare(b.title);
  });
}

export function resolveLodgingCoordinates(
  lodging: Lodging,
  spotsById: Map<string, Spot>,
  destinationsById: Map<string, Destination>,
): ResolvedLodgingCoords | null {
  if (lodging.latitude !== null && lodging.longitude !== null) {
    return {
      latitude: lodging.latitude,
      longitude: lodging.longitude,
      source: 'lodging',
    };
  }
  const spot = lodging.spot ? spotsById.get(lodging.spot) : undefined;
  if (spot && spot.latitude !== null && spot.longitude !== null) {
    return {
      latitude: spot.latitude,
      longitude: spot.longitude,
      source: 'spot',
    };
  }
  const destId = lodging.destination ?? spot?.destination ?? null;
  const dest = destId ? destinationsById.get(destId) : undefined;
  if (dest && dest.latitude !== null && dest.longitude !== null) {
    return {
      latitude: dest.latitude,
      longitude: dest.longitude,
      source: 'destination',
    };
  }
  return null;
}

export function resolveTransitEndpoints(
  transit: Transit,
  lodgingsById: Map<string, Lodging>,
  spotsById: Map<string, Spot>,
  destinationsById: Map<string, Destination>,
): ResolvedTransitEndpoints {
  let origin: ResolvedTransitEndpoints['origin'] = null;
  if (transit.origin_lat !== null && transit.origin_lng !== null) {
    origin = {
      name: transit.origin_name || 'Origin',
      latitude: transit.origin_lat,
      longitude: transit.origin_lng,
    };
  } else if (transit.from_lodging) {
    const fromL = lodgingsById.get(transit.from_lodging);
    if (fromL) {
      const coords = resolveLodgingCoordinates(fromL, spotsById, destinationsById);
      if (coords) {
        origin = {
          name: transit.origin_name || fromL.name,
          latitude: coords.latitude,
          longitude: coords.longitude,
        };
      }
    }
  }

  let destination: ResolvedTransitEndpoints['destination'] = null;
  if (transit.destination_lat !== null && transit.destination_lng !== null) {
    destination = {
      name: transit.destination_name || 'Destination',
      latitude: transit.destination_lat,
      longitude: transit.destination_lng,
    };
  } else if (transit.to_lodging) {
    const toL = lodgingsById.get(transit.to_lodging);
    if (toL) {
      const coords = resolveLodgingCoordinates(toL, spotsById, destinationsById);
      if (coords) {
        destination = {
          name: transit.destination_name || toL.name,
          latitude: coords.latitude,
          longitude: coords.longitude,
        };
      }
    }
  }

  return { origin, destination };
}

function groupConsecutiveNights(nights: string[]): UncoveredNightRange[] {
  if (nights.length === 0) return [];
  const ranges: UncoveredNightRange[] = [];
  let rangeStart = nights[0];
  let prev = nights[0];
  let count = 1;

  for (let i = 1; i < nights.length; i++) {
    const expectedNext = addDaysIso(prev, 1);
    if (nights[i] === expectedNext) {
      prev = nights[i];
      count++;
    } else {
      ranges.push({
        start: rangeStart,
        end: addDaysIso(prev, 1) ?? prev,
        nights: count,
      });
      rangeStart = nights[i];
      prev = nights[i];
      count = 1;
    }
  }

  ranges.push({
    start: rangeStart,
    end: addDaysIso(prev, 1) ?? prev,
    nights: count,
  });

  return ranges;
}

/**
 * Evaluates nightly lodging coverage and transit continuity for a Trip.
 * - Nightly coverage checks every night from `trip.start` through `trip.end - 1`.
 * - Transit continuity checks every transition between consecutive distinct Lodgings,
 *   plus optional arrival (`trip.start`) and return (`trip.end`) hints.
 */
export function computeTripLogisticsCoverage(
  trip: { start: string | null; end: string | null },
  lodgings: Lodging[],
  transits: Transit[],
): TripLogisticsCoverage {
  const activeLodgings = sortLodgings(lodgings.filter((l) => l.status !== 'cancelled'));
  const activeTransits = sortTransits(transits.filter((t) => t.status !== 'cancelled'));
  const travelTransits = activeTransits.filter((t) => t.mode !== 'parking');

  const startTs = parseIsoDateUtc(trip.start);
  const endTs = parseIsoDateUtc(trip.end);
  const totalNights =
    trip.start && startTs !== null && endTs !== null && endTs > startTs
      ? Math.min(90, Math.round((endTs - startTs) / MS_PER_DAY))
      : 0;

  const uncoveredNights: string[] = [];
  const overlappingNights: OverlappingNight[] = [];
  let coveredNights = 0;

  if (trip.start && totalNights > 0) {
    for (let i = 0; i < totalNights; i++) {
      const nightDate = addDaysIso(trip.start, i);
      if (!nightDate) continue;
      const covering = activeLodgings.filter(
        (l) => l.check_in <= nightDate && l.check_out > nightDate,
      );
      if (covering.length === 0) {
        uncoveredNights.push(nightDate);
      } else {
        coveredNights++;
        if (covering.length > 1) {
          overlappingNights.push({ date: nightDate, lodgings: covering });
        }
      }
    }
  }

  const interStayGaps: InterStayTransitGap[] = [];
  for (let i = 0; i < activeLodgings.length - 1; i++) {
    const from = activeLodgings[i];
    const to = activeLodgings[i + 1];
    if (from.id === to.id) continue;
    // Same property back-to-back check (same spot or exact same name)
    if (from.spot && to.spot && from.spot === to.spot && from.check_out === to.check_in) {
      continue;
    }

    const windowStart = from.check_out <= to.check_in ? from.check_out : to.check_in;
    const windowEnd = from.check_out <= to.check_in ? to.check_in : from.check_out;

    const hasTransit = travelTransits.some((t) => {
      if (t.from_lodging === from.id && t.to_lodging === to.id) return true;
      if (t.from_lodging === from.id || t.to_lodging === to.id) {
        if (!t.departure_date) return true;
        return t.departure_date >= windowStart && t.departure_date <= windowEnd;
      }
      const dep = t.departure_date;
      const arr = t.arrival_date ?? dep;
      if (!dep) return false;
      return (
        (dep >= windowStart && dep <= windowEnd) ||
        (arr !== null && arr >= windowStart && arr <= windowEnd)
      );
    });

    if (!hasTransit) {
      interStayGaps.push({ from, to, date: from.check_out });
    }
  }

  const firstLodging = activeLodgings[0] ?? null;
  const lastLodging = activeLodgings[activeLodgings.length - 1] ?? null;

  const arrivalTargetDate = firstLodging?.check_in ?? trip.start;
  const hasArrivalTransit =
    !arrivalTargetDate ||
    travelTransits.some((t) => {
      if (firstLodging && t.to_lodging === firstLodging.id) return true;
      const dep = t.departure_date;
      const arr = t.arrival_date ?? dep;
      if (!dep) return false;
      return (
        dep === arrivalTargetDate ||
        arr === arrivalTargetDate ||
        (trip.start !== null && dep === trip.start)
      );
    });

  const returnTargetDate = lastLodging?.check_out ?? trip.end;
  const hasReturnTransit =
    !returnTargetDate ||
    travelTransits.some((t) => {
      if (lastLodging && t.from_lodging === lastLodging.id) return true;
      const dep = t.departure_date;
      const arr = t.arrival_date ?? dep;
      if (!dep) return false;
      return (
        dep === returnTargetDate ||
        arr === returnTargetDate ||
        (trip.end !== null && (dep === trip.end || arr === trip.end))
      );
    });

  return {
    totalNights,
    coveredNights,
    uncoveredNights,
    uncoveredRanges: groupConsecutiveNights(uncoveredNights),
    overlappingNights,
    interStayGaps,
    missingArrivalTransit: Boolean(arrivalTargetDate && (totalNights > 0 || firstLodging) && !hasArrivalTransit),
    missingReturnTransit: Boolean(returnTargetDate && (totalNights > 0 || lastLodging) && !hasReturnTransit),
    firstLodging,
    lastLodging,
  };
}
