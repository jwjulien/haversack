import { describe, expect, it } from 'vitest';
import { formatRelativeDate } from './format';

describe('formatRelativeDate', () => {
  const now = new Date(2026, 11, 7, 19, 10, 0); // 2026-12-07 local time

  it('returns null for missing or invalid dates', () => {
    expect(formatRelativeDate(null, null, now)).toBeNull();
    expect(formatRelativeDate(undefined, undefined, now)).toBeNull();
    expect(formatRelativeDate('', null, now)).toBeNull();
    expect(formatRelativeDate('not-a-date', null, now)).toBeNull();
    expect(formatRelativeDate('2026-02-30', null, now)).toBeNull();
  });

  it('handles today, yesterday, tomorrow, and nearby days', () => {
    expect(formatRelativeDate('2026-12-07', null, now)).toBe('Today');
    expect(formatRelativeDate('2026-12-06', null, now)).toBe('Yesterday');
    expect(formatRelativeDate('2026-12-08', null, now)).toBe('Tomorrow');
    expect(formatRelativeDate('2026-12-04', null, now)).toBe('3 days ago');
    expect(formatRelativeDate('2026-12-12', null, now)).toBe('in 5 days');
  });

  it('scales cleanly through weeks, months, and years', () => {
    expect(formatRelativeDate('2026-11-23', null, now)).toBe('2 weeks ago');
    expect(formatRelativeDate('2026-12-28', null, now)).toBe('in 3 weeks');
    expect(formatRelativeDate('2026-09-07', null, now)).toBe('3 months ago');
    expect(formatRelativeDate('2027-04-07', null, now)).toBe('in 4 months');
    expect(formatRelativeDate('2024-09-23', null, now)).toBe('2 years ago');
    expect(formatRelativeDate('2028-12-07', null, now)).toBe('in 2 years');
  });

  it('handles multi-day date ranges for ongoing, past, and upcoming trips', () => {
    expect(formatRelativeDate('2026-12-05', '2026-12-10', now)).toBe('Ongoing');
    expect(formatRelativeDate('2026-11-20', '2026-12-06', now)).toBe('Yesterday');
    expect(formatRelativeDate('2026-12-14', '2026-12-20', now)).toBe('in 1 week');
    // Same-day start and end behaves like a single date
    expect(formatRelativeDate('2026-12-07', '2026-12-07', now)).toBe('Today');
  });
});
