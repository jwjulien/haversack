import type { AnswersMap, DerivedVariables, DueAnchor, TripInput } from './types';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/**
 * Parses a YYYY-MM-DD date string into a UTC midnight timestamp (ms).
 * Returns null if the input is null, empty, or invalid.
 */
export function parseIsoDateUtc(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const ts = Date.UTC(year, month - 1, day);
  const check = new Date(ts);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return ts;
}

export function formatIsoDateUtc(timestampMs: number): string {
  const date = new Date(timestampMs);
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string | null | undefined, offsetDays: number): string | null {
  const baseTs = parseIsoDateUtc(isoDate);
  if (baseTs === null || !Number.isFinite(offsetDays)) return null;
  return formatIsoDateUtc(baseTs + Math.trunc(offsetDays) * MS_PER_DAY);
}

/**
 * Computes read-only derived variables from a trip's dates, members, and optional `people` answer.
 */
export function computeDerivedVariables(
  trip: Pick<TripInput, 'start' | 'end' | 'members'>,
  answers?: AnswersMap,
): DerivedVariables {
  const startTs = parseIsoDateUtc(trip.start);
  const endTs = parseIsoDateUtc(trip.end);

  let duration_days: number | null = null;
  let nights: number | null = null;

  if (startTs !== null && endTs !== null && endTs >= startTs) {
    const diffDays = Math.round((endTs - startTs) / MS_PER_DAY);
    nights = Math.max(0, diffDays);
    duration_days = diffDays + 1;
  }

  let month: number | null = null;
  let departure_weekday: number | null = null;
  if (startTs !== null) {
    const startDate = new Date(startTs);
    month = startDate.getUTCMonth() + 1;
    departure_weekday = startDate.getUTCDay();
  }

  const answerPeople = answers?.people;
  const people =
    typeof answerPeople === 'number' && Number.isFinite(answerPeople) && answerPeople > 0
      ? Math.trunc(answerPeople)
      : trip.members.length;

  return {
    duration_days,
    nights,
    people,
    month,
    departure_weekday,
  };
}

export function computeDueDate(
  trip: Pick<TripInput, 'start' | 'end'>,
  anchor: DueAnchor | null,
  offsetDays: number | null,
): string | null {
  if (!anchor || offsetDays === null) return null;
  const anchorDate = anchor === 'departure' ? trip.start : trip.end;
  return addDaysIso(anchorDate, offsetDays);
}
