import { describe, expect, it } from 'vitest';
import {
  buildTodaySnapshot,
  describeWmoWeatherCode,
  isCachedForecastFresh,
  isTodayWithinTripDates,
  parseOpenMeteoDailyForecast,
  pickActiveTodayTrips,
  relativeDayLabel,
  type Destination,
  type Lodging,
  type Transit,
  type TripDocument,
  type TripEntry,
  type Visit,
} from './index';

const BASE_DEST: Destination = {
  id: 'd1',
  name: 'Islamorada, FL',
  category: 'area',
  stance: 'recommended',
  tags: [],
  recommended_by: '',
  url: '',
  address: '',
  latitude: 24.9243,
  longitude: -80.6278,
  estimated_cost: null,
  estimated_cost_currency: 'USD',
  estimated_cost_unit: null,
  attributes: {},
  notes: '',
};

const PLACE_THEATER: Destination = {
  id: 'd2',
  name: 'Theater of the Sea',
  category: 'activity',
  stance: 'recommended',
  tags: ['Islamorada'],
  recommended_by: '',
  url: '',
  address: '84721 Overseas Hwy',
  latitude: 24.961,
  longitude: -80.585,
  estimated_cost: null,
  estimated_cost_currency: 'USD',
  estimated_cost_unit: null,
  attributes: {},
  notes: '',
};

const LODGING_1: Lodging = {
  id: 'l1',
  trip: 't1',
  destination: 'd1',
  name: 'Caloosa Cove Resort',
  kind: 'resort',
  status: 'booked',
  check_in: '2026-07-05',
  check_out: '2026-07-08',
  check_in_time: '15:00',
  check_out_time: '11:00',
  address: '73801 Overseas Hwy',
  url: '',
  confirmation_number: 'CC-9981',
  latitude: 24.848,
  longitude: -80.733,
  estimated_cost: null,
  currency: 'USD',
  attributes: { wifi: 'ResortGuest' },
  notes: '',
};

const LODGING_2: Lodging = {
  ...LODGING_1,
  id: 'l2',
  name: 'Key West Harbor Inn',
  check_in: '2026-07-08',
  check_out: '2026-07-10',
  confirmation_number: 'KW-4420',
  latitude: null,
  longitude: null,
};

const TRANSIT_1: Transit = {
  id: 'tr1',
  trip: 't1',
  mode: 'flight',
  title: 'DTW → MIA',
  status: 'booked',
  departure_date: '2026-07-05',
  departure_time: '08:15',
  arrival_date: '2026-07-05',
  arrival_time: '11:30',
  sort_order: 0,
  from_lodging: null,
  to_lodging: 'l1',
  origin_name: 'DTW',
  origin_lat: null,
  origin_lng: null,
  destination_name: 'MIA',
  destination_lat: null,
  destination_lng: null,
  carrier: 'Delta',
  reference_number: 'DL-ABCD',
  url: '',
  estimated_cost: null,
  currency: 'USD',
  notes: '',
};

const VISIT_1: Visit = {
  id: 'v1',
  trip: 't1',
  destination: 'd2',
  status: 'planned',
  date: '2026-07-06',
  time: '10:00',
  sort_order: 0,
  verdict: null,
  notes: '',
};

const DOC_1: TripDocument = {
  id: 'doc1',
  collectionId: 'trip_documents',
  collectionName: 'trip_documents',
  trip: 't1',
  lodgings: ['l1'],
  transits: [],
  visits: [],
  title: 'Resort Confirmation PDF',
  category: 'lodging',
  confirmation_code: 'CC-9981',
  file: 'confirm.pdf',
  file_hash: null,
  notes: '',
  created: '2026-07-01T12:00:00Z',
};

const TASK_DEP: TripEntry = {
  id: 'e1',
  trip: 't1',
  item: null,
  name: 'Lock house & set thermostat',
  kind: 'task',
  qty: 1,
  location_path: [],
  state: 'pending',
  skip_reason: '',
  added_late: false,
  due: '2026-07-05',
  assignee: null,
  sources: [],
  updated_by: null,
};

const TASK_DONE: TripEntry = {
  ...TASK_DEP,
  id: 'e2',
  name: 'Stop mail',
  state: 'done',
  due: '2026-07-04',
};

const TASK_RETURN: TripEntry = {
  ...TASK_DEP,
  id: 'e3',
  name: 'Dump holding tanks',
  due: '2026-07-10',
};

describe('pickActiveTodayTrips', () => {
  it('prioritizes status=active trips ahead of date-spanning planning trips', () => {
    const trips = [
      { id: 't-plan', name: 'Spanning Trip', status: 'planning' as const, start: '2026-07-04', end: '2026-07-08' },
      { id: 't-active', name: 'Marked Active', status: 'active' as const, start: '2026-07-06', end: '2026-07-10' },
      { id: 't-future', name: 'Future Trip', status: 'planning' as const, start: '2026-08-01', end: '2026-08-05' },
    ];
    const picked = pickActiveTodayTrips(trips, '2026-07-06');
    expect(picked.map((t) => t.id)).toEqual(['t-active', 't-plan']);
  });
});

describe('relativeDayLabel', () => {
  it('labels Today, Yesterday, Tomorrow, and formatted dates', () => {
    expect(relativeDayLabel('2026-07-06', '2026-07-06')).toBe('Today');
    expect(relativeDayLabel('2026-07-05', '2026-07-06')).toBe('Yesterday');
    expect(relativeDayLabel('2026-07-07', '2026-07-06')).toBe('Tomorrow');
    expect(relativeDayLabel('2026-07-09', '2026-07-06')).toContain('Jul');
  });
});

describe('buildTodaySnapshot', () => {
  it('computes active Base, transit, confirmations, and departure-day checklist on trip.start', () => {
    const snap = buildTodaySnapshot({
      trip: { id: 't1', start: '2026-07-05', end: '2026-07-10' },
      targetDate: '2026-07-05',
      todayIso: '2026-07-05',
      lodgings: [LODGING_1, LODGING_2],
      transits: [TRANSIT_1],
      visits: [VISIT_1],
      destinations: [BASE_DEST, PLACE_THEATER],
      documents: [DOC_1],
      entries: [TASK_DEP, TASK_DONE, TASK_RETURN],
      journalEntries: [],
      photos: [],
    });

    expect(snap.dayNumber).toBe(1);
    expect(snap.totalDays).toBe(6);
    expect(snap.primaryBase?.id).toBe('l1');
    expect(snap.primaryBaseCoords?.latitude).toBeCloseTo(24.848);
    expect(snap.transits.map((t) => t.id)).toEqual(['tr1']);
    expect(snap.confirmations.map((c) => c.code)).toEqual(['CC-9981', 'DL-ABCD']);
    expect(snap.dayOfChecklist?.kind).toBe('departure');
    expect(snap.dayOfChecklist?.tasks.map((t) => t.id)).toEqual(['e1']);
  });

  it('hides day-of checklist on middle days and lists scheduled visits with mapsUrl', () => {
    const snap = buildTodaySnapshot({
      trip: { id: 't1', start: '2026-07-05', end: '2026-07-10' },
      targetDate: '2026-07-06',
      todayIso: '2026-07-06',
      lodgings: [LODGING_1, LODGING_2],
      transits: [TRANSIT_1],
      visits: [VISIT_1],
      destinations: [BASE_DEST, PLACE_THEATER],
      documents: [DOC_1],
      entries: [TASK_DEP, TASK_RETURN],
      journalEntries: [],
      photos: [],
    });

    expect(snap.dayNumber).toBe(2);
    expect(snap.dayOfChecklist).toBeNull();
    expect(snap.visits).toHaveLength(1);
    expect(snap.visits[0].destination?.name).toBe('Theater of the Sea');
    expect(snap.visits[0].mapsUrl).toContain('24.961');
  });

  it('tracks handoff days with both checkout and checkin lodgings and falls back to destination coords', () => {
    const snap = buildTodaySnapshot({
      trip: { id: 't1', start: '2026-07-05', end: '2026-07-10' },
      targetDate: '2026-07-08',
      todayIso: '2026-07-08',
      lodgings: [LODGING_1, LODGING_2],
      transits: [],
      visits: [],
      destinations: [BASE_DEST, PLACE_THEATER],
      documents: [],
      entries: [],
      journalEntries: [],
      photos: [],
    });

    expect(snap.checkingOutLodgings.map((l) => l.id)).toEqual(['l1']);
    expect(snap.checkingInLodgings.map((l) => l.id)).toEqual(['l2']);
    expect(snap.primaryBase?.id).toBe('l2');
    expect(snap.primaryBaseCoords?.latitude).toBeCloseTo(24.9243);
  });

  it('surfaces return-day checklist on trip.end', () => {
    const snap = buildTodaySnapshot({
      trip: { id: 't1', start: '2026-07-05', end: '2026-07-10' },
      targetDate: '2026-07-10',
      todayIso: '2026-07-10',
      lodgings: [LODGING_2],
      transits: [],
      visits: [],
      destinations: [BASE_DEST],
      documents: [],
      entries: [TASK_DEP, TASK_RETURN],
      journalEntries: [],
      photos: [],
    });

    expect(snap.dayOfChecklist?.kind).toBe('return');
    expect(snap.dayOfChecklist?.tasks.map((t) => t.id)).toEqual(['e1', 'e3']);
  });

  it('checks whether today falls within trip start/end date range', () => {
    expect(isTodayWithinTripDates({ start: '2026-07-05', end: '2026-07-10' }, '2026-07-04')).toBe(
      false,
    );
    expect(isTodayWithinTripDates({ start: '2026-07-05', end: '2026-07-10' }, '2026-07-05')).toBe(
      true,
    );
    expect(isTodayWithinTripDates({ start: '2026-07-05', end: '2026-07-10' }, '2026-07-10')).toBe(
      true,
    );
    expect(isTodayWithinTripDates({ start: '2026-07-05', end: '2026-07-10' }, '2026-07-11')).toBe(
      false,
    );
    expect(isTodayWithinTripDates({ start: null, end: null }, '2026-07-06')).toBe(false);
    expect(isTodayWithinTripDates({ start: '2026-07-06', end: null }, '2026-07-06')).toBe(true);
  });
});

describe('weather helpers', () => {
  it('parses Open-Meteo daily forecast payloads and validates cache freshness', () => {
    const days = parseOpenMeteoDailyForecast({
      daily: {
        time: ['2026-07-06', '2026-07-07', '2026-07-08'],
        weather_code: [0, 61, 95],
        temperature_2m_max: [88.4, 84.6, 86.1],
        temperature_2m_min: [77.2, 76.8, 77.9],
        precipitation_probability_max: [10, 65, 80],
      },
    });
    expect(days).toEqual([
      { date: '2026-07-06', weatherCode: 0, tempMaxF: 88, tempMinF: 77, precipChance: 10 },
      { date: '2026-07-07', weatherCode: 61, tempMaxF: 85, tempMinF: 77, precipChance: 65 },
      { date: '2026-07-08', weatherCode: 95, tempMaxF: 86, tempMinF: 78, precipChance: 80 },
    ]);
    expect(describeWmoWeatherCode(61)).toEqual({ label: 'Rain', icon: 'rain' });
    expect(describeWmoWeatherCode(95)).toEqual({ label: 'Thunderstorm', icon: 'storm' });

    const now = Date.parse('2026-07-06T12:00:00Z');
    const cached = {
      tripId: 't1',
      latitude: 24.85,
      longitude: -80.73,
      locationLabel: 'Caloosa Cove Resort',
      fetchedAt: '2026-07-06T11:30:00Z',
      days,
    };
    expect(isCachedForecastFresh(cached, { latitude: 24.85, longitude: -80.73 }, now)).toBe(true);
    // Moved > 10 km away -> stale
    expect(isCachedForecastFresh(cached, { latitude: 25.5, longitude: -80.2 }, now)).toBe(false);
    // Older than 2 hours -> stale
    expect(
      isCachedForecastFresh(
        { ...cached, fetchedAt: '2026-07-06T08:00:00Z' },
        { latitude: 24.85, longitude: -80.73 },
        now,
      ),
    ).toBe(false);
  });
});
