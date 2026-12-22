import { describe, expect, it } from 'vitest';
import { buildItineraryByBase, buildItineraryByDay } from './itinerary';
import type { Lodging, Transit } from './logistics';
import type { Destination, Visit } from './places';

function makeLodging(
  overrides: Partial<Lodging> & Pick<Lodging, 'id' | 'name' | 'check_in' | 'check_out'>,
): Lodging {
  return {
    trip: 't1',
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

describe('itinerary projections (by-day and by-base)', () => {
  const destsById = new Map<string, Destination>([
    [
      'd1',
      {
        id: 'd1',
        name: 'Robbies Marina',
        category: 'activity',
        stance: 'recommended',
        tags: ['Islamorada'],
        recommended_by: '',
        url: '',
        address: '',
        latitude: 24.92,
        longitude: -80.62,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      },
    ],
  ]);

  it('projects a multi-leg flight trip cleanly in By-Base and By-Day modes', () => {
    const trip = { start: '2027-02-26', end: '2027-03-01' };
    const stay = makeLodging({
      id: 'l1',
      name: 'Caloosa Cove Resort',
      kind: 'resort',
      check_in: '2027-02-26',
      check_out: '2027-03-01',
      check_in_time: '15:00',
    });
    const transits: Transit[] = [
      makeTransit({
        id: 'tr_park',
        mode: 'parking',
        title: 'MBS Parking',
        departure_date: '2027-02-26',
        departure_time: '06:30',
        arrival_date: '2027-03-01',
        sort_order: 1,
      }),
      makeTransit({
        id: 'tr_flt',
        mode: 'flight',
        title: 'Delta MBS → FLL',
        departure_date: '2027-02-26',
        departure_time: '08:00',
        sort_order: 2,
      }),
      makeTransit({
        id: 'tr_car',
        mode: 'rental_car',
        title: 'FLL → Caloosa Cove',
        departure_date: '2027-02-26',
        departure_time: '12:30',
        to_lodging: 'l1',
        sort_order: 3,
      }),
      makeTransit({
        id: 'tr_ret',
        mode: 'flight',
        title: 'Delta FLL → MBS',
        departure_date: '2027-03-01',
        departure_time: '15:00',
        from_lodging: 'l1',
        sort_order: 4,
      }),
    ];
    const visits: Visit[] = [
      {
        id: 'v1',
        trip: 't1',
        destination: 'd1',
        status: 'planned',
        date: '2027-02-27',
        time: '10:00',
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      {
        id: 'v_unsched',
        trip: 't1',
        destination: 'd1',
        status: 'planned',
        date: null,
        time: null,
        sort_order: 2,
        verdict: null,
        notes: '',
      },
    ];

    const byBase = buildItineraryByBase(trip, [stay], transits, visits, destsById);
    expect(byBase.chapters.map((c) => c.kind)).toEqual([
      'arrival',
      'stay',
      'return',
      'unassigned',
    ]);
    const arrival = byBase.chapters[0];
    if (arrival.kind === 'arrival') {
      expect(arrival.missing).toBe(false);
      expect(arrival.transits.map((t) => t.id)).toEqual(['tr_park', 'tr_flt', 'tr_car']);
    }
    const stayChapter = byBase.chapters[1];
    if (stayChapter.kind === 'stay') {
      expect(stayChapter.nights).toBe(3);
      expect(stayChapter.days.map((d) => d.date)).toEqual(['2027-02-27']);
    }

    const byDay = buildItineraryByDay(trip, [stay], transits, visits, destsById);
    expect(byDay.days.map((d) => d.date)).toEqual([
      '2027-02-26',
      '2027-02-27',
      '2027-02-28',
      '2027-03-01',
    ]);
    expect(byDay.days[0].entries.map((e) => e.kind)).toEqual([
      'transit',
      'transit',
      'transit',
      'lodging_checkin',
    ]);
    expect(byDay.unscheduledVisits).toHaveLength(1);
  });

  it('surfaces uncovered night gaps and missing inter-stay transfers in both views', () => {
    const trip = { start: '2027-05-01', end: '2027-05-05' };
    const l1 = makeLodging({
      id: 'l1',
      name: 'Edinburgh Hotel',
      check_in: '2027-05-01',
      check_out: '2027-05-02',
    });
    const l2 = makeLodging({
      id: 'l2',
      name: 'Islay B&B',
      check_in: '2027-05-03',
      check_out: '2027-05-05',
    });

    const byBase = buildItineraryByBase(trip, [l1, l2], [], [], destsById);
    expect(byBase.chapters.map((c) => c.kind)).toEqual([
      'arrival',
      'stay',
      'transfer',
      'uncovered_gap',
      'stay',
      'return',
    ]);
    const gap = byBase.chapters.find((c) => c.kind === 'uncovered_gap');
    expect(gap).toEqual({
      kind: 'uncovered_gap',
      start: '2027-05-02',
      end: '2027-05-03',
      nights: 1,
    });

    const byDay = buildItineraryByDay(trip, [l1, l2], [], [], destsById);
    expect(byDay.days[1].date).toBe('2027-05-02');
    expect(byDay.days[1].missingLodging).toBe(true);
    expect(byDay.days[1].interStayGaps).toHaveLength(1);
  });

  it('places a multi-day rental car in the spanning chapter and suppresses false inter-stay gaps', () => {
    const trip = { start: '2027-02-26', end: '2027-03-06' };
    const l1 = makeLodging({
      id: 'l1',
      name: 'Airport Hotel',
      check_in: '2027-02-26',
      check_out: '2027-02-27',
    });
    const l2 = makeLodging({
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
      departure_time: '23:30',
      arrival_date: '2027-03-06',
      arrival_time: '12:00',
    });

    const byBase = buildItineraryByBase(trip, [l1, l2], [rentalCar], [], destsById);
    expect(byBase.coverage.interStayGaps).toHaveLength(0);
    expect(byBase.chapters.map((c) => c.kind)).toEqual(['spanning', 'stay', 'stay']);
    const spanning = byBase.chapters[0];
    expect(spanning.kind).toBe('spanning');
    if (spanning.kind === 'spanning') {
      expect(spanning.transits.map((t) => t.id)).toEqual(['tr_car']);
    }
  });

  it('emits waypoint chapters, groups nearby unscheduled visits, and flags lodging coverage', () => {
    const waypoints = [
      {
        id: 'wp1',
        label: 'Finger Lakes, NY',
        latitude: 42.444,
        longitude: -76.5019,
        approx_nights: 2,
        notes: 'Gorges',
      },
      {
        id: 'wp2',
        label: 'Bar Harbor, ME',
        latitude: 44.3876,
        longitude: -68.2039,
        approx_nights: 3,
        notes: 'Acadia',
      },
    ];
    const roadTripDests = new Map<string, Destination>([
      [
        'd_wg',
        {
          id: 'd_wg',
          name: 'Watkins Glen State Park',
          category: 'park',
          stance: 'recommended',
          tags: [],
          recommended_by: '',
          url: '',
          address: '',
          latitude: 42.376,
          longitude: -76.872,
          estimated_cost: null,
          estimated_cost_currency: 'USD',
          estimated_cost_unit: null,
          attributes: {},
          notes: '',
        },
      ],
      [
        'd_far',
        {
          id: 'd_far',
          name: 'Faraway Place',
          category: 'other',
          stance: 'recommended',
          tags: [],
          recommended_by: '',
          url: '',
          address: '',
          latitude: 30.0,
          longitude: -90.0,
          estimated_cost: null,
          estimated_cost_currency: 'USD',
          estimated_cost_unit: null,
          attributes: {},
          notes: '',
        },
      ],
    ]);
    const visits: Visit[] = [
      {
        id: 'v_wg',
        trip: 't1',
        destination: 'd_wg',
        status: 'planned',
        date: null,
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      {
        id: 'v_far',
        trip: 't1',
        destination: 'd_far',
        status: 'planned',
        date: null,
        time: null,
        sort_order: 2,
        verdict: null,
        notes: '',
      },
    ];
    const barHarborStay = makeLodging({
      id: 'l_bh',
      name: 'Bar Harbor Inn',
      check_in: '2027-07-10',
      check_out: '2027-07-13',
      latitude: 44.39,
      longitude: -68.202,
    });

    const byBase = buildItineraryByBase(
      { start: null, end: null },
      [barHarborStay],
      [],
      visits,
      roadTripDests,
      waypoints,
    );

    const wpChapters = byBase.chapters.filter(
      (c): c is Extract<typeof c, { kind: 'waypoint' }> => c.kind === 'waypoint',
    );
    expect(wpChapters).toHaveLength(2);
    expect(wpChapters[0].legMilesFromPrev).toBeNull();
    expect(wpChapters[0].visits.map((v) => v.visit.id)).toEqual(['v_wg']);
    expect(wpChapters[0].coveredByLodging).toBeNull();

    expect(wpChapters[1].legMilesFromPrev).toBeGreaterThan(350);
    expect(wpChapters[1].visits).toHaveLength(0);
    expect(wpChapters[1].coveredByLodging?.id).toBe('l_bh');

    const unassigned = byBase.chapters.find(
      (c): c is Extract<typeof c, { kind: 'unassigned' }> => c.kind === 'unassigned',
    );
    expect(unassigned?.unscheduledVisits.map((v) => v.visit.id)).toEqual(['v_far']);
  });

  it('assigns an unscheduled visit to the closest waypoint when multiple are within 150 mi', () => {
    const waypoints = [
      {
        id: 'wp_a',
        label: 'Portland, ME',
        latitude: 43.6591,
        longitude: -70.2568,
        approx_nights: 1,
        notes: '',
      },
      {
        id: 'wp_b',
        label: 'Bar Harbor, ME',
        latitude: 44.3876,
        longitude: -68.2039,
        approx_nights: 3,
        notes: '',
      },
    ];
    // Camden, ME (~75 mi from Portland, ~55 mi from Bar Harbor — both within 150 mi, Bar Harbor is closer)
    const camdenDests = new Map<string, Destination>([
      [
        'd_camden',
        {
          id: 'd_camden',
          name: 'Camden Hills State Park',
          category: 'park',
          stance: 'recommended',
          tags: [],
          recommended_by: '',
          url: '',
          address: '',
          latitude: 44.225,
          longitude: -69.048,
          estimated_cost: null,
          estimated_cost_currency: 'USD',
          estimated_cost_unit: null,
          attributes: {},
          notes: '',
        },
      ],
    ]);
    const visits: Visit[] = [
      {
        id: 'v_camden',
        trip: 't1',
        destination: 'd_camden',
        status: 'planned',
        date: null,
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
    ];

    const byBase = buildItineraryByBase(
      { start: null, end: null },
      [],
      [],
      visits,
      camdenDests,
      waypoints,
    );
    const wpChapters = byBase.chapters.filter(
      (c): c is Extract<typeof c, { kind: 'waypoint' }> => c.kind === 'waypoint',
    );
    expect(wpChapters[0].visits).toHaveLength(0);
    expect(wpChapters[1].visits.map((v) => v.visit.id)).toEqual(['v_camden']);
  });

  it('interleaves waypoints and mid-trip lodging in route order between Getting There and Heading Home', () => {
    const waypoints = [
      { id: 'w1', label: 'Stop 1', latitude: 43.6, longitude: -83.9, approx_nights: 1, notes: '' },
      { id: 'w2', label: 'Stop 2', latitude: 42.9, longitude: -78.8, approx_nights: 1, notes: '' },
      { id: 'w3', label: 'Stop 3', latitude: 44.4, longitude: -68.2, approx_nights: 1, notes: '' },
    ];
    const midHotel = makeLodging({
      id: 'l_mid',
      name: 'Holiday Inn Express',
      check_in: '2027-06-01',
      check_out: '2027-06-03',
      latitude: 42.91,
      longitude: -78.82,
    });

    const byBase = buildItineraryByBase(
      { start: '2027-05-30', end: '2027-06-05' },
      [midHotel],
      [],
      [],
      new Map(),
      waypoints,
    );

    const sequence = byBase.chapters.map((c) => {
      if (c.kind === 'waypoint') return `wp:${c.waypoint.id}`;
      if (c.kind === 'stay') return `stay:${c.lodging.id}`;
      return c.kind;
    });

    expect(sequence).toEqual([
      'arrival',
      'uncovered_gap',
      'wp:w1',
      'stay:l_mid',
      'wp:w2',
      'uncovered_gap',
      'wp:w3',
      'return',
    ]);
  });
});
