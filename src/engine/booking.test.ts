import { describe, expect, it } from 'vitest';
import {
  computeBookingDueDate,
  computeBookingReminderSuggestions,
  computeLinkedEntrySyncPatch,
  formatBookingOpenTime,
  formatBookingTaskTitle,
  formatLeadTimeSummary,
  getUrgentBookingReminders,
  resolveBookingConfig,
  subtractDaysIso,
  subtractMonthsIso,
} from './booking';
import type { Lodging, Transit } from './logistics';
import type { Destination, Visit } from './places';
import type { TripEntry } from './types';

function makePlace(overrides: Partial<Destination> = {}): Destination {
  return {
    id: 'dest_1',
    name: 'Burt Lake State Park',
    category: 'lodging',
    stance: 'recommended',
    tags: [],
    recommended_by: '',
    url: 'https://midnrreservations.com',
    address: '',
    latitude: 45.47,
    longitude: -84.66,
    estimated_cost: null,
    estimated_cost_currency: 'USD',
    estimated_cost_unit: null,
    attributes: {},
    notes: '',
    requires_reservation: true,
    booking_lead_value: 6,
    booking_lead_unit: 'months',
    booking_open_time: '08:00',
    booking_url: 'https://midnrreservations.com/burtlake',
    booking_notes: 'Opens 8:00 AM ET sharp',
    ...overrides,
  };
}

function makeLodging(overrides: Partial<Lodging> = {}): Lodging {
  return {
    id: 'lodg_1',
    trip: 'trip_1',
    destination: 'dest_1',
    name: 'Burt Lake State Park – Site 64W',
    kind: 'campground',
    status: 'planned',
    check_in: '2026-07-24',
    check_out: '2026-07-28',
    check_in_time: null,
    check_out_time: null,
    address: '',
    url: '',
    confirmation_number: '',
    latitude: null,
    longitude: null,
    estimated_cost: null,
    currency: 'USD',
    notes: '',
    ...overrides,
  };
}

function makeTransit(overrides: Partial<Transit> = {}): Transit {
  return {
    id: 'tr_1',
    trip: 'trip_1',
    mode: 'ferry',
    title: 'CalMac Ferry to Mull',
    status: 'planned',
    departure_date: '2026-08-10',
    departure_time: '09:30',
    arrival_date: '2026-08-10',
    arrival_time: '10:20',
    sort_order: 1,
    from_lodging: null,
    to_lodging: null,
    origin_name: 'Oban',
    origin_lat: null,
    origin_lng: null,
    destination_name: 'Craignure',
    destination_lat: null,
    destination_lng: null,
    carrier: 'CalMac',
    reference_number: '',
    url: 'https://www.calmac.co.uk',
    estimated_cost: null,
    currency: 'GBP',
    notes: '',
    requires_reservation: true,
    booking_lead_value: 90,
    booking_lead_unit: 'days',
    booking_open_time: '09:00',
    ...overrides,
  };
}

function makeVisit(overrides: Partial<Visit> = {}): Visit {
  return {
    id: 'vis_1',
    trip: 'trip_1',
    destination: 'dest_2',
    status: 'planned',
    date: '2026-07-25',
    time: '18:00',
    sort_order: 1,
    verdict: null,
    notes: '',
    ...overrides,
  };
}

function makeEntry(overrides: Partial<TripEntry> = {}): TripEntry {
  return {
    id: 'entry_1',
    trip: 'trip_1',
    item: null,
    name: 'Book Burt Lake State Park – Site 64W (opens 8:00 AM)',
    kind: 'task',
    qty: 1,
    location_path: [],
    sources: ['Booking reminder'],
    state: 'pending',
    added_late: true,
    assignee: null,
    due: '2026-01-24',
    booking_source_kind: 'lodging',
    booking_source_id: 'lodg_1',
    booking_url: 'https://midnrreservations.com/burtlake',
    booking_open_time: '08:00',
    ...overrides,
  };
}

describe('booking date math', () => {
  it('subtracts exact calendar months (e.g. July 24 - 6 months = Jan 24)', () => {
    expect(subtractMonthsIso('2026-07-24', 6)).toBe('2026-01-24');
    expect(subtractMonthsIso('2026-03-15', 6)).toBe('2025-09-15');
    expect(subtractMonthsIso('2026-01-10', 1)).toBe('2025-12-10');
  });

  it('clamps month-end overflow days properly for leap and non-leap years', () => {
    expect(subtractMonthsIso('2026-08-31', 6)).toBe('2026-02-28');
    expect(subtractMonthsIso('2024-08-31', 6)).toBe('2024-02-29');
    expect(subtractMonthsIso('2026-05-31', 1)).toBe('2026-04-30');
  });

  it('subtracts exact integer days', () => {
    expect(subtractDaysIso('2026-08-10', 90)).toBe('2026-05-12');
    expect(subtractDaysIso('2026-01-05', 10)).toBe('2025-12-26');
  });

  it('formats opening time and lead-time summary cleanly', () => {
    expect(formatBookingOpenTime('08:00')).toBe('8:00 AM');
    expect(formatBookingOpenTime('14:30')).toBe('2:30 PM');
    expect(formatBookingOpenTime('00:15')).toBe('12:15 AM');
    expect(formatBookingOpenTime('12:00')).toBe('12:00 PM');
    expect(formatLeadTimeSummary(6, 'months', '08:00')).toBe('6 months prior · opens 8:00 AM');
    expect(formatLeadTimeSummary(1, 'days', null)).toBe('1 day prior');
    expect(formatBookingTaskTitle('Burt Lake State Park', '08:00')).toBe(
      'Book Burt Lake State Park (opens 8:00 AM)',
    );
  });
});

describe('resolveBookingConfig & computeBookingDueDate', () => {
  it('inherits evergreen Place booking hints onto Lodging and allows explicit book_by override', () => {
    const place = makePlace();
    const lodging = makeLodging();
    const resolved = resolveBookingConfig(lodging, place);

    expect(resolved.requiresReservation).toBe(true);
    expect(resolved.inheritedFromSpot).toBe(true);
    expect(resolved.leadValue).toBe(6);
    expect(resolved.leadUnit).toBe('months');
    expect(resolved.openTime).toBe('08:00');
    expect(resolved.bookingUrl).toBe('https://midnrreservations.com/burtlake');
    expect(computeBookingDueDate(lodging.check_in, resolved)).toBe('2026-01-24');

    const overridden = resolveBookingConfig(
      makeLodging({ book_by: '2026-01-15', booking_open_time: '09:00' }),
      place,
    );
    expect(overridden.inheritedFromSpot).toBe(false);
    expect(computeBookingDueDate('2026-07-24', overridden)).toBe('2026-01-15');
    expect(overridden.openTime).toBe('09:00');
  });
});

describe('computeBookingReminderSuggestions', () => {
  it('surfaces eligible planned items and excludes booked, dismissed, or already-linked items', () => {
    const place1 = makePlace();
    const place2 = makePlace({
      id: 'dest_2',
      name: 'Alcatraz Night Tour',
      category: 'activity',
      booking_lead_value: 90,
      booking_lead_unit: 'days',
      booking_open_time: null,
      booking_url: 'https://www.cityexperiences.com/alcatraz',
    });
    const destsById = new Map([
      [place1.id, place1],
      [place2.id, place2],
    ]);

    const lodgings = [
      makeLodging({ id: 'lodg_planned' }),
      makeLodging({ id: 'lodg_booked', status: 'booked' }),
      makeLodging({ id: 'lodg_dismissed', booking_reminder_dismissed: true }),
      makeLodging({ id: 'lodg_linked' }),
    ];
    const transits = [makeTransit({ id: 'tr_planned' })];
    const visits = [makeVisit({ id: 'vis_planned', destination: 'dest_2', date: '2026-07-25' })];
    const entries = [makeEntry({ booking_source_kind: 'lodging', booking_source_id: 'lodg_linked' })];

    const suggestions = computeBookingReminderSuggestions(
      { start: '2026-07-24' },
      lodgings,
      transits,
      visits,
      destsById,
      entries,
    );

    expect(suggestions.map((s) => s.key)).toEqual([
      'lodging:lodg_planned',
      'visit:vis_planned',
      'transit:tr_planned',
    ]);
    expect(suggestions[0].dueDate).toBe('2026-01-24');
    expect(suggestions[0].taskTitle).toBe('Book Burt Lake State Park – Site 64W (opens 8:00 AM)');
    expect(suggestions[1].dueDate).toBe('2026-04-26');
    expect(suggestions[2].dueDate).toBe('2026-05-12');
  });
});

describe('computeLinkedEntrySyncPatch', () => {
  it('marks linked pending task done on booked and skipped on cancelled', () => {
    const entry = makeEntry();
    expect(
      computeLinkedEntrySyncPatch(entry, 'lodging', 'booked', '2026-01-24', '08:00', entry.booking_url!),
    ).toEqual({ state: 'done' });

    expect(
      computeLinkedEntrySyncPatch(entry, 'lodging', 'cancelled', '2026-01-24', '08:00', entry.booking_url!),
    ).toEqual({ state: 'skipped', skip_reason: 'Lodging cancelled' });
  });

  it('recalculates pending due date when entity date shifts', () => {
    const entry = makeEntry({ due: '2026-01-24' });
    expect(
      computeLinkedEntrySyncPatch(entry, 'lodging', 'planned', '2026-01-30', '08:00', entry.booking_url!),
    ).toEqual({ due: '2026-01-30' });
  });

  it('does not mutate already done tasks on date shifts', () => {
    const entry = makeEntry({ state: 'done', due: '2026-01-24' });
    expect(
      computeLinkedEntrySyncPatch(entry, 'lodging', 'planned', '2026-01-30', '08:00', entry.booking_url!),
    ).toBeNull();
  });
});

describe('getUrgentBookingReminders', () => {
  it('flags overdue and upcoming (<= 14 days) pending booking tasks', () => {
    const entries: TripEntry[] = [
      makeEntry({ id: 'overdue', name: 'Overdue Booking', due: '2026-01-20' }),
      makeEntry({ id: 'soon', name: 'Soon Booking', due: '2026-02-02' }),
      makeEntry({ id: 'later', name: 'Later Booking', due: '2026-03-01' }),
      makeEntry({ id: 'done_soon', name: 'Already Done', due: '2026-01-25', state: 'done' }),
      makeEntry({ id: 'non_booking', name: 'Regular Task', due: '2026-01-22', booking_source_id: null }),
    ];

    const urgent = getUrgentBookingReminders(entries, '2026-01-24', 14);
    expect(urgent.map((u) => ({ id: u.entry.id, urgency: u.urgency, days: u.daysUntilDue }))).toEqual([
      { id: 'overdue', urgency: 'overdue', days: -4 },
      { id: 'soon', urgency: 'upcoming', days: 9 },
    ]);
  });
});
