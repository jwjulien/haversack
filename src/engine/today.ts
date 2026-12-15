import { addDaysIso, parseIsoDateUtc } from './derived';
import type { TripDocument } from './documents';
import { isTripActiveNow } from './emergency';
import {
  resolveLodgingCoordinates,
  sortLodgings,
  sortTransits,
  type Lodging,
  type ResolvedLodgingCoords,
  type Transit,
} from './logistics';
import type { Destination, Spot, Visit } from './places';
import type { JournalEntry, TripPhoto } from './timeline';
import type { TripEntry, TripStatus } from './types';

export interface ActiveTripCandidate {
  id: string;
  name: string;
  status: TripStatus;
  start: string | null;
  end: string | null;
}

export interface TodayVisitItem {
  visit: Visit;
  spot: Spot | null;
  destination: Destination | null;
  documents: TripDocument[];
  mapsUrl: string | null;
}

export interface TodayConfirmationItem {
  id: string;
  sourceKind: 'lodging' | 'transit' | 'visit';
  title: string;
  code: string;
  documents: TripDocument[];
}

export interface TodayDayOfChecklist {
  kind: 'departure' | 'return';
  label: string;
  tasks: TripEntry[];
}

export interface TodaySnapshot {
  date: string;
  todayIso: string;
  relativeLabel: string;
  dayNumber: number | null;
  totalDays: number | null;
  tonightLodgings: Lodging[];
  checkingInLodgings: Lodging[];
  checkingOutLodgings: Lodging[];
  primaryBase: Lodging | null;
  primaryBaseCoords: { latitude: number; longitude: number; label: string } | null;
  transits: Transit[];
  visits: TodayVisitItem[];
  unscheduledPlannedVisits: TodayVisitItem[];
  confirmations: TodayConfirmationItem[];
  dayOfChecklist: TodayDayOfChecklist | null;
  journalEntries: JournalEntry[];
  photos: TripPhoto[];
}

const MS_PER_DAY = 86_400_000;

/**
 * Returns today's local date as `YYYY-MM-DD`.
 */
export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Formats an ISO date (`YYYY-MM-DD`) into a concise human label like `Mon, Jul 6`.
 */
export function formatShortDayLabel(isoDate: string): string {
  const ts = parseIsoDateUtc(isoDate);
  if (ts === null) return isoDate;
  return new Date(ts).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Returns `'Today'`, `'Yesterday'`, `'Tomorrow'`, or a short weekday/date label.
 */
export function relativeDayLabel(targetIso: string, todayIso: string): string {
  if (targetIso === todayIso) return 'Today';
  if (targetIso === addDaysIso(todayIso, -1)) return 'Yesterday';
  if (targetIso === addDaysIso(todayIso, 1)) return 'Tomorrow';
  return formatShortDayLabel(targetIso);
}

/**
 * Builds an external Google Maps search/directions URL for coordinates or an address/name.
 */
export function buildExternalMapsUrl(opts: {
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  name?: string | null;
}): string | null {
  if (
    typeof opts.latitude === 'number' &&
    Number.isFinite(opts.latitude) &&
    typeof opts.longitude === 'number' &&
    Number.isFinite(opts.longitude) &&
    !(opts.latitude === 0 && opts.longitude === 0)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${opts.latitude},${opts.longitude}`,
    )}`;
  }
  const text = (opts.address || '').trim() || (opts.name || '').trim();
  if (!text) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;
}

/**
 * Returns true when `todayIso` falls within `[trip.start, trip.end ?? trip.start]`.
 * Returns false if `trip.start` is unset.
 */
export function isTodayWithinTripDates(
  trip: { start: string | null; end: string | null },
  todayIso: string = getLocalTodayIso(),
): boolean {
  if (!trip.start) return false;
  const end = trip.end ?? trip.start;
  return todayIso >= trip.start && todayIso <= end;
}

/**
 * Filters and prioritizes Trips that are currently active (explicit `status === 'active'`
 * or today's date falls within `[start, end]`).
 */
export function pickActiveTodayTrips<T extends ActiveTripCandidate>(
  trips: readonly T[],
  todayIso: string = getLocalTodayIso(),
): T[] {
  return trips
    .filter((t) => isTripActiveNow(t, todayIso))
    .sort((a, b) => {
      const aActive = a.status === 'active' ? 0 : 1;
      const bActive = b.status === 'active' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      const aStart = a.start ?? '9999-99-99';
      const bStart = b.start ?? '9999-99-99';
      if (aStart !== bStart) return aStart.localeCompare(bStart);
      return a.name.localeCompare(b.name);
    });
}

export interface BuildTodaySnapshotInput {
  trip: {
    id: string;
    start: string | null;
    end: string | null;
    destinations: string[];
  };
  targetDate: string;
  todayIso?: string;
  lodgings: readonly Lodging[];
  transits: readonly Transit[];
  visits: readonly Visit[];
  spots: readonly Spot[];
  destinations: readonly Destination[];
  documents: readonly TripDocument[];
  entries: readonly TripEntry[];
  journalEntries: readonly JournalEntry[];
  photos: readonly TripPhoto[];
}

/**
 * Pure projection of a Trip for a single target date (`Today`, `Yesterday`, `Tomorrow`, etc.).
 */
export function buildTodaySnapshot(input: BuildTodaySnapshotInput): TodaySnapshot {
  const { trip, targetDate } = input;
  const todayIso = input.todayIso ?? getLocalTodayIso();

  const spotsById = new Map<string, Spot>(input.spots.map((s) => [s.id, s]));
  const destsById = new Map<string, Destination>(input.destinations.map((d) => [d.id, d]));

  const startTs = parseIsoDateUtc(trip.start);
  const endTs = parseIsoDateUtc(trip.end);
  const targetTs = parseIsoDateUtc(targetDate);

  let dayNumber: number | null = null;
  if (startTs !== null && targetTs !== null && targetTs >= startTs) {
    dayNumber = Math.round((targetTs - startTs) / MS_PER_DAY) + 1;
  }
  let totalDays: number | null = null;
  if (startTs !== null && endTs !== null && endTs >= startTs) {
    totalDays = Math.round((endTs - startTs) / MS_PER_DAY) + 1;
  }

  // Active Lodgings
  const nonCancelledLodgings = sortLodgings(
    input.lodgings.filter((l) => l.status !== 'cancelled'),
  );
  const tonightLodgings = nonCancelledLodgings.filter(
    (l) => Boolean(l.check_in && l.check_out) && l.check_in <= targetDate && targetDate < l.check_out,
  );
  const checkingInLodgings = nonCancelledLodgings.filter((l) => l.check_in === targetDate);
  const checkingOutLodgings = nonCancelledLodgings.filter((l) => l.check_out === targetDate);

  const primaryBase =
    tonightLodgings[0] ?? checkingInLodgings[0] ?? checkingOutLodgings[0] ?? null;

  let primaryBaseCoords: TodaySnapshot['primaryBaseCoords'] = null;
  if (primaryBase) {
    const resolved: ResolvedLodgingCoords | null = resolveLodgingCoordinates(
      primaryBase,
      spotsById,
      destsById,
    );
    if (resolved) {
      primaryBaseCoords = {
        latitude: resolved.latitude,
        longitude: resolved.longitude,
        label: primaryBase.name,
      };
    }
  }
  if (!primaryBaseCoords) {
    for (const destId of trip.destinations) {
      const dest = destsById.get(destId);
      if (dest && dest.latitude !== null && dest.longitude !== null) {
        primaryBaseCoords = {
          latitude: dest.latitude,
          longitude: dest.longitude,
          label: dest.name,
        };
        break;
      }
    }
  }

  // Transits departing or arriving on targetDate
  const transits = sortTransits(
    input.transits.filter(
      (t) =>
        t.status !== 'cancelled' &&
        (t.departure_date === targetDate || t.arrival_date === targetDate),
    ),
  );

  // Documents indexed by entity
  const docsByLodging = new Map<string, TripDocument[]>();
  const docsByTransit = new Map<string, TripDocument[]>();
  const docsByVisit = new Map<string, TripDocument[]>();
  for (const doc of input.documents) {
    for (const lodgingId of doc.lodgings) {
      const list = docsByLodging.get(lodgingId) ?? [];
      list.push(doc);
      docsByLodging.set(lodgingId, list);
    }
    for (const transitId of doc.transits) {
      const list = docsByTransit.get(transitId) ?? [];
      list.push(doc);
      docsByTransit.set(transitId, list);
    }
    for (const visitId of doc.visits) {
      const list = docsByVisit.get(visitId) ?? [];
      list.push(doc);
      docsByVisit.set(visitId, list);
    }
  }

  const hydrateVisit = (visit: Visit): TodayVisitItem => {
    const spot = spotsById.get(visit.spot) ?? null;
    const destination = spot ? (destsById.get(spot.destination) ?? null) : null;
    return {
      visit,
      spot,
      destination,
      documents: docsByVisit.get(visit.id) ?? [],
      mapsUrl: spot
        ? buildExternalMapsUrl({
            latitude: spot.latitude,
            longitude: spot.longitude,
            address: spot.address,
            name: destination ? `${spot.name}, ${destination.name}` : spot.name,
          })
        : null,
    };
  };

  const visits = input.visits
    .filter((v) => v.date === targetDate)
    .sort((a, b) => {
      const ta = a.time?.trim() || '99:99';
      const tb = b.time?.trim() || '99:99';
      if (ta !== tb) return ta.localeCompare(tb);
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      const na = spotsById.get(a.spot)?.name ?? '';
      const nb = spotsById.get(b.spot)?.name ?? '';
      return na.localeCompare(nb);
    })
    .map(hydrateVisit);

  const unscheduledPlannedVisits = input.visits
    .filter((v) => !v.date && v.status === 'planned')
    .sort((a, b) => {
      const na = spotsById.get(a.spot)?.name ?? '';
      const nb = spotsById.get(b.spot)?.name ?? '';
      return na.localeCompare(nb);
    })
    .map(hydrateVisit);

  // Glanceable Confirmation Vault for today
  const confirmations: TodayConfirmationItem[] = [];
  const seenLodgingIds = new Set<string>();
  for (const l of [...tonightLodgings, ...checkingInLodgings, ...checkingOutLodgings]) {
    if (seenLodgingIds.has(l.id)) continue;
    seenLodgingIds.add(l.id);
    const docs = docsByLodging.get(l.id) ?? [];
    if (l.confirmation_number.trim() || docs.length > 0) {
      confirmations.push({
        id: `lodging:${l.id}`,
        sourceKind: 'lodging',
        title: l.name,
        code: l.confirmation_number.trim(),
        documents: docs,
      });
    }
  }
  for (const t of transits) {
    const docs = docsByTransit.get(t.id) ?? [];
    if (t.reference_number.trim() || docs.length > 0) {
      confirmations.push({
        id: `transit:${t.id}`,
        sourceKind: 'transit',
        title: t.title,
        code: t.reference_number.trim(),
        documents: docs,
      });
    }
  }
  for (const item of visits) {
    if (item.documents.length > 0) {
      const firstCode =
        item.documents.find((d) => d.confirmation_code.trim())?.confirmation_code.trim() ?? '';
      confirmations.push({
        id: `visit:${item.visit.id}`,
        sourceKind: 'visit',
        title: item.spot?.name ?? 'Scheduled Stop',
        code: firstCode,
        documents: item.documents,
      });
    }
  }

  // Day-of-Departure / Return-Day Punch List tasks
  let dayOfChecklist: TodayDayOfChecklist | null = null;
  const isDepartureDay = Boolean(trip.start && targetDate === trip.start);
  const isReturnDay = Boolean(trip.end && targetDate === trip.end);
  if (isDepartureDay || isReturnDay) {
    const pendingTasks = input.entries
      .filter(
        (e) =>
          e.kind === 'task' &&
          e.state === 'pending' &&
          e.due !== null &&
          e.due <= targetDate,
      )
      .sort((a, b) => {
        const da = a.due ?? '9999-99-99';
        const db = b.due ?? '9999-99-99';
        if (da !== db) return da.localeCompare(db);
        return a.name.localeCompare(b.name);
      });
    if (pendingTasks.length > 0) {
      dayOfChecklist = {
        kind: isDepartureDay ? 'departure' : 'return',
        label:
          isDepartureDay && isReturnDay
            ? 'Trip Day Checklist'
            : isDepartureDay
              ? 'Departure Day Checklist'
              : 'Return Day Checklist',
        tasks: pendingTasks,
      };
    }
  }

  // Journal entries & photos for targetDate
  const journalEntries = input.journalEntries
    .filter((j) => j.date === targetDate)
    .sort((a, b) => {
      const ta = a.time?.trim() || '99:99';
      const tb = b.time?.trim() || '99:99';
      if (ta !== tb) return ta.localeCompare(tb);
      return a.sort_order - b.sort_order;
    });

  const todayVisitIds = new Set(visits.map((v) => v.visit.id));
  const todayJournalIds = new Set(journalEntries.map((j) => j.id));
  const photos = input.photos.filter((p) => {
    if (p.visit && todayVisitIds.has(p.visit)) return true;
    if (p.journal_entry && todayJournalIds.has(p.journal_entry)) return true;
    if (!p.visit && !p.journal_entry && p.created.startsWith(targetDate)) return true;
    return false;
  });

  return {
    date: targetDate,
    todayIso,
    relativeLabel: relativeDayLabel(targetDate, todayIso),
    dayNumber,
    totalDays,
    tonightLodgings,
    checkingInLodgings,
    checkingOutLodgings,
    primaryBase,
    primaryBaseCoords,
    transits,
    visits,
    unscheduledPlannedVisits,
    confirmations,
    dayOfChecklist,
    journalEntries,
    photos,
  };
}
