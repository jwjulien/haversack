import { addDaysIso, parseIsoDateUtc } from './derived';
import type { Lodging, LodgingStatus, Transit, TransitStatus } from './logistics';
import type { Destination, Visit, VisitStatus } from './places';
import type { BookingSourceKind, TripEntry, TripEntryState } from './types';

export type BookingLeadUnit = 'days' | 'months';

export interface PlaceBookingFields {
  requires_reservation?: boolean;
  booking_lead_value?: number | null;
  booking_lead_unit?: BookingLeadUnit | null;
  booking_open_time?: string | null;
  booking_url?: string;
  booking_notes?: string;
}

export interface TripBookingFields {
  requires_reservation?: boolean;
  booking_lead_value?: number | null;
  booking_lead_unit?: BookingLeadUnit | null;
  booking_open_time?: string | null;
  book_by?: string | null;
  booking_reminder_dismissed?: boolean;
}

export interface ResolvedBookingConfig {
  requiresReservation: boolean;
  leadValue: number | null;
  leadUnit: BookingLeadUnit | null;
  openTime: string | null;
  bookBy: string | null;
  bookingUrl: string;
  bookingNotes: string;
  inheritedFromSpot: boolean;
}

export interface BookingReminderSuggestion {
  key: string;
  kind: BookingSourceKind;
  entityId: string;
  entityName: string;
  anchorDate: string | null;
  dueDate: string | null;
  openTime: string | null;
  bookingUrl: string;
  bookingNotes: string;
  taskTitle: string;
  reasonLabel: string;
  leadSummary: string | null;
}

export interface UrgentBookingReminder {
  entry: TripEntry;
  urgency: 'overdue' | 'upcoming';
  daysUntilDue: number;
}

export interface LinkedBookingSyncPatch {
  state?: TripEntryState;
  skip_reason?: string;
  due?: string | null;
  booking_open_time?: string | null;
  booking_url?: string | null;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HH_MM_RE = /^(\d{1,2}):(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/**
 * Exact UTC calendar-month subtraction with month-end clamping.
 * Example:
 * - `subtractMonthsIso('2026-07-24', 6)` => `'2026-01-24'`
 * - `subtractMonthsIso('2026-08-31', 6)` => `'2026-02-28'`
 * - `subtractMonthsIso('2024-08-31', 6)` => `'2024-02-29'`
 */
export function subtractMonthsIso(
  isoDate: string | null | undefined,
  months: number,
): string | null {
  if (!isoDate || !Number.isFinite(months)) return null;
  if (parseIsoDateUtc(isoDate) === null) return null;
  const match = ISO_DATE_RE.exec(isoDate.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]); // 1-12
  const day = Number(match[3]); // 1-31

  const wholeMonths = Math.trunc(months);
  const totalMonths = year * 12 + (month - 1) - wholeMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIdx = ((totalMonths % 12) + 12) % 12; // 0-11

  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonthIdx + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  const y = String(targetYear).padStart(4, '0');
  const m = String(targetMonthIdx + 1).padStart(2, '0');
  const d = String(clampedDay).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Exact integer-day subtraction.
 */
export function subtractDaysIso(
  isoDate: string | null | undefined,
  days: number,
): string | null {
  if (!Number.isFinite(days)) return null;
  return addDaysIso(isoDate, -Math.trunc(days));
}

/**
 * Formats `"08:00"` -> `"8:00 AM"`, `"14:30"` -> `"2:30 PM"`, preserving arbitrary non-HH:MM text.
 */
export function formatBookingOpenTime(timeStr: string | null | undefined): string | null {
  const trimmed = timeStr?.trim();
  if (!trimmed) return null;
  const m = HH_MM_RE.exec(trimmed);
  if (!m) return trimmed;
  const h24 = Number(m[1]);
  const mins = m[2];
  if (h24 < 0 || h24 > 23) return trimmed;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mins} ${suffix}`;
}

/**
 * Formats a compact human-readable lead time summary, e.g. `"6 months prior · opens 8:00 AM"`.
 */
export function formatLeadTimeSummary(
  value: number | null | undefined,
  unit: BookingLeadUnit | null | undefined,
  openTime?: string | null,
): string | null {
  const parts: string[] = [];
  if (typeof value === 'number' && Number.isFinite(value) && value > 0 && unit) {
    const whole = Math.trunc(value);
    const label = unit === 'months' ? (whole === 1 ? 'month' : 'months') : whole === 1 ? 'day' : 'days';
    parts.push(`${whole} ${label} prior`);
  }
  const formattedTime = formatBookingOpenTime(openTime);
  if (formattedTime) {
    parts.push(`opens ${formattedTime}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * Resolves effective booking metadata for a trip entity (Lodging, Transit, or Visit),
 * inheriting evergreen hints from an optional linked `Spot` unless overridden on the entity.
 */
export function resolveBookingConfig(
  entity: TripBookingFields & { url?: string },
  place?: Destination | null,
): ResolvedBookingConfig {
  const entityBookBy = entity.book_by && parseIsoDateUtc(entity.book_by) !== null ? entity.book_by : null;
  const entityLeadValue =
    typeof entity.booking_lead_value === 'number' &&
    Number.isFinite(entity.booking_lead_value) &&
    entity.booking_lead_value > 0
      ? Math.trunc(entity.booking_lead_value)
      : null;
  const entityLeadUnit: BookingLeadUnit | null =
    entityLeadValue !== null && (entity.booking_lead_unit === 'days' || entity.booking_lead_unit === 'months')
      ? entity.booking_lead_unit
      : null;

  const placeLeadValue =
    typeof place?.booking_lead_value === 'number' &&
    Number.isFinite(place.booking_lead_value) &&
    place.booking_lead_value > 0
      ? Math.trunc(place.booking_lead_value)
      : null;
  const placeLeadUnit: BookingLeadUnit | null =
    placeLeadValue !== null && (place?.booking_lead_unit === 'days' || place?.booking_lead_unit === 'months')
      ? place.booking_lead_unit
      : null;

  const hasEntityLead = entityLeadValue !== null && entityLeadUnit !== null;
  const leadValue = hasEntityLead ? entityLeadValue : placeLeadValue;
  const leadUnit = hasEntityLead ? entityLeadUnit : placeLeadUnit;

  const openTime = entity.booking_open_time?.trim() || place?.booking_open_time?.trim() || null;
  const bookingUrl =
    entity.url?.trim() || place?.booking_url?.trim() || place?.url?.trim() || '';
  const bookingNotes = place?.booking_notes?.trim() || '';

  const entityExplicit =
    Boolean(entity.requires_reservation) || Boolean(entityBookBy) || hasEntityLead;
  const placeRequires = Boolean(place?.requires_reservation);
  const requiresReservation = entityExplicit || placeRequires;
  const inheritedFromSpot = !entityExplicit && placeRequires;

  return {
    requiresReservation,
    leadValue,
    leadUnit,
    openTime,
    bookBy: entityBookBy,
    bookingUrl,
    bookingNotes,
    inheritedFromSpot,
  };
}

/**
 * Computes the booking opening/due ISO date from an anchor date and resolved booking config.
 * Explicit `bookBy` always takes precedence over relative lead-time math.
 */
export function computeBookingDueDate(
  anchorDate: string | null | undefined,
  config: Pick<ResolvedBookingConfig, 'bookBy' | 'leadValue' | 'leadUnit'>,
): string | null {
  if (config.bookBy && parseIsoDateUtc(config.bookBy) !== null) {
    return config.bookBy;
  }
  if (!anchorDate || parseIsoDateUtc(anchorDate) === null) return null;
  if (config.leadValue === null || config.leadValue <= 0 || !config.leadUnit) {
    return null;
  }
  return config.leadUnit === 'months'
    ? subtractMonthsIso(anchorDate, config.leadValue)
    : subtractDaysIso(anchorDate, config.leadValue);
}

/**
 * Builds the default Punch List task title for a booking reminder.
 */
export function formatBookingTaskTitle(
  entityName: string,
  openTime?: string | null,
): string {
  const base = `Book ${entityName.trim()}`;
  const formattedTime = formatBookingOpenTime(openTime);
  return formattedTime ? `${base} (opens ${formattedTime})` : base;
}

/**
 * Computes reviewable booking reminder suggestions for all eligible `planned`, non-dismissed,
 * unlinked Lodging, Transit, and Visit items on a Trip.
 */
export function computeBookingReminderSuggestions(
  trip: { start: string | null },
  lodgings: Lodging[],
  transits: Transit[],
  visits: Visit[],
  destinationsById: Map<string, Destination>,
  entries: TripEntry[],
): BookingReminderSuggestion[] {
  const linkedKeys = new Set<string>();
  for (const entry of entries) {
    if (entry.booking_source_kind && entry.booking_source_id) {
      linkedKeys.add(`${entry.booking_source_kind}:${entry.booking_source_id}`);
    }
  }

  const suggestions: BookingReminderSuggestion[] = [];

  const pushIfEligible = (
    kind: BookingSourceKind,
    entityId: string,
    entityName: string,
    anchorDate: string | null,
    dismissed: boolean | undefined,
    config: ResolvedBookingConfig,
  ) => {
    if (!config.requiresReservation) return;
    if (dismissed) return;
    const key = `${kind}:${entityId}`;
    if (linkedKeys.has(key)) return;

    const dueDate = computeBookingDueDate(anchorDate, config);
    // Require either a dated trip/entity or an explicit book_by date to suggest a reminder.
    if (!anchorDate && !dueDate) return;

    const leadSummary = formatLeadTimeSummary(config.leadValue, config.leadUnit, config.openTime);
    let reasonLabel: string;
    if (config.bookBy) {
      reasonLabel = `Explicit book-by date (${config.bookBy})`;
    } else if (config.leadValue && config.leadUnit && anchorDate) {
      const unitLabel =
        config.leadUnit === 'months'
          ? config.leadValue === 1
            ? 'month'
            : 'months'
          : config.leadValue === 1
            ? 'day'
            : 'days';
      reasonLabel = `${config.leadValue} ${unitLabel} before ${anchorDate}`;
    } else {
      reasonLabel = 'Reservation required (set lead time or book-by date for exact due date)';
    }

    suggestions.push({
      key,
      kind,
      entityId,
      entityName,
      anchorDate,
      dueDate,
      openTime: config.openTime,
      bookingUrl: config.bookingUrl,
      bookingNotes: config.bookingNotes,
      taskTitle: formatBookingTaskTitle(entityName, config.openTime),
      reasonLabel,
      leadSummary,
    });
  };

  for (const l of lodgings) {
    if (l.status !== 'planned') continue;
    const place = l.destination ? destinationsById.get(l.destination) ?? null : null;
    const config = resolveBookingConfig(l, place);
    const anchorDate = l.check_in || trip.start || null;
    pushIfEligible('lodging', l.id, l.name, anchorDate, l.booking_reminder_dismissed, config);
  }

  for (const t of transits) {
    if (t.status !== 'planned') continue;
    const config = resolveBookingConfig(t, null);
    const anchorDate = t.departure_date || trip.start || null;
    pushIfEligible('transit', t.id, t.title, anchorDate, t.booking_reminder_dismissed, config);
  }

  for (const v of visits) {
    if (v.status !== 'planned') continue;
    const place = destinationsById.get(v.destination) ?? null;
    if (!place) continue;
    const config = resolveBookingConfig(v, place);
    const anchorDate = v.date || trip.start || null;
    pushIfEligible('visit', v.id, place.name, anchorDate, v.booking_reminder_dismissed, config);
  }

  // Sort by soonest due date first (items without dueDate last), then alphabetically.
  return suggestions.sort((a, b) => {
    const da = a.dueDate ?? '9999-99-99';
    const db = b.dueDate ?? '9999-99-99';
    if (da !== db) return da.localeCompare(db);
    return a.entityName.localeCompare(b.entityName);
  });
}

/**
 * Computes the minimal patch needed to keep a linked Punch List entry synchronized
 * when its underlying Lodging, Transit, or Visit changes status or dates.
 * Returns `null` if no update is needed.
 */
export function computeLinkedEntrySyncPatch(
  entry: TripEntry,
  entityKind: BookingSourceKind,
  entityStatus: LodgingStatus | TransitStatus | VisitStatus,
  nextDue: string | null,
  nextOpenTime: string | null,
  nextUrl: string,
): LinkedBookingSyncPatch | null {
  const patch: LinkedBookingSyncPatch = {};

  if (entry.state === 'pending') {
    if (
      (entityKind === 'lodging' && (entityStatus === 'booked' || entityStatus === 'stayed')) ||
      (entityKind === 'transit' && (entityStatus === 'booked' || entityStatus === 'completed')) ||
      (entityKind === 'visit' && entityStatus === 'visited')
    ) {
      patch.state = 'done';
    } else if (
      (entityKind === 'lodging' && entityStatus === 'cancelled') ||
      (entityKind === 'transit' && entityStatus === 'cancelled') ||
      (entityKind === 'visit' && entityStatus === 'skipped')
    ) {
      patch.state = 'skipped';
      patch.skip_reason =
        entityKind === 'lodging'
          ? 'Lodging cancelled'
          : entityKind === 'transit'
            ? 'Transit cancelled'
            : 'Visit skipped';
    } else {
      // Still planned/pending: keep due date, open time, and URL in sync if shifted.
      if ((entry.due ?? null) !== (nextDue ?? null)) {
        patch.due = nextDue;
      }
      if ((entry.booking_open_time ?? null) !== (nextOpenTime ?? null)) {
        patch.booking_open_time = nextOpenTime;
      }
      if ((entry.booking_url ?? '') !== (nextUrl ?? '')) {
        patch.booking_url = nextUrl || null;
      }
    }
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * Returns pending itinerary-linked booking tasks that are overdue or due within `windowDays`
 * (default 14 days) relative to `todayIso`, sorted by soonest due date first.
 */
export function getUrgentBookingReminders(
  entries: TripEntry[],
  todayIso: string,
  windowDays = 14,
): UrgentBookingReminder[] {
  const todayTs = parseIsoDateUtc(todayIso);
  if (todayTs === null) return [];

  const urgent: UrgentBookingReminder[] = [];
  for (const entry of entries) {
    if (entry.kind !== 'task' || entry.state !== 'pending') continue;
    if (!entry.booking_source_id || !entry.due) continue;
    const dueTs = parseIsoDateUtc(entry.due);
    if (dueTs === null) continue;

    const daysUntilDue = Math.round((dueTs - todayTs) / MS_PER_DAY);
    if (daysUntilDue <= windowDays) {
      urgent.push({
        entry,
        urgency: daysUntilDue < 0 ? 'overdue' : 'upcoming',
        daysUntilDue,
      });
    }
  }

  return urgent.sort(
    (a, b) => a.daysUntilDue - b.daysUntilDue || a.entry.name.localeCompare(b.entry.name),
  );
}
