import { addDaysIso, parseIsoDateUtc } from './derived';
import type { Lodging, Transit } from './logistics';
import type { Destination, Visit } from './places';

export interface JournalEntry {
  id: string;
  trip: string;
  date: string;
  time: string | null;
  sort_order: number;
  title: string;
  body: string;
  author: string | null;
}

export interface TripPhoto {
  id: string;
  collectionId: string;
  collectionName: string;
  trip: string;
  visit: string | null;
  journal_entry: string | null;
  file: string;
  caption: string;
  uploaded_by: string | null;
  latitude?: number | null;
  longitude?: number | null;
  taken_at?: string | null;
  created: string;
}

export type TimelineItem =
  | {
      kind: 'visit';
      time: string | null;
      sort_order: number;
      visit: Visit;
      destination: Destination | null;
    }
  | {
      kind: 'lodging';
      time: string | null;
      sort_order: number;
      lodging: Lodging;
      destination: Destination | null;
    }
  | {
      kind: 'transit';
      time: string | null;
      sort_order: number;
      transit: Transit;
    }
  | {
      kind: 'journal';
      time: string | null;
      sort_order: number;
      entry: JournalEntry;
    };

export interface TimelineDay {
  /** ISO YYYY-MM-DD date, or null for the "Undated" bucket. */
  date: string | null;
  /** 1-based day index relative to trip.start when within/after trip.start, else null. */
  dayNumber: number | null;
  /** Lodging stays spanning this day (after check-in day). */
  stayingAt: Array<{ lodging: Lodging; destination: Destination | null }>;
  items: TimelineItem[];
}

function getTimelineItemId(item: TimelineItem): string {
  switch (item.kind) {
    case 'visit':
      return item.visit.id;
    case 'lodging':
      return item.lodging.id;
    case 'transit':
      return item.transit.id;
    case 'journal':
      return item.entry.id;
  }
}

function compareTimelineItems(a: TimelineItem, b: TimelineItem): number {
  const ta = a.time?.trim() || '99:99';
  const tb = b.time?.trim() || '99:99';
  if (ta !== tb) return ta.localeCompare(tb);
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  return getTimelineItemId(a).localeCompare(getTimelineItemId(b));
}

/**
 * Builds a chronological day-by-day Trip Timeline interleaving Transit legs,
 * Lodging check-ins, Visits, and Journal Entries, plus "Staying at…" banners on spanned days.
 */
export function buildTripTimeline(
  trip: { start: string | null; end: string | null },
  visits: Visit[],
  destsById: Map<string, Destination>,
  journalEntries: JournalEntry[],
  lodgings: Lodging[] = [],
  transits: Transit[] = [],
): TimelineDay[] {
  const dateSet = new Set<string>();

  // Include every calendar day from trip.start..trip.end (capped at 90 days for safety)
  const startTs = parseIsoDateUtc(trip.start);
  const endTs = parseIsoDateUtc(trip.end);
  if (trip.start && startTs !== null && endTs !== null && endTs >= startTs) {
    const spanDays = Math.min(90, Math.round((endTs - startTs) / 86_400_000) + 1);
    for (let i = 0; i < spanDays; i++) {
      const d = addDaysIso(trip.start, i);
      if (d) dateSet.add(d);
    }
  }

  for (const v of visits) {
    if (v.date) dateSet.add(v.date);
  }

  for (const l of lodgings) {
    if (l.status === 'cancelled') continue;
    if (l.check_in) dateSet.add(l.check_in);
    if (l.check_in && l.check_out && l.check_out > l.check_in) {
      const ls = parseIsoDateUtc(l.check_in);
      const le = parseIsoDateUtc(l.check_out);
      if (ls !== null && le !== null) {
        const span = Math.min(60, Math.round((le - ls) / 86_400_000));
        for (let i = 1; i <= span; i++) {
          const d = addDaysIso(l.check_in, i);
          if (d) dateSet.add(d);
        }
      }
    }
  }

  for (const t of transits) {
    if (t.status === 'cancelled') continue;
    if (t.departure_date) dateSet.add(t.departure_date);
  }

  for (const j of journalEntries) {
    if (j.date) dateSet.add(j.date);
  }

  const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
  const daysByDate = new Map<string, TimelineDay>();

  for (const date of sortedDates) {
    let dayNumber: number | null = null;
    if (startTs !== null) {
      const dTs = parseIsoDateUtc(date);
      if (dTs !== null && dTs >= startTs) {
        dayNumber = Math.round((dTs - startTs) / 86_400_000) + 1;
      }
    }
    daysByDate.set(date, {
      date,
      dayNumber,
      stayingAt: [],
      items: [],
    });
  }

  const undatedItems: TimelineItem[] = [];

  for (const visit of visits) {
    const destination = destsById.get(visit.destination) ?? null;
    const item: TimelineItem = {
      kind: 'visit',
      time: visit.time,
      sort_order: visit.sort_order,
      visit,
      destination,
    };

    if (!visit.date) {
      undatedItems.push(item);
      continue;
    }

    const day = daysByDate.get(visit.date);
    if (day) {
      day.items.push(item);
    }
  }

  for (const lodging of lodgings) {
    if (lodging.status === 'cancelled') continue;
    const destination = lodging.destination ? (destsById.get(lodging.destination) ?? null) : null;
    const item: TimelineItem = {
      kind: 'lodging',
      time: lodging.check_in_time,
      sort_order: 0,
      lodging,
      destination,
    };

    if (!lodging.check_in) {
      undatedItems.push(item);
      continue;
    }

    const checkInDay = daysByDate.get(lodging.check_in);
    if (checkInDay) {
      checkInDay.items.push(item);
    }

    if (lodging.check_out && lodging.check_out > lodging.check_in) {
      const ls = parseIsoDateUtc(lodging.check_in);
      const le = parseIsoDateUtc(lodging.check_out);
      if (ls !== null && le !== null) {
        const span = Math.min(60, Math.round((le - ls) / 86_400_000));
        for (let i = 1; i <= span; i++) {
          const spannedDate = addDaysIso(lodging.check_in, i);
          const spannedDay = spannedDate ? daysByDate.get(spannedDate) : undefined;
          if (spannedDay) {
            spannedDay.stayingAt.push({ lodging, destination });
          }
        }
      }
    }
  }

  for (const transit of transits) {
    if (transit.status === 'cancelled') continue;
    const item: TimelineItem = {
      kind: 'transit',
      time: transit.departure_time,
      sort_order: transit.sort_order,
      transit,
    };

    if (!transit.departure_date) {
      undatedItems.push(item);
      continue;
    }

    const day = daysByDate.get(transit.departure_date);
    if (day) {
      day.items.push(item);
    }
  }

  for (const entry of journalEntries) {
    const day = daysByDate.get(entry.date);
    if (day) {
      day.items.push({
        kind: 'journal',
        time: entry.time,
        sort_order: entry.sort_order,
        entry,
      });
    }
  }

  const result: TimelineDay[] = [];
  for (const day of daysByDate.values()) {
    day.items.sort(compareTimelineItems);
    result.push(day);
  }

  if (undatedItems.length > 0) {
    undatedItems.sort(compareTimelineItems);
    result.push({
      date: null,
      dayNumber: null,
      stayingAt: [],
      items: undatedItems,
    });
  }

  return result;
}
