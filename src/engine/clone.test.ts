import { describe, expect, it } from 'vitest';
import {
  buildTripClonePlan,
  diffIsoDays,
  shiftIsoDate,
  suggestClonedTripName,
  suggestNextYearStartDate,
  type TripCloneSource,
} from './clone';

function makeSampleSource(): TripCloneSource {
  return {
    trip: {
      id: 'trip_src',
      name: '2026 Burt Lake Camping',
      start: '2026-07-10',
      end: '2026-07-17',
      members: ['u1', 'u2'],
      answers: { people: 4, camping: true },
      setup: 'setup_trailer',
      home_currency: 'USD',
      notes: 'Annual summer trip',
      waypoints: [
        {
          id: 'wp_old_1',
          label: 'Mackinaw City',
          latitude: 45.78,
          longitude: -84.72,
          approx_nights: 2,
          notes: 'Ferry stop',
        },
      ],
    },
    lodgings: [
      {
        id: 'lodg_1',
        trip: 'trip_src',
        destination: 'dest_camp',
        name: 'Burt Lake State Park Site 64W',
        kind: 'campground',
        status: 'stayed',
        check_in: '2026-07-10',
        check_out: '2026-07-17',
        check_in_time: '15:00',
        check_out_time: '13:00',
        address: '6635 State Park Dr',
        url: 'https://midnrreservations.com',
        confirmation_number: 'CONF-9988',
        latitude: 45.41,
        longitude: -84.64,
        estimated_cost: 320,
        currency: 'USD',
        attributes: { hookups: '50A' },
        notes: 'Great shade',
        requires_reservation: true,
        booking_lead_value: 6,
        booking_lead_unit: 'months',
        booking_open_time: '08:00',
        book_by: '2026-01-10',
        booking_reminder_dismissed: true,
      },
    ],
    transits: [
      {
        id: 'tr_1',
        trip: 'trip_src',
        household: 'hh_1',
        mode: 'drive',
        title: 'Drive north to Burt Lake',
        status: 'completed',
        departure_date: '2026-07-10',
        departure_time: '09:00',
        arrival_date: '2026-07-10',
        arrival_time: '12:30',
        sort_order: 1,
        from_lodging: null,
        to_lodging: 'lodg_1',
        origin_name: 'Bay City, MI',
        origin_lat: 43.59,
        origin_lng: -83.88,
        destination_name: 'Burt Lake State Park',
        destination_lat: 45.41,
        destination_lng: -84.64,
        carrier: '',
        reference_number: 'REF-123',
        url: '',
        estimated_cost: 60,
        currency: 'USD',
        attributes: {},
        notes: 'Stop for ice',
        requires_reservation: false,
        booking_lead_value: null,
        booking_lead_unit: null,
        booking_open_time: null,
        book_by: null,
        booking_reminder_dismissed: true,
      },
    ],
    visits: [
      {
        id: 'v_1',
        trip: 'trip_src',
        destination: 'dest_beach',
        status: 'visited',
        date: '2026-07-12',
        time: '10:00',
        sort_order: 1,
        verdict: 'repeat',
        latitude: 45.415,
        longitude: -84.645,
        radius_m: 150,
        notes: 'Bring kayaks',
        requires_reservation: true,
        booking_lead_value: 14,
        booking_lead_unit: 'days',
        booking_open_time: '09:00',
        book_by: '2026-06-28',
        booking_reminder_dismissed: true,
      },
      {
        id: 'v_2',
        trip: 'trip_src',
        destination: 'dest_unscheduled',
        status: 'planned',
        date: null,
        time: null,
        sort_order: 2,
        verdict: null,
        latitude: null,
        longitude: null,
        radius_m: null,
        notes: 'Maybe if rainy',
      },
      {
        id: 'v_3',
        trip: 'trip_src',
        destination: 'dest_bad_diner',
        status: 'visited',
        date: '2026-07-13',
        time: '18:00',
        sort_order: 3,
        verdict: 'skip_next_time',
        latitude: null,
        longitude: null,
        radius_m: null,
        notes: 'Too slow',
      },
    ],
    budgetCategories: [
      {
        id: 'bc_1',
        trip: 'trip_src',
        name: 'Lodging',
        allowance_mode: 'flat',
        allowance_amount: 400,
        sort_order: 1,
      },
      {
        id: 'bc_2',
        trip: 'trip_src',
        name: 'Food',
        allowance_mode: 'per_day',
        allowance_amount: 75,
        sort_order: 2,
      },
    ],
  };
}

describe('trip cloning engine', () => {
  it('suggests smart cloned trip names with year detection', () => {
    expect(suggestClonedTripName('2026 Burt Lake Camping')).toBe('2027 Burt Lake Camping');
    expect(suggestClonedTripName('2026 Burt Lake Camping', '2028-07-09')).toBe(
      '2028 Burt Lake Camping',
    );
    expect(suggestClonedTripName('Florida Keys 2026', '2027-02-14')).toBe('Florida Keys 2027');
    expect(suggestClonedTripName('Florida Keys 2026', '2026-11-01')).toBe('Florida Keys 2027');
    expect(suggestClonedTripName('Summer Road Trip')).toBe('Summer Road Trip (Copy)');
  });

  it('computes exact UTC day deltas and shifts dates across year/leap boundaries', () => {
    expect(diffIsoDays('2026-07-10', '2027-07-16')).toBe(371);
    expect(shiftIsoDate('2026-07-17', 371)).toBe('2027-07-23');
    expect(shiftIsoDate('2024-02-28', 2)).toBe('2024-03-01');
    expect(shiftIsoDate(null, 371)).toBeNull();
    expect(suggestNextYearStartDate('2024-02-29')).toBe('2025-02-28');
  });

  it('builds a dated clone plan with shifted dates, reset statuses, cleared confirmations, and skip_next_time filtering', () => {
    const source = makeSampleSource();
    const plan = buildTripClonePlan(source, {
      name: '2027 Burt Lake Camping',
      newStart: '2027-07-16',
      includeVisits: true,
      excludeSkipNextTime: true,
      includeLodgings: true,
      includeTransits: true,
      includeWaypoints: true,
      includeOrderForm: true,
      includeBudgetCategories: true,
    });

    expect(plan.deltaDays).toBe(371);
    expect(plan.trip.status).toBe('planning');
    expect(plan.trip.start).toBe('2027-07-16');
    expect(plan.trip.end).toBe('2027-07-23');
    expect(plan.trip.answers).toEqual({ people: 4, camping: true });
    expect(plan.trip.setup).toBe('setup_trailer');
    expect(plan.trip.waypoints).toHaveLength(1);
    expect(plan.trip.waypoints[0].id).not.toBe('wp_old_1');
    expect(plan.trip.waypoints[0].label).toBe('Mackinaw City');

    // Lodging shifted & reset
    expect(plan.lodgings).toHaveLength(1);
    expect(plan.lodgings[0].sourceId).toBe('lodg_1');
    expect(plan.lodgings[0].payload.check_in).toBe('2027-07-16');
    expect(plan.lodgings[0].payload.check_out).toBe('2027-07-23');
    expect(plan.lodgings[0].payload.status).toBe('planned');
    expect(plan.lodgings[0].payload.confirmation_number).toBe('');
    expect(plan.lodgings[0].payload.book_by).toBe('2027-01-16');
    expect(plan.lodgings[0].payload.booking_reminder_dismissed).toBe(false);

    // Transit shifted, reset, and preserves sourceToLodging for ID remapping
    expect(plan.transits).toHaveLength(1);
    expect(plan.transits[0].sourceToLodging).toBe('lodg_1');
    expect(plan.transits[0].payload.departure_date).toBe('2027-07-16');
    expect(plan.transits[0].payload.arrival_date).toBe('2027-07-16');
    expect(plan.transits[0].payload.status).toBe('planned');
    expect(plan.transits[0].payload.reference_number).toBe('');
    expect(plan.transits[0].payload.booking_reminder_dismissed).toBe(false);

    // Visits: skip_next_time excluded, scheduled shifted, unscheduled stays null
    expect(plan.skippedVisitCount).toBe(1);
    expect(plan.visits).toHaveLength(2);
    expect(plan.visits[0].payload.destination).toBe('dest_beach');
    expect(plan.visits[0].payload.date).toBe('2027-07-18');
    expect(plan.visits[0].payload.status).toBe('planned');
    expect(plan.visits[0].payload.verdict).toBeNull();
    expect(plan.visits[0].payload.latitude).toBe(45.415);
    expect(plan.visits[0].payload.radius_m).toBe(150);
    expect(plan.visits[0].payload.book_by).toBe('2027-07-04');
    expect(plan.visits[0].payload.booking_reminder_dismissed).toBe(false);
    expect(plan.visits[1].payload.destination).toBe('dest_unscheduled');
    expect(plan.visits[1].payload.date).toBeNull();

    // Budget categories copied
    expect(plan.budgetCategories).toHaveLength(2);
    expect(plan.budgetCategories[1].payload).toEqual({
      name: 'Food',
      allowance_mode: 'per_day',
      allowance_amount: 75,
      sort_order: 2,
    });
  });

  it('builds an undated idea clone with dates cleared and dated lodgings omitted', () => {
    const source = makeSampleSource();
    const plan = buildTripClonePlan(source, {
      name: '2027 Burt Lake Idea',
      newStart: null,
      includeVisits: true,
      excludeSkipNextTime: false,
      includeLodgings: true,
      includeTransits: true,
      includeWaypoints: true,
      includeOrderForm: false,
      includeBudgetCategories: false,
    });

    expect(plan.deltaDays).toBeNull();
    expect(plan.trip.status).toBe('idea');
    expect(plan.trip.start).toBeNull();
    expect(plan.trip.end).toBeNull();
    expect(plan.trip.answers).toEqual({});
    expect(plan.trip.setup).toBeNull();

    expect(plan.lodgings).toHaveLength(0);
    expect(plan.omittedLodgingCount).toBe(1);

    expect(plan.transits).toHaveLength(1);
    expect(plan.transits[0].sourceToLodging).toBeNull();
    expect(plan.transits[0].payload.departure_date).toBeNull();
    expect(plan.transits[0].payload.arrival_date).toBeNull();

    expect(plan.skippedVisitCount).toBe(0);
    expect(plan.visits).toHaveLength(3);
    expect(plan.visits.every((v) => v.payload.date === null && v.payload.verdict === null)).toBe(
      true,
    );
    expect(plan.budgetCategories).toHaveLength(0);
  });
});
