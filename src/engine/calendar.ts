import { getLocalTodayIso } from './today';

export interface IsoDateParts {
  year: number;
  /** 1 = Jan .. 12 = Dec */
  month: number;
  day: number;
}

export interface CalendarMonth {
  year: number;
  /** 1 = Jan .. 12 = Dec */
  month: number;
}

export interface CalendarDayCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  inTripRange: boolean;
  isTripStart: boolean;
  isTripEnd: boolean;
}

export const CALENDAR_WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

export const CALENDAR_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const CALENDAR_SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function parseIsoParts(iso: string | null | undefined): IsoDateParts | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  // Validate real calendar date (e.g. reject 2026-02-30)
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftCalendarMonth(year: number, month: number, delta: number): CalendarMonth {
  const dt = new Date(Date.UTC(year, month - 1 + delta, 1));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
  };
}

export function resolveInitialCalendarMonth(options: {
  value?: string | null;
  fallbackDate?: string | null;
  tripStart?: string | null;
  todayIso?: string;
}): CalendarMonth {
  const candidates = [
    options.value,
    options.fallbackDate,
    options.tripStart,
    options.todayIso ?? getLocalTodayIso(),
  ];
  for (const c of candidates) {
    const parts = parseIsoParts(c);
    if (parts) {
      return { year: parts.year, month: parts.month };
    }
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function formatTripSpanLabel(
  tripStart: string | null | undefined,
  tripEnd: string | null | undefined,
): string | null {
  const s = parseIsoParts(tripStart);
  if (!s) return null;
  const e = parseIsoParts(tripEnd);
  const sMonth = CALENDAR_SHORT_MONTH_NAMES[s.month - 1];
  if (!e || (e.year === s.year && e.month === s.month && e.day === s.day)) {
    return `${sMonth} ${s.day}, ${s.year}`;
  }
  const eMonth = CALENDAR_SHORT_MONTH_NAMES[e.month - 1];
  if (e.year === s.year && e.month === s.month) {
    return `${sMonth} ${s.day}–${e.day}, ${s.year}`;
  }
  if (e.year === s.year) {
    return `${sMonth} ${s.day} – ${eMonth} ${e.day}, ${s.year}`;
  }
  return `${sMonth} ${s.day}, ${s.year} – ${eMonth} ${e.day}, ${e.year}`;
}

/**
 * Builds a 42-cell (6x7, Sun..Sat) calendar grid for `(year, month)` with
 * non-restrictive trip range highlighting (`inTripRange`, `isTripStart`, `isTripEnd`).
 */
export function buildCalendarMonthGrid(
  year: number,
  month: number,
  options: {
    selected?: string | null;
    tripStart?: string | null;
    tripEnd?: string | null;
    todayIso?: string;
  } = {},
): CalendarDayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const leadingBlankDays = firstOfMonth.getUTCDay(); // 0 = Sun .. 6 = Sat
  const gridStart = new Date(Date.UTC(year, month - 1, 1 - leadingBlankDays));

  const selectedIso = parseIsoParts(options.selected) ? options.selected!.trim() : null;
  const todayIso = options.todayIso ?? getLocalTodayIso();

  const startParts = parseIsoParts(options.tripStart);
  const endParts = parseIsoParts(options.tripEnd);
  const rawStart = startParts ? formatIsoDate(startParts.year, startParts.month, startParts.day) : null;
  const rawEnd = endParts ? formatIsoDate(endParts.year, endParts.month, endParts.day) : rawStart;

  let rangeStart: string | null = null;
  let rangeEnd: string | null = null;
  if (rawStart && rawEnd) {
    rangeStart = rawStart <= rawEnd ? rawStart : rawEnd;
    rangeEnd = rawStart <= rawEnd ? rawEnd : rawStart;
  }

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(Date.UTC(gridStart.getUTCFullYear(), gridStart.getUTCMonth(), gridStart.getUTCDate() + i));
    const cellYear = dt.getUTCFullYear();
    const cellMonth = dt.getUTCMonth() + 1;
    const cellDay = dt.getUTCDate();
    const iso = formatIsoDate(cellYear, cellMonth, cellDay);

    const inTripRange = Boolean(rangeStart && rangeEnd && iso >= rangeStart && iso <= rangeEnd);
    const isTripStart = Boolean(rangeStart && iso === rangeStart);
    const isTripEnd = Boolean(rangeEnd && iso === rangeEnd);

    cells.push({
      iso,
      day: cellDay,
      inCurrentMonth: cellYear === year && cellMonth === month,
      isToday: iso === todayIso,
      isSelected: Boolean(selectedIso && iso === selectedIso),
      inTripRange,
      isTripStart,
      isTripEnd,
    });
  }

  return cells;
}
