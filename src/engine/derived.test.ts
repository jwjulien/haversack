import { describe, expect, it } from 'vitest';
import { addDaysIso, computeDerivedVariables, computeDueDate } from './derived';

describe('derived variables and date math', () => {
  it('computes duration_days, nights, month, weekday, and people for a dated trip', () => {
    // 2026-07-24 is a Friday (weekday 5)
    const vars = computeDerivedVariables({
      start: '2026-07-24',
      end: '2026-07-28',
      members: ['u_jared', 'u_lani'],
    });

    expect(vars).toEqual({
      duration_days: 5,
      nights: 4,
      people: 2,
      month: 7,
      departure_weekday: 5,
    });
  });

  it('handles single-day trips with 1 duration_day and 0 nights', () => {
    const vars = computeDerivedVariables({
      start: '2026-08-01',
      end: '2026-08-01',
      members: ['u_jared'],
    });

    expect(vars.duration_days).toBe(1);
    expect(vars.nights).toBe(0);
  });

  it('returns null date variables for idea trips without dates', () => {
    const vars = computeDerivedVariables({
      start: null,
      end: null,
      members: ['u_jared', 'u_lani'],
    });

    expect(vars).toEqual({
      duration_days: null,
      nights: null,
      people: 2,
      month: null,
      departure_weekday: null,
    });
  });

  it('allows an explicit numeric people answer to override member count', () => {
    const vars = computeDerivedVariables(
      { start: '2026-07-24', end: '2026-07-26', members: ['u_jared', 'u_lani'] },
      { people: 4 },
    );

    expect(vars.people).toBe(4);
  });

  it('computes task due dates relative to departure or return', () => {
    const trip = { start: '2026-07-24', end: '2026-07-28' };
    expect(computeDueDate(trip, 'departure', -7)).toBe('2026-07-17');
    expect(computeDueDate(trip, 'return', 0)).toBe('2026-07-28');
    expect(computeDueDate(trip, 'return', 2)).toBe('2026-07-30');
    expect(computeDueDate({ start: null, end: null }, 'departure', -7)).toBeNull();
    expect(addDaysIso('2026-02-28', 1)).toBe('2026-03-01');
  });
});
