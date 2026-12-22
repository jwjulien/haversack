import { addDaysIso, parseIsoDateUtc } from './derived';
import { haversineDistanceMeters } from './geo-zones';
import {
  computeLodgingNights,
  computeTripLogisticsCoverage,
  isSpanningMobilityTransit,
  resolveLodgingCoordinates,
  sortLodgings,
  sortTransits,
  type InterStayTransitGap,
  type Lodging,
  type Transit,
  type TripLogisticsCoverage,
} from './logistics';
import { resolveVisitCoordinates, type Destination, type Visit } from './places';
import { computeWaypointRouteSummary, type TripWaypoint } from './waypoints';

export type ItineraryEntry =
  | {
      kind: 'transit';
      time: string | null;
      sort_order: number;
      transit: Transit;
    }
  | {
      kind: 'lodging_checkin';
      time: string | null;
      sort_order: number;
      lodging: Lodging;
      destination: Destination | null;
    }
  | {
      kind: 'lodging_checkout';
      time: string | null;
      sort_order: number;
      lodging: Lodging;
      destination: Destination | null;
    }
  | {
      kind: 'visit';
      time: string | null;
      sort_order: number;
      visit: Visit;
      destination: Destination | null;
    };

export interface ItineraryDay {
  date: string;
  dayNumber: number | null;
  nightLodgings: Lodging[];
  missingLodging: boolean;
  overlappingLodging: boolean;
  entries: ItineraryEntry[];
  interStayGaps: InterStayTransitGap[];
}

export interface ItineraryByDayProjection {
  coverage: TripLogisticsCoverage;
  days: ItineraryDay[];
  unscheduledVisits: Array<{ visit: Visit; destination: Destination | null }>;
  unscheduledTransits: Transit[];
}

export interface BaseStayDay {
  date: string;
  dayNumber: number | null;
  visits: Array<{ visit: Visit; destination: Destination | null }>;
  transits: Transit[];
}

export type ItineraryBaseChapter =
  | {
      kind: 'spanning';
      transits: Transit[];
    }
  | {
      kind: 'arrival';
      date: string | null;
      transits: Transit[];
      missing: boolean;
      targetLodging: Lodging | null;
    }
  | {
      kind: 'uncovered_gap';
      start: string;
      end: string;
      nights: number;
    }
  | {
      kind: 'stay';
      lodging: Lodging;
      destination: Destination | null;
      nights: number;
      days: BaseStayDay[];
    }
  | {
      kind: 'transfer';
      from: Lodging;
      to: Lodging;
      date: string;
      transits: Transit[];
      missing: boolean;
    }
  | {
      kind: 'return';
      date: string | null;
      transits: Transit[];
      missing: boolean;
      fromLodging: Lodging | null;
    }
  | {
      kind: 'waypoint';
      waypoint: TripWaypoint;
      index: number;
      totalWaypoints: number;
      legMilesFromPrev: number | null;
      visits: Array<{ visit: Visit; destination: Destination | null }>;
      coveredByLodging: Lodging | null;
    }
  | {
      kind: 'unassigned';
      datedVisits: Array<{ visit: Visit; destination: Destination | null }>;
      unscheduledVisits: Array<{ visit: Visit; destination: Destination | null }>;
      unassignedTransits: Transit[];
    };

export interface ItineraryByBaseProjection {
  coverage: TripLogisticsCoverage;
  chapters: ItineraryBaseChapter[];
}

const MS_PER_DAY = 86_400_000;

function entryKindPriority(kind: ItineraryEntry['kind']): number {
  switch (kind) {
    case 'lodging_checkout':
      return 0;
    case 'transit':
      return 1;
    case 'lodging_checkin':
      return 2;
    case 'visit':
      return 3;
  }
}

function compareEntries(a: ItineraryEntry, b: ItineraryEntry): number {
  const ta = a.time?.trim() || '99:99';
  const tb = b.time?.trim() || '99:99';
  if (ta !== tb) return ta.localeCompare(tb);
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  return entryKindPriority(a.kind) - entryKindPriority(b.kind);
}

function computeDayNumber(date: string, tripStartTs: number | null): number | null {
  if (tripStartTs === null) return null;
  const dTs = parseIsoDateUtc(date);
  if (dTs === null || dTs < tripStartTs) return null;
  return Math.round((dTs - tripStartTs) / MS_PER_DAY) + 1;
}

/**
 * Builds a chronological Day-by-Day Itinerary projection combining Lodging check-ins/outs,
 * Transit legs, Planned/Logged Visits, and inline coverage gaps.
 */
export function buildItineraryByDay(
  trip: { start: string | null; end: string | null },
  lodgings: Lodging[],
  transits: Transit[],
  visits: Visit[],
  destsById: Map<string, Destination>,
): ItineraryByDayProjection {
  const coverage = computeTripLogisticsCoverage(trip, lodgings, transits);
  const activeLodgings = sortLodgings(lodgings.filter((l) => l.status !== 'cancelled'));
  const activeTransits = sortTransits(transits.filter((t) => t.status !== 'cancelled'));
  const activeVisits = visits.filter((v) => v.status !== 'skipped');

  const dateSet = new Set<string>();
  const startTs = parseIsoDateUtc(trip.start);
  const endTs = parseIsoDateUtc(trip.end);
  if (trip.start && startTs !== null && endTs !== null && endTs >= startTs) {
    const span = Math.min(90, Math.round((endTs - startTs) / MS_PER_DAY) + 1);
    for (let i = 0; i < span; i++) {
      const d = addDaysIso(trip.start, i);
      if (d) dateSet.add(d);
    }
  }

  for (const l of activeLodgings) {
    if (l.check_in) dateSet.add(l.check_in);
    if (l.check_out) dateSet.add(l.check_out);
  }
  for (const t of activeTransits) {
    if (t.departure_date) dateSet.add(t.departure_date);
  }
  for (const v of activeVisits) {
    if (v.date) dateSet.add(v.date);
  }

  const uncoveredSet = new Set(coverage.uncoveredNights);
  const gapsByDate = new Map<string, InterStayTransitGap[]>();
  for (const g of coverage.interStayGaps) {
    const arr = gapsByDate.get(g.date) ?? [];
    arr.push(g);
    gapsByDate.set(g.date, arr);
  }

  const entriesByDate = new Map<string, ItineraryEntry[]>();
  const pushEntry = (date: string, entry: ItineraryEntry) => {
    const arr = entriesByDate.get(date) ?? [];
    arr.push(entry);
    entriesByDate.set(date, arr);
  };

  for (const l of activeLodgings) {
    const destination = l.destination ? (destsById.get(l.destination) ?? null) : null;
    if (l.check_in) {
      pushEntry(l.check_in, {
        kind: 'lodging_checkin',
        time: l.check_in_time,
        sort_order: 0,
        lodging: l,
        destination,
      });
    }
    if (l.check_out && l.check_out !== l.check_in) {
      pushEntry(l.check_out, {
        kind: 'lodging_checkout',
        time: l.check_out_time ?? '11:00',
        sort_order: -1,
        lodging: l,
        destination,
      });
    }
  }

  const unscheduledTransits: Transit[] = [];
  for (const t of activeTransits) {
    if (!t.departure_date) {
      unscheduledTransits.push(t);
      continue;
    }
    pushEntry(t.departure_date, {
      kind: 'transit',
      time: t.departure_time,
      sort_order: t.sort_order,
      transit: t,
    });
  }

  const unscheduledVisits: ItineraryByDayProjection['unscheduledVisits'] = [];
  for (const v of activeVisits) {
    const destination = destsById.get(v.destination) ?? null;
    if (!v.date) {
      unscheduledVisits.push({ visit: v, destination });
      continue;
    }
    pushEntry(v.date, {
      kind: 'visit',
      time: v.time,
      sort_order: v.sort_order,
      visit: v,
      destination,
    });
  }

  const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
  const days: ItineraryDay[] = sortedDates.map((date) => {
    const nightLodgings = activeLodgings.filter((l) => l.check_in <= date && l.check_out > date);
    const entries = (entriesByDate.get(date) ?? []).slice().sort(compareEntries);
    return {
      date,
      dayNumber: computeDayNumber(date, startTs),
      nightLodgings,
      missingLodging: uncoveredSet.has(date),
      overlappingLodging: nightLodgings.length > 1,
      entries,
      interStayGaps: gapsByDate.get(date) ?? [],
    };
  });

  return {
    coverage,
    days,
    unscheduledVisits,
    unscheduledTransits,
  };
}

/** Max distance (meters) from a waypoint to auto-group an unscheduled Visit (~150 mi). */
const WAYPOINT_VISIT_GROUP_RADIUS_M = 241_402;
/** Max distance (meters) from a waypoint to detect an active Lodging covering that area (~50 mi). */
const WAYPOINT_LODGING_COVER_RADIUS_M = 80_467;

/**
 * Builds a Home-Base chaptered Itinerary projection:
 * Arrival Transit -> [Uncovered Gaps / Lodging Stays (with daily visits) / Inter-stay Transfers]
 * -> Return Transit -> Route Sketch Waypoint Chapters (with nearby unscheduled visits) -> Unassigned.
 */
export function buildItineraryByBase(
  trip: { start: string | null; end: string | null },
  lodgings: Lodging[],
  transits: Transit[],
  visits: Visit[],
  destsById: Map<string, Destination>,
  waypoints: readonly TripWaypoint[] = [],
): ItineraryByBaseProjection {
  const coverage = computeTripLogisticsCoverage(trip, lodgings, transits);
  const activeLodgings = sortLodgings(lodgings.filter((l) => l.status !== 'cancelled'));
  const activeTransits = sortTransits(transits.filter((t) => t.status !== 'cancelled'));
  const activeVisits = visits.filter((v) => v.status !== 'skipped');
  const startTs = parseIsoDateUtc(trip.start);

  const usedTransitIds = new Set<string>();
  const usedVisitIds = new Set<string>();
  const chapters: ItineraryBaseChapter[] = [];

  const firstLodging = activeLodgings[0] ?? null;
  const lastLodging = activeLodgings[activeLodgings.length - 1] ?? null;

  // 0. Trip-wide / multi-day mobility spans (e.g. rental cars spanning multiple nights/stays)
  const spanningTransits = activeTransits.filter((t) => isSpanningMobilityTransit(t));
  for (const t of spanningTransits) usedTransitIds.add(t.id);
  if (spanningTransits.length > 0) {
    chapters.push({
      kind: 'spanning',
      transits: spanningTransits,
    });
  }

  // 1. Arrival chapter
  const arrivalDate = firstLodging?.check_in ?? trip.start;
  const arrivalTransits = activeTransits.filter((t) => {
    if (usedTransitIds.has(t.id)) return false;
    if (firstLodging && t.to_lodging === firstLodging.id && !t.from_lodging) return true;
    if (arrivalDate && t.departure_date === arrivalDate && !t.from_lodging) {
      // Avoid claiming return flights on a single-day trip
      if (lastLodging && t.from_lodging === lastLodging.id) return false;
      return true;
    }
    return false;
  });
  for (const t of arrivalTransits) usedTransitIds.add(t.id);

  if (arrivalTransits.length > 0 || coverage.missingArrivalTransit) {
    chapters.push({
      kind: 'arrival',
      date: arrivalDate,
      transits: arrivalTransits,
      missing: coverage.missingArrivalTransit,
      targetLodging: firstLodging,
    });
  }

  // Helper to emit uncovered ranges strictly before a cutoff date
  const emittedGapKeys = new Set<string>();
  const emitGapsBefore = (cutoffDate: string | null) => {
    for (const r of coverage.uncoveredRanges) {
      const key = `${r.start}..${r.end}`;
      if (emittedGapKeys.has(key)) continue;
      if (cutoffDate === null || r.end <= cutoffDate) {
        emittedGapKeys.add(key);
        chapters.push({
          kind: 'uncovered_gap',
          start: r.start,
          end: r.end,
          nights: r.nights,
        });
      }
    }
  };

  // 2. Stays + inter-stay transfers + uncovered gaps
  for (let i = 0; i < activeLodgings.length; i++) {
    const stay = activeLodgings[i];
    emitGapsBefore(stay.check_in);

    const nights = computeLodgingNights(stay);
    const stayDays: BaseStayDay[] = [];
    const spanCount = Math.max(1, Math.min(60, nights));
    const lastStayDate = addDaysIso(stay.check_in, spanCount - 1) ?? stay.check_in;

    // Collect visits falling inside [stay.check_in, stay.check_out) — or on stay.check_out if it's the final stay
    const isLastStay = i === activeLodgings.length - 1;
    const visitCutoff = isLastStay ? stay.check_out : lastStayDate;

    const stayDateSet = new Set<string>();
    const stayVisits = activeVisits.filter((v) => {
      if (usedVisitIds.has(v.id) || !v.date) return false;
      return v.date >= stay.check_in && v.date <= visitCutoff;
    });
    for (const v of stayVisits) {
      usedVisitIds.add(v.id);
      if (v.date) stayDateSet.add(v.date);
    }

    const sortedStayDates = Array.from(stayDateSet).sort((a, b) => a.localeCompare(b));
    for (const d of sortedStayDates) {
      const dayVisits = stayVisits
        .filter((v) => v.date === d)
        .sort(
          (a, b) =>
            (a.time?.trim() || '99:99').localeCompare(b.time?.trim() || '99:99') ||
            a.sort_order - b.sort_order,
        )
        .map((v) => {
          const destination = destsById.get(v.destination) ?? null;
          return { visit: v, destination };
        });
      stayDays.push({
        date: d,
        dayNumber: computeDayNumber(d, startTs),
        visits: dayVisits,
        transits: [],
      });
    }

    chapters.push({
      kind: 'stay',
      lodging: stay,
      destination: stay.destination ? (destsById.get(stay.destination) ?? null) : null,
      nights,
      days: stayDays,
    });

    // Inter-stay transfer to next stay
    if (i < activeLodgings.length - 1) {
      const nextStay = activeLodgings[i + 1];
      const windowStart = stay.check_out <= nextStay.check_in ? stay.check_out : nextStay.check_in;
      const windowEnd = stay.check_out <= nextStay.check_in ? nextStay.check_in : stay.check_out;

      const transferTransits = activeTransits.filter((t) => {
        if (usedTransitIds.has(t.id) || t.mode === 'parking') return false;
        if (t.from_lodging === stay.id && t.to_lodging === nextStay.id) return true;
        if (t.from_lodging === stay.id || t.to_lodging === nextStay.id) {
          if (!t.departure_date) return true;
          return t.departure_date >= windowStart && t.departure_date <= windowEnd;
        }
        return Boolean(
          t.departure_date && t.departure_date >= windowStart && t.departure_date <= windowEnd,
        );
      });
      for (const t of transferTransits) usedTransitIds.add(t.id);

      const hasGap = coverage.interStayGaps.some(
        (g) => g.from.id === stay.id && g.to.id === nextStay.id,
      );
      if (transferTransits.length > 0 || hasGap) {
        chapters.push({
          kind: 'transfer',
          from: stay,
          to: nextStay,
          date: stay.check_out,
          transits: transferTransits,
          missing: hasGap,
        });
      }
    }
  }

  // Remaining uncovered night ranges after the last stay
  emitGapsBefore(null);

  // 3. Return chapter
  const returnDate = lastLodging?.check_out ?? trip.end;
  const returnTransits = activeTransits.filter((t) => {
    if (usedTransitIds.has(t.id)) return false;
    if (lastLodging && t.from_lodging === lastLodging.id) return true;
    if (returnDate && (t.departure_date === returnDate || t.arrival_date === returnDate)) {
      return true;
    }
    return false;
  });
  for (const t of returnTransits) usedTransitIds.add(t.id);

  if (returnTransits.length > 0 || coverage.missingReturnTransit) {
    chapters.push({
      kind: 'return',
      date: returnDate,
      transits: returnTransits,
      missing: coverage.missingReturnTransit,
      fromLodging: lastLodging,
    });
  }

  // 3.5. Route Sketch Waypoint chapters (with nearby unscheduled Visits + covered-by-Lodging hint)
  if (waypoints.length > 0) {
    const wpSummary = computeWaypointRouteSummary(waypoints);
    const visitsByWaypointIdx = new Map<
      number,
      Array<{ visit: Visit; destination: Destination | null }>
    >();

    // Group unscheduled mapped visits under their closest waypoint within 150 mi
    for (const v of activeVisits) {
      if (usedVisitIds.has(v.id) || v.date) continue;
      const dest = destsById.get(v.destination) ?? null;
      const coords = resolveVisitCoordinates(v, dest ?? undefined);
      if (!coords) continue;

      let bestIdx = -1;
      let bestDist = WAYPOINT_VISIT_GROUP_RADIUS_M;
      for (let wi = 0; wi < waypoints.length; wi++) {
        const wp = waypoints[wi];
        const dist = haversineDistanceMeters(
          coords.latitude,
          coords.longitude,
          wp.latitude,
          wp.longitude,
        );
        if (dist <= bestDist) {
          bestDist = dist;
          bestIdx = wi;
        }
      }

      if (bestIdx >= 0) {
        usedVisitIds.add(v.id);
        const list = visitsByWaypointIdx.get(bestIdx) ?? [];
        list.push({ visit: v, destination: dest });
        visitsByWaypointIdx.set(bestIdx, list);
      }
    }

    // Pre-resolve active lodging coordinates for covered-by-Lodging detection
    const mappedLodgings = activeLodgings
      .map((l) => ({ lodging: l, coords: resolveLodgingCoordinates(l, destsById) }))
      .filter(
        (entry): entry is { lodging: Lodging; coords: { latitude: number; longitude: number; source: 'lodging' | 'destination' } } =>
          entry.coords !== null,
      );

    for (let wi = 0; wi < waypoints.length; wi++) {
      const wp = waypoints[wi];
      let coveredByLodging: Lodging | null = null;
      let bestLodgingDist = WAYPOINT_LODGING_COVER_RADIUS_M;
      for (const entry of mappedLodgings) {
        const dist = haversineDistanceMeters(
          wp.latitude,
          wp.longitude,
          entry.coords.latitude,
          entry.coords.longitude,
        );
        if (dist <= bestLodgingDist) {
          bestLodgingDist = dist;
          coveredByLodging = entry.lodging;
        }
      }

      const legBefore = wi > 0 ? (wpSummary.legs[wi - 1] ?? null) : null;
      chapters.push({
        kind: 'waypoint',
        waypoint: wp,
        index: wi,
        totalWaypoints: waypoints.length,
        legMilesFromPrev: legBefore ? legBefore.miles : null,
        visits: visitsByWaypointIdx.get(wi) ?? [],
        coveredByLodging,
      });
    }
  }

  // 4. Unassigned visits/transits
  const datedVisits: Array<{ visit: Visit; destination: Destination | null }> = [];
  const unscheduledVisits: Array<{ visit: Visit; destination: Destination | null }> = [];
  for (const v of activeVisits) {
    if (usedVisitIds.has(v.id)) continue;
    const destination = destsById.get(v.destination) ?? null;
    if (v.date) datedVisits.push({ visit: v, destination });
    else unscheduledVisits.push({ visit: v, destination });
  }
  const unassignedTransits = activeTransits.filter((t) => !usedTransitIds.has(t.id));

  if (datedVisits.length > 0 || unscheduledVisits.length > 0 || unassignedTransits.length > 0) {
    chapters.push({
      kind: 'unassigned',
      datedVisits,
      unscheduledVisits,
      unassignedTransits,
    });
  }

  return { coverage, chapters };
}
