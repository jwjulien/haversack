import { describe, expect, it } from 'vitest';
import {
  buildCalendarMonthGrid,
  formatTripSpanLabel,
  parseIsoParts,
  resolveInitialCalendarMonth,
  shiftCalendarMonth,
} from './calendar';

describe('calendar helpers for TripDatePicker', () => {
  it('validates ISO dates and rejects invalid calendar dates', () => {
    expect(parseIsoParts('2027-05-29')).toEqual({ year: 2027, month: 5, day: 29 });
    expect(parseIsoParts('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseIsoParts('2026-02-29')).toBeNull();
    expect(parseIsoParts('not-a-date')).toBeNull();
  });

  it('resolves initial calendar month with priority value > fallback > tripStart > today', () => {
    expect(
      resolveInitialCalendarMonth({
        value: '2027-06-03',
        fallbackDate: '2027-06-01',
        tripStart: '2027-05-29',
        todayIso: '2026-12-22',
      }),
    ).toEqual({ year: 2027, month: 6 });

    expect(
      resolveInitialCalendarMonth({
        value: '',
        fallbackDate: '2027-06-01',
        tripStart: '2027-05-29',
        todayIso: '2026-12-22',
      }),
    ).toEqual({ year: 2027, month: 6 });

    expect(
      resolveInitialCalendarMonth({
        value: '',
        fallbackDate: '',
        tripStart: '2027-05-29',
        todayIso: '2026-12-22',
      }),
    ).toEqual({ year: 2027, month: 5 });

    expect(
      resolveInitialCalendarMonth({
        value: '',
        tripStart: null,
        todayIso: '2026-12-22',
      }),
    ).toEqual({ year: 2026, month: 12 });
  });

  it('builds a 42-cell grid highlighting a multi-month trip range without restricting dates', () => {
    const mayGrid = buildCalendarMonthGrid(2027, 5, {
      selected: '2027-05-25',
      tripStart: '2027-05-29',
      tripEnd: '2027-06-12',
      todayIso: '2026-12-22',
    });
    expect(mayGrid).toHaveLength(42);

    const may25 = mayGrid.find((c) => c.iso === '2027-05-25');
    expect(may25?.isSelected).toBe(true);
    expect(may25?.inTripRange).toBe(false);

    const may29 = mayGrid.find((c) => c.iso === '2027-05-29');
    expect(may29?.inTripRange).toBe(true);
    expect(may29?.isTripStart).toBe(true);
    expect(may29?.isTripEnd).toBe(false);

    const juneGrid = buildCalendarMonthGrid(2027, 6, {
      tripStart: '2027-05-29',
      tripEnd: '2027-06-12',
      todayIso: '2026-12-22',
    });
    const jun12 = juneGrid.find((c) => c.iso === '2027-06-12');
    expect(jun12?.inTripRange).toBe(true);
    expect(jun12?.isTripEnd).toBe(true);
    const jun13 = juneGrid.find((c) => c.iso === '2027-06-13');
    expect(jun13?.inTripRange).toBe(false);
  });

  it('shifts months across year boundaries and formats trip span labels', () => {
    expect(shiftCalendarMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftCalendarMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
    expect(formatTripSpanLabel('2027-05-29', '2027-06-12')).toBe('May 29 – Jun 12, 2027');
    expect(formatTripSpanLabel('2027-06-01', '2027-06-04')).toBe('Jun 1–4, 2027');
  });
});
