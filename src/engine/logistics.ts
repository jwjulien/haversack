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
  attributes?: Record<string, string>;
  notes: string;
  requires_reservation?: boolean;
  booking_lead_value?: number | null;
  booking_lead_unit?: 'days' | 'months' | null;
  booking_open_time?: string | null;
  book_by?: string | null;
  booking_reminder_dismissed?: boolean;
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
  household?: string | null;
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
  attributes?: Record<string, string>;
  notes: string;
  requires_reservation?: boolean;
  booking_lead_value?: number | null;
  booking_lead_unit?: 'days' | 'months' | null;
  booking_open_time?: string | null;
  book_by?: string | null;
  booking_reminder_dismissed?: boolean;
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

/**
 * Returns true when a Transit record represents a multi-day continuous mobility
 * span (such as a trip-wide rental car booked across multiple nights/stays).
 */
export function isSpanningMobilityTransit(t: Pick<Transit, 'mode' | 'departure_date' | 'arrival_date'>): boolean {
  return (
    t.mode === 'rental_car' &&
    Boolean(t.departure_date && t.arrival_date && t.arrival_date > t.departure_date)
  );
}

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
      // Multi-day rental car spanning the transition window covers driving between stays
      if (isSpanningMobilityTransit(t) && arr !== null && dep <= windowStart && arr >= windowEnd) {
        return true;
      }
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

/**
 * Resolves effective attributes for a Lodging by merging its linked Spot's attributes
 * (if any) with stay-specific Lodging attributes. Stay-level keys override inherited
 * Spot keys case-insensitively.
 */
export function resolveLodgingAttributes(
  lodging: Pick<Lodging, 'attributes'>,
  spot?: Pick<Spot, 'attributes'> | null,
): Record<string, string> {
  const merged = new Map<string, { key: string; value: string }>();

  for (const [rawKey, rawVal] of Object.entries(spot?.attributes ?? {})) {
    const key = rawKey.trim();
    const value = String(rawVal ?? '').trim();
    if (!key || !value) continue;
    merged.set(key.toLowerCase(), { key, value });
  }

  for (const [rawKey, rawVal] of Object.entries(lodging.attributes ?? {})) {
    const key = rawKey.trim();
    const value = String(rawVal ?? '').trim();
    if (!key) continue;
    if (!value) {
      merged.delete(key.toLowerCase());
    } else {
      merged.set(key.toLowerCase(), { key, value });
    }
  }

  const out: Record<string, string> = {};
  for (const { key, value } of merged.values()) {
    out[key] = value;
  }
  return out;
}

/**
 * Suggests attribute keys for a Lodging, prioritizing:
 * 1. Keys used on Lodgings of the same `kind`
 * 2. Keys used on other Lodgings
 * 3. Keys used on `lodging`-category Spots
 * 4. Keys used on other Spots
 */
export function suggestLodgingAttributeKeys(
  lodgings: Array<Pick<Lodging, 'kind' | 'attributes'>>,
  spots: Array<Pick<Spot, 'category' | 'attributes'>>,
  kind?: LodgingKind,
): string[] {
  const buckets = [
    new Map<string, number>(), // same lodging kind
    new Map<string, number>(), // other lodging kinds
    new Map<string, number>(), // lodging-category spots
    new Map<string, number>(), // other spots
  ];

  const bump = (bucketIdx: number, attrs?: Record<string, string>) => {
    for (const rawKey of Object.keys(attrs ?? {})) {
      const key = rawKey.trim();
      if (!key) continue;
      const map = buckets[bucketIdx];
      map.set(key, (map.get(key) ?? 0) + 1);
    }
  };

  for (const l of lodgings) {
    bump(kind && l.kind === kind ? 0 : 1, l.attributes);
  }
  for (const s of spots) {
    bump(s.category === 'lodging' ? 2 : 3, s.attributes);
  }

  const seenLower = new Set<string>();
  const ordered: string[] = [];
  for (const map of buckets) {
    const sorted = Array.from(map.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );
    for (const [key] of sorted) {
      const lower = key.toLowerCase();
      if (seenLower.has(lower)) continue;
      seenLower.add(lower);
      ordered.push(key);
    }
  }
  return ordered;
}

/**
 * Suggests previously used attribute values for a given attribute key (matched case-insensitively)
 * across Lodgings and Spots, sorted by frequency descending then alphabetically.
 */
export function suggestAttributeValues(
  key: string,
  lodgings: Array<Pick<Lodging, 'attributes'>>,
  spots: Array<Pick<Spot, 'attributes'>>,
): string[] {
  const normKey = key.trim().toLowerCase();
  if (!normKey) return [];

  const counts = new Map<string, { label: string; count: number }>();

  const collect = (attrs?: Record<string, string>) => {
    for (const [rawK, rawV] of Object.entries(attrs ?? {})) {
      if (rawK.trim().toLowerCase() !== normKey) continue;
      const val = String(rawV ?? '').trim();
      if (!val) continue;
      const lowerVal = val.toLowerCase();
      const existing = counts.get(lowerVal);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(lowerVal, { label: val, count: 1 });
      }
    }
  };

  for (const l of lodgings) collect(l.attributes);
  for (const s of spots) collect(s.attributes);

  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .map((entry) => entry.label);
}
