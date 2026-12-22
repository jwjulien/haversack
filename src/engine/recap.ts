import { addDaysIso, parseIsoDateUtc } from './derived';
import type { OfflineVisitPatch } from './offline';
import type { Destination, Visit, VisitStatus, VisitVerdict } from './places';
import type { JournalEntry, TripPhoto } from './timeline';
import { getLocalTodayIso } from './today';
import type { TripStatus } from './types';

export interface RecapVisitItem {
  visit: Visit;
  destination: Destination | null;
}

export interface RecapDaySummary {
  /** ISO YYYY-MM-DD date. */
  date: string;
  /** 1-based day number relative to trip.start when >= trip.start, else null. */
  dayNumber: number | null;
  /** Scheduled visits for this date, ordered by time then sort_order then spot name. */
  visits: RecapVisitItem[];
  /** Scheduled visits still in `planned` status. */
  plannedVisitCount: number;
  /** Visited stops missing both verdict and notes. */
  unreviewedVisitedCount: number;
  /** Total visits on this day that could still use a recap. */
  needsRecapCount: number;
  /** True when `needsRecapCount > 0`. */
  needsRecap: boolean;
  /** Count of existing journal entries on this date. */
  journalCount: number;
  /** Count of photos associated with this date's visits or journal entries. */
  photoCount: number;
  isToday: boolean;
  isPast: boolean;
}

export interface BuildRecapDaysInput {
  trip: {
    start: string | null;
    end: string | null;
    status: TripStatus;
  };
  visits: readonly Visit[];
  destinations: readonly Destination[];
  journalEntries: readonly JournalEntry[];
  photos: readonly TripPhoto[];
  todayIso?: string;
  /** Optional date to ensure is always present in the returned list (e.g., user opened a specific day). */
  includeDate?: string | null;
}

export interface VisitRecapDraft {
  status: VisitStatus;
  verdict: VisitVerdict | null;
  notes: string;
}

export interface RecapPhotoDraft {
  id: string;
  file: File;
  caption: string;
  /** `'highlight'` attaches to the newly created highlight journal entry (or trip-level if no highlight); `'trip'` attaches trip-level; otherwise a Visit ID. */
  target: 'highlight' | 'trip' | string;
  latitude?: number | null;
  longitude?: number | null;
  takenAt?: string | null;
}

export interface RecapSavePlan {
  visitPatches: Array<{ visitId: string; patch: OfflineVisitPatch }>;
  journalEntry: {
    date: string;
    time: string | null;
    title: string;
    body: string;
  } | null;
  photos: Array<{
    file: File;
    caption: string;
    visitId: string | null;
    attachToHighlight: boolean;
    latitude: number | null;
    longitude: number | null;
    takenAt: string | null;
  }>;
  hasChanges: boolean;
}

const MS_PER_DAY = 86_400_000;

/**
 * Returns true if a scheduled Visit on a day is considered un-recapped:
 * - still in `planned` status, OR
 * - `visited` with neither a `verdict` nor `notes`.
 * (`skipped` visits are intentionally considered resolved.)
 */
export function isVisitUnrecapped(visit: Pick<Visit, 'status' | 'verdict' | 'notes'>): boolean {
  if (visit.status === 'planned') return true;
  if (visit.status === 'visited' && visit.verdict === null && !visit.notes.trim()) return true;
  return false;
}

/**
 * Builds the chronological list of recap-eligible days for a Trip.
 * On active/in-progress trips, caps the day switcher at `todayIso` (unless `includeDate` is later);
 * on completed (`done`) or past trips, includes all trip days.
 */
export function buildRecapDays(input: BuildRecapDaysInput): RecapDaySummary[] {
  const { trip } = input;
  const todayIso = input.todayIso ?? getLocalTodayIso();
  const destsById = new Map<string, Destination>(input.destinations.map((d) => [d.id, d]));

  const dateSet = new Set<string>();

  const startTs = parseIsoDateUtc(trip.start);
  const endTs = parseIsoDateUtc(trip.end);
  if (trip.start && startTs !== null && endTs !== null && endTs >= startTs) {
    const spanDays = Math.min(90, Math.round((endTs - startTs) / MS_PER_DAY) + 1);
    for (let i = 0; i < spanDays; i++) {
      const d = addDaysIso(trip.start, i);
      if (d) dateSet.add(d);
    }
  } else if (trip.start) {
    dateSet.add(trip.start);
  }

  for (const v of input.visits) {
    if (v.date) dateSet.add(v.date);
  }
  for (const j of input.journalEntries) {
    if (j.date) dateSet.add(j.date);
  }
  if (input.includeDate) {
    dateSet.add(input.includeDate);
  }

  const isCompletedOrPast =
    trip.status === 'done' || (Boolean(trip.end) && (trip.end as string) < todayIso);

  const sortedDates = Array.from(dateSet)
    .filter((d) => {
      if (isCompletedOrPast) return true;
      if (input.includeDate && d === input.includeDate) return true;
      return d <= todayIso;
    })
    .sort((a, b) => a.localeCompare(b));

  // If a trip hasn't started yet and nothing was <= todayIso, still surface includeDate or trip.start if present
  if (sortedDates.length === 0 && input.includeDate) {
    sortedDates.push(input.includeDate);
  }

  const visitsByDate = new Map<string, Visit[]>();
  for (const v of input.visits) {
    if (!v.date) continue;
    const arr = visitsByDate.get(v.date) ?? [];
    arr.push(v);
    visitsByDate.set(v.date, arr);
  }

  const journalByDate = new Map<string, JournalEntry[]>();
  for (const j of input.journalEntries) {
    if (!j.date) continue;
    const arr = journalByDate.get(j.date) ?? [];
    arr.push(j);
    journalByDate.set(j.date, arr);
  }

  return sortedDates.map((date) => {
    let dayNumber: number | null = null;
    if (startTs !== null) {
      const dTs = parseIsoDateUtc(date);
      if (dTs !== null && dTs >= startTs) {
        dayNumber = Math.round((dTs - startTs) / MS_PER_DAY) + 1;
      }
    }

    const dayVisits = (visitsByDate.get(date) ?? [])
      .slice()
      .sort((a, b) => {
        const ta = a.time?.trim() || '99:99';
        const tb = b.time?.trim() || '99:99';
        if (ta !== tb) return ta.localeCompare(tb);
        if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
        const na = destsById.get(a.destination)?.name ?? '';
        const nb = destsById.get(b.destination)?.name ?? '';
        return na.localeCompare(nb);
      })
      .map((visit) => ({
        visit,
        destination: destsById.get(visit.destination) ?? null,
      }));

    let plannedVisitCount = 0;
    let unreviewedVisitedCount = 0;
    for (const item of dayVisits) {
      if (item.visit.status === 'planned') {
        plannedVisitCount++;
      } else if (
        item.visit.status === 'visited' &&
        item.visit.verdict === null &&
        !item.visit.notes.trim()
      ) {
        unreviewedVisitedCount++;
      }
    }

    const dayJournals = journalByDate.get(date) ?? [];
    const visitIds = new Set(dayVisits.map((v) => v.visit.id));
    const journalIds = new Set(dayJournals.map((j) => j.id));
    let photoCount = 0;
    for (const p of input.photos) {
      if (p.visit && visitIds.has(p.visit)) {
        photoCount++;
      } else if (p.journal_entry && journalIds.has(p.journal_entry)) {
        photoCount++;
      }
    }

    const needsRecapCount = plannedVisitCount + unreviewedVisitedCount;

    return {
      date,
      dayNumber,
      visits: dayVisits,
      plannedVisitCount,
      unreviewedVisitedCount,
      needsRecapCount,
      needsRecap: needsRecapCount > 0,
      journalCount: dayJournals.length,
      photoCount,
      isToday: date === todayIso,
      isPast: date < todayIso,
    };
  });
}

/**
 * Returns all recap days strictly before `referenceDate` that still need a recap,
 * ordered chronologically (earliest first).
 */
export function getEarlierUnrecappedDays(
  days: readonly RecapDaySummary[],
  referenceDate: string,
): RecapDaySummary[] {
  return days.filter((d) => d.date < referenceDate && d.needsRecap);
}

/**
 * Picks the next day to step to when the user clicks "Save & Next Day":
 * prefers the next chronological day after `currentDate` with `needsRecap === true`,
 * otherwise falls back to the immediately following day, or `null` if on the last day.
 */
export function findNextRecapDay(
  days: readonly RecapDaySummary[],
  currentDate: string,
): RecapDaySummary | null {
  const after = days.filter((d) => d.date > currentDate);
  if (after.length === 0) return null;
  return after.find((d) => d.needsRecap) ?? after[0];
}

/**
 * Computes the minimal patch between an existing `Visit` and its recap draft.
 * Returns `null` when nothing changed so no-op updates are never written.
 */
export function computeVisitRecapPatch(
  original: Pick<Visit, 'status' | 'verdict' | 'notes'>,
  draft: VisitRecapDraft,
): OfflineVisitPatch | null {
  const patch: OfflineVisitPatch = {};
  let changed = false;

  if (draft.status !== original.status) {
    patch.status = draft.status;
    changed = true;
  }
  if (draft.verdict !== original.verdict) {
    patch.verdict = draft.verdict;
    changed = true;
  }
  const normalizedDraftNotes = draft.notes.trim();
  const normalizedOrigNotes = original.notes.trim();
  if (normalizedDraftNotes !== normalizedOrigNotes) {
    patch.notes = normalizedDraftNotes;
    changed = true;
  }

  return changed ? patch : null;
}

/**
 * Builds a clean, minimal save plan for a single day's Daily Recap submission.
 * Empty sections (unchanged visits, blank highlight body, zero photos) produce no writes.
 */
export function buildRecapSavePlan(input: {
  date: string;
  originalVisits: readonly Visit[];
  visitDrafts: Readonly<Record<string, VisitRecapDraft>>;
  highlightTitle: string;
  highlightBody: string;
  highlightTime: string | null;
  photos: readonly RecapPhotoDraft[];
}): RecapSavePlan {
  const visitPatches: Array<{ visitId: string; patch: OfflineVisitPatch }> = [];
  for (const orig of input.originalVisits) {
    const draft = input.visitDrafts[orig.id];
    if (!draft) continue;
    const patch = computeVisitRecapPatch(orig, draft);
    if (patch) {
      visitPatches.push({ visitId: orig.id, patch });
    }
  }

  const trimmedBody = input.highlightBody.trim();
  const journalEntry = trimmedBody
    ? {
        date: input.date,
        time: input.highlightTime?.trim() || null,
        title: input.highlightTitle.trim(),
        body: trimmedBody,
      }
    : null;

  const validVisitIds = new Set(input.originalVisits.map((v) => v.id));
  const photos = input.photos.map((p) => {
    const isVisitTarget = p.target !== 'highlight' && p.target !== 'trip' && validVisitIds.has(p.target);
    return {
      file: p.file,
      caption: p.caption.trim(),
      visitId: isVisitTarget ? p.target : null,
      attachToHighlight: !isVisitTarget && p.target === 'highlight' && journalEntry !== null,
      latitude: p.latitude ?? null,
      longitude: p.longitude ?? null,
      takenAt: p.takenAt ?? null,
    };
  });

  const hasChanges = visitPatches.length > 0 || journalEntry !== null || photos.length > 0;

  return {
    visitPatches,
    journalEntry,
    photos,
    hasChanges,
  };
}
