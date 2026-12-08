import { describe, expect, it } from 'vitest';
import {
  categorizeDestinationSpots,
  computeDestinationLastVisited,
  destinationHref,
  parseCoordinatePair,
  sortDestinations,
  spotHref,
  suggestAttributeKeys,
  validateCoordinates,
  type Destination,
  type Spot,
  type Visit,
} from './places';

function makeSpot(overrides: Partial<Spot> & Pick<Spot, 'id' | 'name'>): Spot {
  return {
    destination: 'dest_1',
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

describe('places helpers (coordinates, attributes, visit history)', () => {
  it('validates coordinate pairs and parses pasted lat, lng strings', () => {
    expect(validateCoordinates(null, null)).toBeNull();
    expect(validateCoordinates(45.4744, -84.6669)).toBeNull();
    expect(validateCoordinates(45.4744, null)).toMatch(/both/i);
    expect(validateCoordinates(95, -84)).toMatch(/-90 and 90/i);
    expect(validateCoordinates(45, 200)).toMatch(/-180 and 180/i);

    expect(parseCoordinatePair('45.4744, -84.6669')).toEqual({
      latitude: 45.4744,
      longitude: -84.6669,
    });
    expect(parseCoordinatePair('not coords')).toBeNull();
  });

  it('suggests attribute keys prioritizing the same spot category', () => {
    const spots: Spot[] = [
      makeSpot({
        id: 's1',
        name: 'Site 64W',
        category: 'lodging',
        attributes: { Hammocks: 'No', Shade: 'Low' },
      }),
      makeSpot({
        id: 's2',
        name: 'Site 12',
        category: 'lodging',
        attributes: { Shade: 'Full', Site: '12' },
      }),
      makeSpot({
        id: 's3',
        name: 'Ardbeg',
        category: 'activity',
        attributes: { Booking: 'Required', Reservations: 'Online' },
      }),
    ];

    const keysForLodging = suggestAttributeKeys(spots, 'lodging');
    expect(keysForLodging.slice(0, 3)).toEqual(['Shade', 'Hammocks', 'Site']);
    expect(keysForLodging.slice(3)).toEqual(['Booking', 'Reservations']);
  });

  it('categorizes destination spots into favorites, untried, done_once, and warnings', () => {
    const spots: Spot[] = [
      makeSpot({ id: 's_fav', name: 'Ardbeg Distillery' }),
      makeSpot({ id: 's_once', name: 'Edinburgh Castle' }),
      makeSpot({ id: 's_untried', name: 'Lagavulin' }),
      makeSpot({ id: 's_avoid', name: 'Tourist Trap', stance: 'avoid' }),
      makeSpot({ id: 's_skip', name: 'Overpriced Tour' }),
    ];

    const visits: Visit[] = [
      {
        id: 'v1',
        trip: 't_old',
        spot: 's_fav',
        status: 'visited',
        date: '2024-09-23',
        end_date: null,
        time: null,
        sort_order: 1,
        verdict: 'repeat',
        notes: 'Loved it',
      },
      {
        id: 'v2',
        trip: 't_old',
        spot: 's_once',
        status: 'visited',
        date: '2024-09-20',
        end_date: null,
        time: null,
        sort_order: 2,
        verdict: 'once',
        notes: 'Glad we saw it',
      },
      {
        id: 'v3',
        trip: 't_old',
        spot: 's_skip',
        status: 'visited',
        date: '2024-09-21',
        end_date: null,
        time: null,
        sort_order: 3,
        verdict: 'skip_next_time',
        notes: 'Too crowded',
      },
    ];

    const grouped = categorizeDestinationSpots(spots, visits);
    expect(grouped.favorites.map((x) => x.spot.id)).toEqual(['s_fav']);
    expect(grouped.done_once.map((x) => x.spot.id)).toEqual(['s_once']);
    expect(grouped.untried.map((x) => x.spot.id)).toEqual(['s_untried']);
    expect(grouped.warnings.map((x) => x.spot.id)).toEqual(['s_skip', 's_avoid']);
  });

  it('builds encoded in-app links for destinations and deep-linked spots', () => {
    expect(destinationHref('dest_1')).toBe('/destinations/dest_1');
    expect(destinationHref('dest/with spaces')).toBe('/destinations/dest%2Fwith%20spaces');
    expect(spotHref('dest_1', 'spot_42')).toBe('/destinations/dest_1?spot=spot_42');
    expect(spotHref('dest 1', 'spot&42')).toBe('/destinations/dest%201?spot=spot%2642');
  });

  it('computes last visited dates per destination from visited visits and done/active trips', () => {
    const destinations: Destination[] = [
      { id: 'd_unvisited', name: 'Iceland', latitude: null, longitude: null, notes: '' },
      { id: 'd_planned', name: 'Japan', latitude: null, longitude: null, notes: '' },
      { id: 'd_trip_only', name: 'Islay', latitude: null, longitude: null, notes: '' },
      { id: 'd_visit_newer', name: 'Burt Lake', latitude: null, longitude: null, notes: '' },
      { id: 'd_undated_done', name: 'Key West', latitude: null, longitude: null, notes: '' },
    ];
    const spots: Spot[] = [
      makeSpot({ id: 's_jp', destination: 'd_planned', name: 'Shibuya' }),
      makeSpot({ id: 's_bl', destination: 'd_visit_newer', name: 'Site 64W' }),
    ];
    const trips = [
      { id: 't_plan', start: '2027-05-01', end: '2027-05-10', status: 'planning', destinations: ['d_planned'] },
      { id: 't_islay_old', start: '2022-09-01', end: '2022-09-05', status: 'done', destinations: ['d_trip_only'] },
      { id: 't_islay_new', start: '2024-09-19', end: '2024-09-26', status: 'done', destinations: ['d_trip_only'] },
      { id: 't_bl_old', start: '2023-07-01', end: '2023-07-04', status: 'done', destinations: ['d_visit_newer'] },
      { id: 't_kw', start: null, end: null, status: 'done', destinations: ['d_undated_done'] },
    ];
    const visits: Visit[] = [
      {
        id: 'v_planned',
        trip: 't_plan',
        spot: 's_jp',
        status: 'planned',
        date: '2027-05-02',
        end_date: null,
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      {
        id: 'v_bl_recent',
        trip: 't_bl_old',
        spot: 's_bl',
        status: 'visited',
        date: '2026-07-10',
        end_date: '2026-07-14',
        time: null,
        sort_order: 1,
        verdict: 'repeat',
        notes: '',
      },
    ];

    const lastVisited = computeDestinationLastVisited(destinations, spots, visits, trips);
    expect(lastVisited.get('d_unvisited')).toEqual({
      visited: false,
      startDate: null,
      endDate: null,
      firstStartDate: null,
      firstEndDate: null,
    });
    expect(lastVisited.get('d_planned')).toEqual({
      visited: false,
      startDate: null,
      endDate: null,
      firstStartDate: null,
      firstEndDate: null,
    });
    expect(lastVisited.get('d_trip_only')).toEqual({
      visited: true,
      startDate: '2024-09-19',
      endDate: '2024-09-26',
      firstStartDate: '2022-09-01',
      firstEndDate: '2022-09-05',
    });
    expect(lastVisited.get('d_visit_newer')).toEqual({
      visited: true,
      startDate: '2026-07-10',
      endDate: '2026-07-14',
      firstStartDate: '2023-07-01',
      firstEndDate: '2023-07-04',
    });
    expect(lastVisited.get('d_undated_done')).toEqual({
      visited: true,
      startDate: null,
      endDate: null,
      firstStartDate: null,
      firstEndDate: null,
    });

    expect(sortDestinations(destinations, lastVisited, 'name').map((d) => d.id)).toEqual([
      'd_visit_newer', // Burt Lake
      'd_unvisited', // Iceland
      'd_trip_only', // Islay
      'd_planned', // Japan
      'd_undated_done', // Key West
    ]);
    expect(sortDestinations(destinations, lastVisited, 'last_visited').map((d) => d.id)).toEqual([
      'd_visit_newer', // 2026-07-14
      'd_trip_only', // 2024-09-26
      'd_undated_done', // undated visited
      'd_unvisited', // Iceland (not visited)
      'd_planned', // Japan (not visited)
    ]);
    expect(sortDestinations(destinations, lastVisited, 'first_visited').map((d) => d.id)).toEqual([
      'd_trip_only', // 2022-09-01
      'd_visit_newer', // 2023-07-01
      'd_undated_done', // undated visited
      'd_unvisited', // Iceland (not visited)
      'd_planned', // Japan (not visited)
    ]);
  });
});
