import { describe, expect, it } from 'vitest';
import {
  buildDestinationMapPins,
  buildDestinationSpotPins,
  buildTripDayRoutes,
  buildTripRouteStops,
  resolveSpotCoordinates,
} from './map';
import type { Destination, Spot, Visit } from './places';

function makeSpot(overrides: Partial<Spot> & Pick<Spot, 'id' | 'name' | 'destination'>): Spot {
  return {
    category: 'activity',
    stance: 'recommended',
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
    { id: 'd_islay', name: 'Islay', latitude: 55.7558, longitude: -6.2872, notes: '' },
    { id: 'd_burt', name: 'Burt Lake', latitude: 45.4744, longitude: -84.6669, notes: '' },
    { id: 'd_unpinned', name: 'Mystery Park', latitude: null, longitude: null, notes: '' },
  ];

  const spots: Spot[] = [
    makeSpot({
      id: 's_ardbeg',
      name: 'Ardbeg Distillery',
      destination: 'd_islay',
      latitude: 55.6406,
      longitude: -6.1084,
    }),
    makeSpot({
      id: 's_bowmore',
      name: 'Bowmore Town',
      destination: 'd_islay',
      // inherits Islay coords
    }),
    makeSpot({
      id: 's_secret',
      name: 'Secret Trail',
      destination: 'd_unpinned',
    }),
  ];

  const destsById = new Map(destinations.map((d) => [d.id, d]));
  const spotsById = new Map(spots.map((s) => [s.id, s]));

  it('resolves spot coordinates with fallback to parent destination', () => {
    expect(resolveSpotCoordinates(spots[0], destsById)).toEqual({
      latitude: 55.6406,
      longitude: -6.1084,
      inheritedFromDestination: false,
    });
    expect(resolveSpotCoordinates(spots[1], destsById)).toEqual({
      latitude: 55.7558,
      longitude: -6.2872,
      inheritedFromDestination: true,
    });
    expect(resolveSpotCoordinates(spots[2], destsById)).toBeNull();
  });

  it('orders trip route stops chronologically, excludes skipped visits, and separates unmapped visits', () => {
    const visits: Visit[] = [
      {
        id: 'v2',
        trip: 't1',
        spot: 's_bowmore',
        status: 'planned',
        date: '2026-09-24',
        end_date: null,
        time: null,
        sort_order: 2,
        verdict: null,
        notes: '',
      },
      {
        id: 'v1',
        trip: 't1',
        spot: 's_ardbeg',
        status: 'visited',
        date: '2026-09-23',
        end_date: null,
        time: null,
        sort_order: 1,
        verdict: 'repeat',
        notes: '',
      },
      {
        id: 'v_skip',
        trip: 't1',
        spot: 's_ardbeg',
        status: 'skipped',
        date: '2026-09-25',
        end_date: null,
        time: null,
        sort_order: 3,
        verdict: null,
        notes: '',
      },
      {
        id: 'v_unmapped',
        trip: 't1',
        spot: 's_secret',
        status: 'planned',
        date: '2026-09-26',
        end_date: null,
        time: null,
        sort_order: 4,
        verdict: null,
        notes: '',
      },
    ];

    const projection = buildTripRouteStops(visits, spotsById, destsById);
    expect(projection.mappedStops.map((s) => `${s.stopNumber}:${s.spot.id}`)).toEqual([
      '1:s_ardbeg',
      '2:s_bowmore',
    ]);
    expect(projection.mappedStops[1].inheritedFromDestination).toBe(true);
    expect(projection.unmappedVisits.map((v) => v.id)).toEqual(['v_unmapped']);
  });

  it('builds global destination pins distinguishing visited vs wishlist and filters distinct spot pins', () => {
    const pins = buildDestinationMapPins(destinations, spots, [
      {
        id: 't_done',
        name: '2024 Scotland',
        start: '2024-09-20',
        end: '2024-09-28',
        status: 'done',
        destinations: ['d_islay'],
      },
      {
        id: 't_plan',
        name: '2027 Burt Lake',
        start: '2027-07-10',
        end: '2027-07-14',
        status: 'planning',
        destinations: ['d_burt'],
      },
    ]);

    expect(pins).toHaveLength(2);
    expect(pins[0]).toMatchObject({
      destination: { id: 'd_islay' },
      spotCount: 2,
      isVisited: true,
    });
    expect(pins[1]).toMatchObject({
      destination: { id: 'd_burt' },
      spotCount: 0,
      isVisited: false,
    });

    const spotPins = buildDestinationSpotPins('d_islay', spots);
    expect(spotPins.map((p) => p.spot.id)).toEqual(['s_ardbeg']);
  });

  it('builds per-day home-base loops, respects check-in time, and handles transfer days', () => {
    const extraSpots: Spot[] = [
      ...spots,
      makeSpot({
        id: 's_hotel_a',
        name: 'Hotel A',
        destination: 'd_islay',
        category: 'lodging',
        latitude: 55.7,
        longitude: -6.2,
      }),
      makeSpot({
        id: 's_hotel_b',
        name: 'Hotel B',
        destination: 'd_burt',
        category: 'lodging',
        latitude: 45.5,
        longitude: -84.7,
      }),
      makeSpot({
        id: 's_pub',
        name: 'Evening Pub',
        destination: 'd_islay',
        latitude: 55.71,
        longitude: -6.21,
      }),
    ];
    const sMap = new Map(extraSpots.map((s) => [s.id, s]));

    const visits: Visit[] = [
      // Stay at Hotel A from Sep 20 to Sep 22 (check-in at 15:00)
      {
        id: 'v_ha',
        trip: 't1',
        spot: 's_hotel_a',
        status: 'visited',
        date: '2026-09-20',
        end_date: '2026-09-22',
        time: '15:00',
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      // Day 1 morning stop BEFORE check-in (11:00)
      {
        id: 'v_d1_am',
        trip: 't1',
        spot: 's_ardbeg',
        status: 'visited',
        date: '2026-09-20',
        end_date: null,
        time: '11:00',
        sort_order: 2,
        verdict: null,
        notes: '',
      },
      // Day 1 evening stop AFTER check-in (19:00)
      {
        id: 'v_d1_pm',
        trip: 't1',
        spot: 's_pub',
        status: 'visited',
        date: '2026-09-20',
        end_date: null,
        time: '19:00',
        sort_order: 3,
        verdict: null,
        notes: '',
      },
      // Day 2 stay-in-place stop
      {
        id: 'v_d2',
        trip: 't1',
        spot: 's_bowmore',
        status: 'visited',
        date: '2026-09-21',
        end_date: null,
        time: '10:00',
        sort_order: 4,
        verdict: null,
        notes: '',
      },
      // Day 3 transfer to Hotel B (Sep 22 to Sep 24, no time -> check-in first)
      {
        id: 'v_hb',
        trip: 't1',
        spot: 's_hotel_b',
        status: 'planned',
        date: '2026-09-22',
        end_date: '2026-09-24',
        time: null,
        sort_order: 5,
        verdict: null,
        notes: '',
      },
    ];

    const routes = buildTripDayRoutes(visits, sMap, destsById);
    expect(routes.bases.map((b) => b.spot.id)).toEqual(['s_hotel_a', 's_hotel_b']);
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
