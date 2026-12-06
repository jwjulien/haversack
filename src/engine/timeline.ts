import { addDaysIso, parseIsoDateUtc } from './derived';
import type { Spot, Visit } from './places';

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
  created: string;
}

export type TimelineItem =
  | {
      kind: 'visit';
      time: string | null;
      sort_order: number;
      visit: Visit;
      spot: Spot | null;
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
  /** Multi-night lodging visits spanning this day (excluding their check-in day). */
  stayingAt: Array<{ visit: Visit; spot: Spot | null }>;
  items: TimelineItem[];
}

function compareTimelineItems(a: TimelineItem, b: TimelineItem): number {
  const ta = a.time?.trim() || '99:99';
  const tb = b.time?.trim() || '99:99';
  if (ta !== tb) return ta.localeCompare(tb);
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  // Deterministic tie-breaker
  const idA = a.kind === 'visit' ? a.visit.id : a.entry.id;
  const idB = b.kind === 'visit' ? b.visit.id : b.entry.id;
  return idA.localeCompare(idB);
}

/**
 * Builds a chronological day-by-day Trip Timeline interleaving Visits and Journal Entries,
 * plus multi-night "Staying at…" banners on spanned days.
 */
export function buildTripTimeline(
  trip: { start: string | null; end: string | null },
  visits: Visit[],
  spotsById: Map<string, Spot>,
  journalEntries: JournalEntry[],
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
    if (v.date && v.end_date && v.end_date > v.date) {
      const vs = parseIsoDateUtc(v.date);
      const ve = parseIsoDateUtc(v.end_date);
      if (vs !== null && ve !== null) {
        const span = Math.min(60, Math.round((ve - vs) / 86_400_000));
        for (let i = 1; i <= span; i++) {
          const d = addDaysIso(v.date, i);
          if (d) dateSet.add(d);
        }
      }
    }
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
    const spot = spotsById.get(visit.spot) ?? null;
    const item: TimelineItem = {
      kind: 'visit',
      time: visit.time,
      sort_order: visit.sort_order,
      visit,
      spot,
    };

    if (!visit.date) {
      undatedItems.push(item);
      continue;
    }

    const day = daysByDate.get(visit.date);
    if (day) {
      day.items.push(item);
    }

    // Add "Staying at…" banner on subsequent spanned nights
    if (visit.end_date && visit.end_date > visit.date) {
      const vs = parseIsoDateUtc(visit.date);
      const ve = parseIsoDateUtc(visit.end_date);
      if (vs !== null && ve !== null) {
        const span = Math.min(60, Math.round((ve - vs) / 86_400_000));
        for (let i = 1; i <= span; i++) {
          const spannedDate = addDaysIso(visit.date, i);
          const spannedDay = spannedDate ? daysByDate.get(spannedDate) : undefined;
          if (spannedDay) {
            spannedDay.stayingAt.push({ visit, spot });
          }
        }
      }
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
