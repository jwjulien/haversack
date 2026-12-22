import {
  computeBookingDueDate,
  computeLinkedEntrySyncPatch,
  resolveBookingConfig,
  type BookingReminderSuggestion,
  type BookingSourceKind,
  type Destination,
  type Lodging,
  type Transit,
  type TripEntry,
  type Visit,
} from '@/engine';
import { updateLodging, updateTransit } from './pb-logistics';
import { updateVisit } from './pb-places';
import { addLateTripEntry, listTripEntries, updateTripEntry } from './pb-trips';

/**
 * Accepts a reviewable booking reminder suggestion, creating a linked Punch List task
 * in the active household's trip entries.
 */
export async function acceptBookingReminder(
  tripId: string,
  suggestion: BookingReminderSuggestion,
): Promise<TripEntry> {
  return addLateTripEntry({
    trip: tripId,
    item: null,
    name: suggestion.taskTitle,
    kind: 'task',
    qty: 1,
    location_path: [],
    sources: ['Booking reminder'],
    due: suggestion.dueDate,
    booking_source_kind: suggestion.kind,
    booking_source_id: suggestion.entityId,
    booking_url: suggestion.bookingUrl || null,
    booking_open_time: suggestion.openTime,
  });
}

/**
 * Dismisses a booking reminder suggestion so it stays suppressed for that trip item.
 */
export async function dismissBookingReminder(
  kind: BookingSourceKind,
  entityId: string,
): Promise<void> {
  if (kind === 'lodging') {
    await updateLodging(entityId, { booking_reminder_dismissed: true });
  } else if (kind === 'transit') {
    await updateTransit(entityId, { booking_reminder_dismissed: true });
  } else {
    await updateVisit(entityId, { booking_reminder_dismissed: true });
  }
}

/**
 * Synchronizes any linked Punch List entry when a Lodging, Transit, or Visit is updated
 * (status transitions and pending due-date recalculation).
 */
export async function syncBookingReminderForEntity(
  trip: { id: string; start: string | null },
  kind: BookingSourceKind,
  entity: Lodging | Transit | Visit,
  place?: Destination | null,
  existingEntries?: TripEntry[],
): Promise<boolean> {
  const entries = existingEntries ?? (await listTripEntries(trip.id).catch(() => []));
  const linked = entries.filter(
    (e) => e.booking_source_kind === kind && e.booking_source_id === entity.id,
  );
  if (linked.length === 0) return false;

  const config = resolveBookingConfig(entity, place);
  let anchorDate: string | null = trip.start;
  if (kind === 'lodging') {
    anchorDate = (entity as Lodging).check_in || trip.start;
  } else if (kind === 'transit') {
    anchorDate = (entity as Transit).departure_date || trip.start;
  } else {
    anchorDate = (entity as Visit).date || trip.start;
  }

  const nextDue = computeBookingDueDate(anchorDate, config);
  let updatedAny = false;

  for (const entry of linked) {
    const patch = computeLinkedEntrySyncPatch(
      entry,
      kind,
      entity.status,
      nextDue,
      config.openTime,
      config.bookingUrl,
    );
    if (patch) {
      await updateTripEntry(entry.id, patch);
      updatedAny = true;
    }
  }

  return updatedAny;
}

/**
 * Recalculates due dates for pending linked booking tasks when `trip.start` changes.
 */
export async function syncBookingRemindersOnTripDateChange(
  trip: { id: string; start: string | null },
  lodgings: Lodging[],
  transits: Transit[],
  visits: Visit[],
  destinationsById: Map<string, Destination>,
  entries: TripEntry[],
): Promise<void> {
  const lodgingsById = new Map(lodgings.map((l) => [l.id, l]));
  const transitsById = new Map(transits.map((t) => [t.id, t]));
  const visitsById = new Map(visits.map((v) => [v.id, v]));

  for (const entry of entries) {
    if (entry.state !== 'pending' || !entry.booking_source_kind || !entry.booking_source_id) {
      continue;
    }
    if (entry.booking_source_kind === 'lodging') {
      const l = lodgingsById.get(entry.booking_source_id);
      if (!l) continue;
      const place = l.destination ? destinationsById.get(l.destination) ?? null : null;
      await syncBookingReminderForEntity(trip, 'lodging', l, place, [entry]);
    } else if (entry.booking_source_kind === 'transit') {
      const t = transitsById.get(entry.booking_source_id);
      if (!t) continue;
      await syncBookingReminderForEntity(trip, 'transit', t, null, [entry]);
    } else {
      const v = visitsById.get(entry.booking_source_id);
      if (!v) continue;
      const place = destinationsById.get(v.destination) ?? null;
      await syncBookingReminderForEntity(trip, 'visit', v, place, [entry]);
    }
  }
}
