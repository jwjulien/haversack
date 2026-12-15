import { describe, expect, it } from 'vitest';
import {
  computeLodgingNights,
  computeTripLogisticsCoverage,
  resolveLodgingCoordinates,
  resolveTransitEndpoints,
  type Lodging,
  type Transit,
} from './logistics';
import type { Destination, Spot } from './places';

function makeLodging(
  overrides: Partial<Lodging> & Pick<Lodging, 'id' | 'name' | 'check_in' | 'check_out'>,
): Lodging {
  return {
    trip: 't1',
    spot: null,
    destination: null,
    kind: 'hotel',
    status: 'booked',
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

function makeTransit(overrides: Partial<Transit> & Pick<Transit, 'id' | 'title' | 'mode'>): Transit {
  return {
    trip: 't1',
    status: 'booked',
    departure_date: null,
    departure_time: null,
    arrival_date: null,
    arrival_time: null,
    sort_order: 1,
    from_lodging: null,
    to_lodging: null,
    origin_name: '',
    origin_lat: null,
    origin_lng: null,
    destination_name: '',
    destination_lat: null,
    destination_lng: null,
    carrier: '',
    reference_number: '',
    url: '',
    estimated_cost: null,
    currency: 'USD',
    notes: '',
    ...overrides,
  };
}

describe('logistics engine (lodging & transit coverage)', () => {
  it('detects uncovered night ranges, overlaps, and inter-stay transit gaps', () => {
    const trip = { start: '2027-02-26', end: '2027-03-04' }; // 6 nights: Feb 26..Mar 3
    const stay1 = makeLodging({
      id: 'l1',
      name: 'Miami Airport Hotel',
      check_in: '2027-02-26',
      check_out: '2027-02-28',
    });
    const stay2 = makeLodging({
      id: 'l2',
      name: 'Caloosa Cove Resort',
      check_in: '2027-03-01',
      check_out: '2027-03-04',
    });
    const cancelled = makeLodging({
      id: 'l_cancel',
      name: 'Cancelled Motel',
      status: 'cancelled',
      check_in: '2027-02-28',
      check_out: '2027-03-01',
    });

    const cov = computeTripLogisticsCoverage(trip, [stay1, stay2, cancelled], []);
    expect(computeLodgingNights(stay1)).toBe(2);
    expect(cov.totalNights).toBe(6);
    expect(cov.coveredNights).toBe(5);
    expect(cov.uncoveredNights).toEqual(['2027-02-28']);
    expect(cov.uncoveredRanges).toEqual([{ start: '2027-02-28', end: '2027-03-01', nights: 1 }]);
    expect(cov.overlappingNights).toEqual([]);
    expect(cov.interStayGaps).toHaveLength(1);
    expect(cov.interStayGaps[0].from.id).toBe('l1');
    expect(cov.interStayGaps[0].to.id).toBe('l2');
    expect(cov.missingArrivalTransit).toBe(true);
    expect(cov.missingReturnTransit).toBe(true);
  });

  it('satisfies arrival, inter-stay, and return checks with multi-leg journeys and ignores parking-only for travel', () => {
    const trip = { start: '2027-02-26', end: '2027-03-06' };
    const stay = makeLodging({
      id: 'l1',
      name: 'Caloosa Cove Resort',
      check_in: '2027-02-26',
      check_out: '2027-03-06',
    });

    const parking = makeTransit({
      id: 'tr_park',
      mode: 'parking',
      title: 'MBS Airport Parking',
      departure_date: '2027-02-26',
      arrival_date: '2027-03-06',
      sort_order: 1,
    });
    const flightOut = makeTransit({
      id: 'tr_flt_out',
      mode: 'flight',
      title: 'Delta MBS → FLL',
      departure_date: '2027-02-26',
      departure_time: '08:00',
      origin_name: 'MBS',
      destination_name: 'FLL',
      sort_order: 2,
    });
    const rentalToResort = makeTransit({
      id: 'tr_car',
      mode: 'rental_car',
      title: 'Drive FLL → Caloosa Cove',
      departure_date: '2027-02-26',
      departure_time: '12:30',
      origin_name: 'FLL',
      to_lodging: 'l1',
      sort_order: 3,
    });

    // Parking alone shouldn't clear return transit
    const covBeforeReturn = computeTripLogisticsCoverage(
      trip,
      [stay],
      [parking, flightOut, rentalToResort],
    );
    expect(covBeforeReturn.uncoveredNights).toEqual([]);
    expect(covBeforeReturn.missingArrivalTransit).toBe(false);
    expect(covBeforeReturn.missingReturnTransit).toBe(true);

    const flightHome = makeTransit({
      id: 'tr_flt_home',
      mode: 'flight',
      title: 'Delta FLL → MBS',
      departure_date: '2027-03-06',
      departure_time: '15:00',
      from_lodging: 'l1',
    });
    const covFull = computeTripLogisticsCoverage(
      trip,
      [stay],
      [parking, flightOut, rentalToResort, flightHome],
    );
    expect(covFull.missingArrivalTransit).toBe(false);
    expect(covFull.missingReturnTransit).toBe(false);
  });

  it('resolves lodging coordinates and transit endpoints with lodging/spot/destination fallbacks', () => {
    const dests = new Map<string, Destination>([
      ['d1', { id: 'd1', name: 'Islamorada', latitude: 24.92, longitude: -80.62, notes: '' }],
    ]);
    const spots = new Map<string, Spot>([
      [
        's1',
        {
          id: 's1',
          destination: 'd1',
          name: 'Caloosa Cove',
          category: 'lodging',
          stance: 'recommended',
          recommended_by: '',
          url: '',
          address: '',
          latitude: 24.85,
          longitude: -80.74,
          estimated_cost: null,
          estimated_cost_currency: 'USD',
          estimated_cost_unit: null,
          attributes: {},
          notes: '',
        },
      ],
    ]);

    const stay = makeLodging({
      id: 'l1',
      name: 'Caloosa Cove Resort',
      spot: 's1',
      check_in: '2027-02-26',
      check_out: '2027-03-06',
    });
    expect(resolveLodgingCoordinates(stay, spots, dests)).toEqual({
      latitude: 24.85,
      longitude: -80.74,
      source: 'spot',
    });

    const leg = makeTransit({
      id: 'tr1',
      mode: 'rental_car',
      title: 'FLL → Caloosa Cove',
      origin_name: 'FLL',
      origin_lat: 26.07,
      origin_lng: -80.15,
      to_lodging: 'l1',
    });
    const endpoints = resolveTransitEndpoints(leg, new Map([['l1', stay]]), spots, dests);
    expect(endpoints.origin).toEqual({ name: 'FLL', latitude: 26.07, longitude: -80.15 });
    expect(endpoints.destination).toEqual({
      name: 'Caloosa Cove Resort',
      latitude: 24.85,
      longitude: -80.74,
    });
  });

  it('treats a multi-day rental car span as covering inter-stay transfers within its window', () => {
    const trip = { start: '2027-02-26', end: '2027-03-06' };
    const stay1 = makeLodging({
      id: 'l1',
      name: 'Airport Hotel',
      check_in: '2027-02-26',
      check_out: '2027-02-27',
    });
    const stay2 = makeLodging({
      id: 'l2',
      name: 'Island Resort',
      check_in: '2027-02-27',
      check_out: '2027-03-06',
    });
    const rentalCar = makeTransit({
      id: 'tr_car',
      mode: 'rental_car',
      title: 'Intermediate SUV Rental',
      departure_date: '2027-02-26',
      arrival_date: '2027-03-06',
    });

    const cov = computeTripLogisticsCoverage(trip, [stay1, stay2], [rentalCar]);
    expect(cov.interStayGaps).toHaveLength(0);
    expect(cov.coveredNights).toBe(8);
  });
});
