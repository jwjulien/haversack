import type { BudgetCategory } from './budget';
import { addDaysIso, parseIsoDateUtc } from './derived';
import type { Lodging, Transit } from './logistics';
import type { Visit } from './places';
import type { AnswersMap, TripStatus } from './types';
import { createTripWaypoint, type TripWaypoint } from './waypoints';

const MS_PER_DAY = 86_400_000;

export interface CloneSourceTrip {
  id: string;
  name: string;
  start: string | null;
  end: string | null;
  members: string[];
  answers: AnswersMap;
  setup: string | null;
  home_currency: string;
  notes: string;
  waypoints?: TripWaypoint[];
}

export interface TripCloneSource {
  trip: CloneSourceTrip;
  visits: Visit[];
  lodgings: Lodging[];
  transits: Transit[];
  budgetCategories: BudgetCategory[];
}

export interface TripCloneOptions {
  name: string;
  /** YYYY-MM-DD for a dated planning clone, or null/empty for an undated idea clone. */
  newStart: string | null;
  /** Optional list of member IDs for the cloned trip (defaults to source trip members). */
  members?: string[];
  includeVisits: boolean;
  excludeSkipNextTime: boolean;
  includeLodgings: boolean;
  includeTransits: boolean;
  includeWaypoints: boolean;
  includeOrderForm: boolean;
  includeBudgetCategories: boolean;
}

export interface ClonedTripDraft {
  name: string;
  start: string | null;
  end: string | null;
  members: string[];
  answers: AnswersMap;
  setup: string | null;
  status: TripStatus;
  home_currency: string;
  exchange_rates: Record<string, number>;
  notes: string;
  waypoints: TripWaypoint[];
}

export interface ClonedLodgingDraft {
  sourceId: string;
  payload: Omit<Lodging, 'id' | 'trip'>;
}

export interface ClonedTransitDraft {
  sourceFromLodging: string | null;
  sourceToLodging: string | null;
  payload: Omit<Transit, 'id' | 'trip' | 'from_lodging' | 'to_lodging'>;
}

export interface ClonedVisitDraft {
  payload: Omit<Visit, 'id' | 'trip'>;
}

export interface ClonedBudgetCategoryDraft {
  payload: Omit<BudgetCategory, 'id' | 'trip'>;
}

export interface TripClonePlan {
  deltaDays: number | null;
  trip: ClonedTripDraft;
  lodgings: ClonedLodgingDraft[];
  transits: ClonedTransitDraft[];
  visits: ClonedVisitDraft[];
  budgetCategories: ClonedBudgetCategoryDraft[];
  skippedVisitCount: number;
  omittedLodgingCount: number;
}

/**
 * Exact integer day delta `(toIso - fromIso)` in UTC days.
 * Returns null if either date is missing or invalid.
 */
export function diffIsoDays(
  fromIso: string | null | undefined,
  toIso: string | null | undefined,
): number | null {
  const fromTs = parseIsoDateUtc(fromIso);
  const toTs = parseIsoDateUtc(toIso);
  if (fromTs === null || toTs === null) return null;
  return Math.round((toTs - fromTs) / MS_PER_DAY);
}

/**
 * Shifts an ISO date string by `deltaDays`, returning null if `iso` is empty/invalid
 * or if `deltaDays` is null.
 */
export function shiftIsoDate(
  iso: string | null | undefined,
  deltaDays: number | null,
): string | null {
  if (!iso || deltaDays === null) return null;
  return addDaysIso(iso, deltaDays);
}

/**
 * Suggests a smart default name for a cloned trip:
 * - If `sourceName` starts or ends with a 4-digit year (1900-2099):
 *   - Replaces it with `newStart`'s year when provided and different, or increments by +1.
 *   - Increments by +1 when `newStart` is omitted.
 * - Otherwise appends ` (Copy)`.
 */
export function suggestClonedTripName(
  sourceName: string,
  newStart?: string | null,
): string {
  const trimmed = sourceName.trim();
  if (!trimmed) return 'Cloned Trip';

  const targetYearMatch = /^(\d{4})-\d{2}-\d{2}$/.exec((newStart ?? '').trim());
  const targetYear = targetYearMatch ? Number(targetYearMatch[1]) : null;

  const leadingMatch = /^((?:19|20)\d{2})(\b.*)$/.exec(trimmed);
  if (leadingMatch) {
    const oldYear = Number(leadingMatch[1]);
    const nextYear =
      targetYear !== null && targetYear !== oldYear ? targetYear : oldYear + 1;
    return `${nextYear}${leadingMatch[2]}`;
  }

  const trailingMatch = /^(.*\b)((?:19|20)\d{2})$/.exec(trimmed);
  if (trailingMatch) {
    const oldYear = Number(trailingMatch[2]);
    const nextYear =
      targetYear !== null && targetYear !== oldYear ? targetYear : oldYear + 1;
    return `${trailingMatch[1]}${nextYear}`;
  }

  return `${trimmed} (Copy)`;
}

/**
 * Computes a default suggested start date for cloning (source start + 1 calendar year,
 * preserving month/day with leap-day clamping), or null if the source trip has no start date.
 */
export function suggestNextYearStartDate(sourceStart: string | null | undefined): string | null {
  if (!sourceStart || parseIsoDateUtc(sourceStart) === null) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sourceStart.trim());
  if (!match) return null;
  const nextYear = Number(match[1]) + 1;
  const month = Number(match[2]);
  const day = Number(match[3]);
  const daysInMonth = new Date(Date.UTC(nextYear, month, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInMonth);
  return `${String(nextYear).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Pure planner that computes all sanitized record drafts for cloning a Trip.
 * Never mutates the source Trip or any source records.
 */
export function buildTripClonePlan(
  source: TripCloneSource,
  options: TripCloneOptions,
): TripClonePlan {
  const normalizedNewStart =
    options.newStart && parseIsoDateUtc(options.newStart) !== null
      ? options.newStart.trim()
      : null;

  const isDated = normalizedNewStart !== null;
  const deltaDays = isDated ? diffIsoDays(source.trip.start, normalizedNewStart) : null;

  const newEnd = isDated && deltaDays !== null ? shiftIsoDate(source.trip.end, deltaDays) : null;

  const clonedWaypoints: TripWaypoint[] =
    options.includeWaypoints && Array.isArray(source.trip.waypoints)
      ? source.trip.waypoints.map((wp) =>
          createTripWaypoint({
            label: wp.label,
            latitude: wp.latitude,
            longitude: wp.longitude,
            approx_nights: wp.approx_nights,
            notes: wp.notes,
          }),
        )
      : [];

  const tripDraft: ClonedTripDraft = {
    name: options.name.trim() || suggestClonedTripName(source.trip.name, normalizedNewStart),
    start: normalizedNewStart,
    end: newEnd,
    members:
      options.members && options.members.length > 0
        ? [...options.members]
        : [...source.trip.members],
    answers: options.includeOrderForm ? { ...source.trip.answers } : {},
    setup: options.includeOrderForm ? source.trip.setup : null,
    status: isDated ? 'planning' : 'idea',
    home_currency: source.trip.home_currency,
    exchange_rates: {},
    notes: source.trip.notes,
    waypoints: clonedWaypoints,
  };

  // Lodgings require check_in & check_out in PocketBase; only clone when dated.
  let lodgingDelta = deltaDays;
  if (isDated && lodgingDelta === null && source.lodgings.length > 0) {
    // Source trip had no start date, but has dated lodgings: anchor shift to earliest check_in.
    const sortedCheckIns = source.lodgings
      .map((l) => l.check_in)
      .filter((d) => parseIsoDateUtc(d) !== null)
      .sort();
    if (sortedCheckIns.length > 0) {
      lodgingDelta = diffIsoDays(sortedCheckIns[0], normalizedNewStart);
    }
  }

  const canCloneLodgings = options.includeLodgings && isDated && lodgingDelta !== null;
  const omittedLodgingCount =
    options.includeLodgings && !canCloneLodgings ? source.lodgings.length : 0;

  const lodgings: ClonedLodgingDraft[] = canCloneLodgings
    ? source.lodgings
        .map((l): ClonedLodgingDraft | null => {
          const checkIn = shiftIsoDate(l.check_in, lodgingDelta);
          const checkOut = shiftIsoDate(l.check_out, lodgingDelta);
          if (!checkIn || !checkOut) return null;
          return {
            sourceId: l.id,
            payload: {
              destination: l.destination,
              name: l.name,
              kind: l.kind,
              status: 'planned',
              check_in: checkIn,
              check_out: checkOut,
              check_in_time: l.check_in_time,
              check_out_time: l.check_out_time,
              address: l.address,
              url: l.url,
              confirmation_number: '',
              latitude: l.latitude,
              longitude: l.longitude,
              estimated_cost: l.estimated_cost,
              currency: l.currency,
              attributes: { ...l.attributes },
              notes: l.notes,
              requires_reservation: l.requires_reservation,
              booking_lead_value: l.booking_lead_value,
              booking_lead_unit: l.booking_lead_unit,
              booking_open_time: l.booking_open_time,
              book_by: shiftIsoDate(l.book_by, lodgingDelta),
              booking_reminder_dismissed: false,
            },
          };
        })
        .filter((x): x is ClonedLodgingDraft => x !== null)
    : [];

  const clonedLodgingIds = new Set(lodgings.map((l) => l.sourceId));

  const transits: ClonedTransitDraft[] = options.includeTransits
    ? source.transits.map((t) => ({
        sourceFromLodging:
          t.from_lodging && clonedLodgingIds.has(t.from_lodging) ? t.from_lodging : null,
        sourceToLodging:
          t.to_lodging && clonedLodgingIds.has(t.to_lodging) ? t.to_lodging : null,
        payload: {
          household: t.household ?? null,
          mode: t.mode,
          title: t.title,
          status: 'planned',
          departure_date: isDated ? shiftIsoDate(t.departure_date, deltaDays) : null,
          departure_time: t.departure_time,
          arrival_date: isDated ? shiftIsoDate(t.arrival_date, deltaDays) : null,
          arrival_time: t.arrival_time,
          sort_order: t.sort_order,
          origin_name: t.origin_name,
          origin_lat: t.origin_lat,
          origin_lng: t.origin_lng,
          destination_name: t.destination_name,
          destination_lat: t.destination_lat,
          destination_lng: t.destination_lng,
          carrier: t.carrier,
          reference_number: '',
          url: t.url,
          estimated_cost: t.estimated_cost,
          currency: t.currency,
          attributes: { ...t.attributes },
          notes: t.notes,
          requires_reservation: t.requires_reservation,
          booking_lead_value: t.booking_lead_value,
          booking_lead_unit: t.booking_lead_unit,
          booking_open_time: t.booking_open_time,
          book_by: isDated ? shiftIsoDate(t.book_by, deltaDays) : null,
          booking_reminder_dismissed: false,
        },
      }))
    : [];

  let skippedVisitCount = 0;
  const visits: ClonedVisitDraft[] = options.includeVisits
    ? source.visits
        .filter((v) => {
          if (options.excludeSkipNextTime && v.verdict === 'skip_next_time') {
            skippedVisitCount += 1;
            return false;
          }
          return true;
        })
        .map((v) => ({
          payload: {
            destination: v.destination,
            status: 'planned',
            date: isDated ? shiftIsoDate(v.date, deltaDays) : null,
            time: v.time,
            sort_order: v.sort_order,
            verdict: null,
            latitude: v.latitude ?? null,
            longitude: v.longitude ?? null,
            radius_m: v.radius_m ?? null,
            notes: v.notes,
            requires_reservation: v.requires_reservation,
            booking_lead_value: v.booking_lead_value,
            booking_lead_unit: v.booking_lead_unit,
            booking_open_time: v.booking_open_time,
            book_by: isDated ? shiftIsoDate(v.book_by, deltaDays) : null,
            booking_reminder_dismissed: false,
          },
        }))
    : [];

  const budgetCategories: ClonedBudgetCategoryDraft[] = options.includeBudgetCategories
    ? source.budgetCategories.map((c) => ({
        payload: {
          name: c.name,
          allowance_mode: c.allowance_mode,
          allowance_amount: c.allowance_amount,
          sort_order: c.sort_order,
        },
      }))
    : [];

  return {
    deltaDays,
    trip: tripDraft,
    lodgings,
    transits,
    visits,
    budgetCategories,
    skippedVisitCount,
    omittedLodgingCount,
  };
}
