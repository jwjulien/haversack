import { describe, expect, it } from 'vitest';
import type { Lodging } from './logistics';
import type { Destination, Visit } from './places';
import {
  buildPackingClimateTags,
  computeArchiveYearRange,
  computeClimateFingerprint,
  computeMonthlyClimate,
  computeTripClimateEnvelope,
  computeWindowClimate,
  fahrenheitToCelsius,
  formatShortDateWindow,
  formatTemp,
  formatTempRange,
  isClimateCacheValid,
  parseOpenMeteoArchiveDaily,
  resolveClimateBaseTargets,
  type ArchiveDailyRecord,
  type BaseClimateSummary,
  type TripClimateCache,
} from './climate';

describe('climate engine', () => {
  it('converts and formats temperatures in °F and °C', () => {
    expect(fahrenheitToCelsius(32)).toBe(0);
    expect(fahrenheitToCelsius(68)).toBe(20);
    expect(formatTemp(50, 'F')).toBe('50°F');
    expect(formatTemp(50, 'C')).toBe('10°C');
    expect(formatTempRange(46, 51, 'F')).toBe('46–51°F');
    expect(formatTempRange(50, 68, 'C')).toBe('10–20°C');
    expect(formatShortDateWindow('2026-09-19', '2026-09-24')).toBe('Sep 19–24');
    expect(formatShortDateWindow('2026-09-28', '2026-10-03')).toBe('Sep 28–Oct 3');
  });

  it('computes 5 complete calendar years for archive queries', () => {
    const range = computeArchiveYearRange(new Date('2026-12-21T12:00:00Z'), 5);
    expect(range).toEqual({
      yearsStart: 2021,
      yearsEnd: 2025,
      startIso: '2021-01-01',
      endIso: '2025-12-31',
    });
  });

  it('parses Open-Meteo archive daily JSON and skips malformed rows', () => {
    const parsed = parseOpenMeteoArchiveDaily({
      daily: {
        time: ['2024-09-19', 'bad-date', '2024-09-20'],
        temperature_2m_max: [62.4, 70, 58.1],
        temperature_2m_min: [48.2, null, 45.9],
        precipitation_sum: [0.2, 5.0, 4.6],
      },
    });
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      date: '2024-09-19',
      tempMaxF: 62.4,
      tempMinF: 48.2,
      precipMm: 0.2,
    });
    expect(parsed[1].precipMm).toBe(4.6);
  });

  it('computes calendar-window climate including year-wrapping Dec-Jan ranges', () => {
    const records: ArchiveDailyRecord[] = [
      { date: '2023-12-30', tempMaxF: 30, tempMinF: 18, precipMm: 2.5 },
      { date: '2023-12-31', tempMaxF: 32, tempMinF: 20, precipMm: 0.0 },
      { date: '2024-01-01', tempMaxF: 34, tempMinF: 22, precipMm: 3.1 },
      { date: '2024-01-02', tempMaxF: 36, tempMinF: 24, precipMm: 0.4 },
      { date: '2024-07-15', tempMaxF: 88, tempMinF: 68, precipMm: 0.0 },
    ];

    const win = computeWindowClimate(records, '2026-12-30', '2027-01-02');
    expect(win).not.toBeNull();
    expect(win!.sampleDays).toBe(4);
    expect(win!.avgHighF).toBe(33);
    expect(win!.avgLowF).toBe(21);
    expect(win!.rainDayPct).toBe(50); // 2 of 4 days >= 1.0mm
  });

  it('computes 12-month annual climate profiles', () => {
    const records: ArchiveDailyRecord[] = [
      { date: '2024-01-10', tempMaxF: 28, tempMinF: 14, precipMm: 2.0 },
      { date: '2024-01-11', tempMaxF: 32, tempMinF: 18, precipMm: 0.2 },
      { date: '2024-07-10', tempMaxF: 84, tempMinF: 64, precipMm: 0.0 },
      { date: '2024-07-11', tempMaxF: 86, tempMinF: 66, precipMm: 5.0 },
    ];
    const monthly = computeMonthlyClimate(records);
    expect(monthly).toHaveLength(12);
    expect(monthly[0]).toEqual({ month: 1, avgHighF: 30, avgLowF: 16, rainDayPct: 50 });
    expect(monthly[6]).toEqual({ month: 7, avgHighF: 85, avgLowF: 65, rainDayPct: 50 });
  });

  it('resolves climate targets preferring mapped lodgings over visited places and invalidates fingerprint on change', () => {
    const dests: Destination[] = [
      {
        id: 'd1',
        name: 'Islay',
        category: 'area',
        stance: 'recommended',
        tags: [],
        recommended_by: '',
        url: '',
        address: '',
        latitude: 55.75,
        longitude: -6.28,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      },
      {
        id: 'd2',
        name: 'Edinburgh',
        category: 'area',
        stance: 'recommended',
        tags: [],
        recommended_by: '',
        url: '',
        address: '',
        latitude: 55.95,
        longitude: -3.19,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      },
    ];
    const visits: Visit[] = [
      {
        id: 'v1',
        trip: 't1',
        destination: 'd1',
        status: 'planned',
        date: '2026-09-20',
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
    ];
    const lodgings: Lodging[] = [
      {
        id: 'l1',
        trip: 't1',
        destination: 'd1',
        name: 'Bowmore Cottage',
        kind: 'rental',
        status: 'booked',
        check_in: '2026-09-19',
        check_out: '2026-09-22',
        check_in_time: null,
        check_out_time: null,
        address: '',
        latitude: null,
        longitude: null,
        confirmation_number: '',
        url: '',
        estimated_cost: null,
        currency: 'USD',
        notes: '',
        attributes: {},
      },
      {
        id: 'l2',
        trip: 't1',
        destination: 'd2',
        name: 'Cancelled Stay',
        kind: 'hotel',
        status: 'cancelled',
        check_in: '2026-09-22',
        check_out: '2026-09-24',
        check_in_time: null,
        check_out_time: null,
        address: '',
        latitude: 55.95,
        longitude: -3.19,
        confirmation_number: '',
        url: '',
        estimated_cost: null,
        currency: 'USD',
        notes: '',
        attributes: {},
      },
    ];

    const targets = resolveClimateBaseTargets(
      { start: '2026-09-19', end: '2026-09-24' },
      lodgings,
      visits,
      dests,
    );
    expect(targets).toHaveLength(1);
    expect(targets[0].label).toBe('Bowmore Cottage');
    expect(targets[0].latitude).toBe(55.75);

    const fp1 = computeClimateFingerprint({ start: '2026-09-19', end: '2026-09-24' }, targets);
    const fp2 = computeClimateFingerprint({ start: '2026-10-01', end: '2026-10-06' }, targets);
    expect(fp1).not.toBe(fp2);

    const fakeCache: TripClimateCache = {
      version: 1,
      fingerprint: fp1,
      mode: 'dated',
      fetchedAt: '2026-12-21T20:00:00Z',
      yearsStart: 2021,
      yearsEnd: 2025,
      bases: [
        {
          ...targets[0],
          window: {
            avgHighF: 59,
            highP25F: 56,
            highP75F: 62,
            avgLowF: 48,
            lowP25F: 46,
            lowP75F: 51,
            rainDayPct: 60,
            sampleDays: 20,
          },
          monthly: [],
        },
      ],
      envelope: null,
    };
    expect(isClimateCacheValid(fakeCache, fp1)).toBe(true);
    expect(isClimateCacheValid(fakeCache, fp2)).toBe(false);
  });

  it('aggregates multi-base climate envelope and packing takeaway tags', () => {
    const bases: BaseClimateSummary[] = [
      {
        id: 'b1',
        label: 'Desert Camp',
        kind: 'lodging',
        latitude: 33.8,
        longitude: -116.5,
        startDate: '2026-04-10',
        endDate: '2026-04-12',
        window: {
          avgHighF: 88,
          highP25F: 84,
          highP75F: 92,
          avgLowF: 58,
          lowP25F: 54,
          lowP75F: 61,
          rainDayPct: 5,
          sampleDays: 15,
        },
        monthly: [],
      },
      {
        id: 'b2',
        label: 'Mountain Cabin',
        kind: 'lodging',
        latitude: 37.7,
        longitude: -119.5,
        startDate: '2026-04-12',
        endDate: '2026-04-15',
        window: {
          avgHighF: 54,
          highP25F: 50,
          highP75F: 58,
          avgLowF: 34,
          lowP25F: 30,
          lowP75F: 38,
          rainDayPct: 48,
          sampleDays: 20,
        },
        monthly: [],
      },
    ];

    const envelope = computeTripClimateEnvelope(bases);
    expect(envelope).toEqual({
      minExpectedLowF: 34,
      maxExpectedHighF: 88,
      avgLowF: 46,
      avgHighF: 71,
      maxRainDayPct: 48,
      coldestBaseLabel: 'Mountain Cabin',
      warmestBaseLabel: 'Desert Camp',
      wettestBaseLabel: 'Mountain Cabin',
    });

    const tags = buildPackingClimateTags(
      { minLowF: 34, maxHighF: 88, rainDayPct: 48 },
      'F',
    );
    expect(tags.map((t) => t.tone)).toEqual(['cool', 'warm', 'rain']);
  });
});
