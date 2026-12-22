import { describe, expect, it } from 'vitest';
import type { Lodging, Transit } from './logistics';
import {
  buildDestinationMapPins,
  buildTripDayRoutes,
  buildTripRouteStops,
} from './map';
import type { Destination, Visit } from './places';

function makePlace(overrides: Partial<Destination> & Pick<Destination, 'id' | 'name'>): Destination {
  return {
    category: 'activity',
    stance: 'recommended',
    tags: [],
    recommended_by: '',
    url: '',
    address: '',
    latitude: null,
    longitude: null,
    estimated_cost: null,
    estimated_cost_currency: 'USD',
    estimated_cost_unit: null,
    attributes: {},
    notes: '',
    ...overrides,
  };
}

describe('map projection helpers', () => {
  const destinations: Destination[] = [
    makePlace({
      id: 'd_ardbeg',
      name: 'Ardbeg Distillery',
      latitude: 55.6406,
      longitude: -6.1084,
    }),
    makePlace({
      id: 'd_bowmore',
      name: 'Bowmore Town',
      latitude: 55.7558,
      longitude: -6.2872,
    }),
    makePlace({
      id: 'd_burt',
      name: 'Burt Lake',
      latitude: 45.4744,
      longitude: -84.6669,
    }),
    makePlace({
      id: 'd_secret',
      name: 'Secret Trail',
      latitude: null,
      longitude: null,
    }),
  ];

  const destsById = new Map(destinations.map((d) => [d.id, d]));

  it('orders trip route stops chronologically, respects Visit pin overrides, excludes skipped visits, and separates unmapped visits', () => {
    const visits: Visit[] = [
      {
        id: 'v2',
        trip: 't1',
        destination: 'd_bowmore',
        status: 'planned',
        date: '2026-09-24',
        time: null,
        sort_order: 2,
        latitude: 55.76,
        longitude: -6.29,
        verdict: null,
        notes: '',
      },
      {
        id: 'v1',
        trip: 't1',
        destination: 'd_ardbeg',
        status: 'visited',
        date: '2026-09-23',
        time: null,
        sort_order: 1,
        verdict: 'repeat',
        notes: '',
      },
      {
        id: 'v_skip',
        trip: 't1',
        destination: 'd_ardbeg',
        status: 'skipped',
        date: '2026-09-25',
        time: null,
        sort_order: 3,
        verdict: null,
        notes: '',
      },
      {
        id: 'v_unmapped',
        trip: 't1',
        destination: 'd_secret',
        status: 'planned',
        date: '2026-09-26',
        time: null,
        sort_order: 4,
        verdict: null,
        notes: '',
      },
    ];

    const projection = buildTripRouteStops(visits, destsById);
    expect(projection.mappedStops.map((s) => `${s.stopNumber}:${s.destination.id}`)).toEqual([
      '1:d_ardbeg',
      '2:d_bowmore',
    ]);
    expect(projection.mappedStops[0].isVisitOverride).toBe(false);
    expect(projection.mappedStops[1].isVisitOverride).toBe(true);
    expect(projection.mappedStops[1].latitude).toBe(55.76);
    expect(projection.unmappedVisits.map((v) => v.id)).toEqual(['v_unmapped']);
  });

  it('builds global destination pins distinguishing visited vs wishlist', () => {
    const pins = buildDestinationMapPins(
      destinations,
      [
        {
          id: 'v_done',
          trip: 't_done',
          destination: 'd_ardbeg',
          status: 'visited',
          date: '2024-09-22',
          time: null,
          sort_order: 1,
          verdict: 'repeat',
          notes: '',
        },
      ],
      [
        {
          id: 't_done',
          name: '2024 Scotland',
          start: '2024-09-20',
          end: '2024-09-28',
          status: 'done',
        },
        {
          id: 't_plan',
          name: '2027 Burt Lake',
          start: '2027-07-10',
          end: '2027-07-14',
          status: 'planning',
        },
      ],
    );

    expect(pins).toHaveLength(3);
    expect(pins.find((p) => p.destination.id === 'd_ardbeg')).toMatchObject({
      visitCount: 1,
      isVisited: true,
    });
    expect(pins.find((p) => p.destination.id === 'd_burt')).toMatchObject({
      visitCount: 0,
      isVisited: false,
    });
  });

  it('builds per-day home-base loops, respects check-in time, and handles transfer days', () => {
    const extraPlaces: Destination[] = [
      ...destinations,
      makePlace({
        id: 'd_hotel_a',
        name: 'Hotel A',
        category: 'lodging',
        latitude: 55.7,
        longitude: -6.2,
      }),
      makePlace({
        id: 'd_hotel_b',
        name: 'Hotel B',
        category: 'lodging',
        latitude: 45.5,
        longitude: -84.7,
      }),
      makePlace({
        id: 'd_pub',
        name: 'Evening Pub',
        latitude: 55.71,
        longitude: -6.21,
      }),
    ];
    const dMap = new Map(extraPlaces.map((d) => [d.id, d]));

    const lodgings: Lodging[] = [
      // Stay at Hotel A from Sep 20 to Sep 22 (check-in at 15:00)
      {
        id: 'l_ha',
        trip: 't1',
        destination: 'd_hotel_a',
        name: 'Hotel A',
        kind: 'hotel',
        status: 'stayed',
        check_in: '2026-09-20',
        check_out: '2026-09-22',
        check_in_time: '15:00',
        check_out_time: null,
        address: '',
        url: '',
        confirmation_number: '',
        latitude: null,
        longitude: null,
        estimated_cost: null,
        currency: 'USD',
        notes: '',
      },
      // Day 3 transfer to Hotel B (Sep 22 to Sep 24, no time -> check-in first)
      {
        id: 'l_hb',
        trip: 't1',
        destination: 'd_hotel_b',
        name: 'Hotel B',
        kind: 'hotel',
        status: 'planned',
        check_in: '2026-09-22',
        check_out: '2026-09-24',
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
      },
    ];

    const transits: Transit[] = [
      {
        id: 'tr_ab',
        trip: 't1',
        mode: 'flight',
        title: 'Flight Islay → Burt',
        status: 'booked',
        departure_date: '2026-09-22',
        departure_time: '09:00',
        arrival_date: '2026-09-22',
        arrival_time: '12:00',
        sort_order: 1,
        from_lodging: 'l_ha',
        to_lodging: 'l_hb',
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
      },
    ];

    const visits: Visit[] = [
      // Day 1 morning stop BEFORE check-in (11:00)
      {
        id: 'v_d1_am',
        trip: 't1',
        destination: 'd_ardbeg',
        status: 'visited',
        date: '2026-09-20',
        time: '11:00',
        sort_order: 2,
        verdict: null,
        notes: '',
      },
      // Day 1 evening stop AFTER check-in (19:00)
      {
        id: 'v_d1_pm',
        trip: 't1',
        destination: 'd_pub',
        status: 'visited',
        date: '2026-09-20',
        time: '19:00',
        sort_order: 3,
        verdict: null,
        notes: '',
      },
      // Day 2 stay-in-place stop
      {
        id: 'v_d2',
        trip: 't1',
        destination: 'd_bowmore',
        status: 'visited',
        date: '2026-09-21',
        time: '10:00',
        sort_order: 4,
        verdict: null,
        notes: '',
      },
    ];

    const routes = buildTripDayRoutes(visits, dMap, lodgings, transits);
    expect(routes.bases.map((b) => b.lodging.id)).toEqual(['l_ha', 'l_hb']);
    expect(routes.transitLegs).toHaveLength(1);
    expect(routes.transitLegs[0].polyline).toEqual([
      [55.7, -6.2],
      [45.5, -84.7],
    ]);
    expect(routes.days).toHaveLength(3);

    // Day 1: Ardbeg (11:00) -> Hotel A (15:00) -> Pub (19:00) -> Hotel A (return)
    expect(routes.days[0].polyline).toEqual([
      [55.6406, -6.1084],
      [55.7, -6.2],
      [55.71, -6.21],
      [55.7, -6.2],
    ]);

    // Day 2: Hotel A -> Bowmore -> Hotel A (clean loop)
    expect(routes.days[1].polyline).toEqual([
      [55.7, -6.2],
      [55.7558, -6.2872],
      [55.7, -6.2],
    ]);

    // Day 3 transfer: Hotel A -> Hotel B
    expect(routes.days[2].polyline).toEqual([
      [55.7, -6.2],
      [45.5, -84.7],
    ]);
  });
});
