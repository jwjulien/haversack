import { describe, expect, it } from 'vitest';
import {
  categorizeDestinations,
  computeDestinationLastVisited,
  destinationHref,
  normalizePlaceTags,
  parseCoordinatePair,
  resolveVisitCoordinates,
  searchDestinationsForTrip,
  sortDestinations,
  suggestAttributeKeys,
  validateCoordinates,
  type Destination,
  type Visit,
} from './places';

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

  it('suggests attribute keys prioritizing the same place category', () => {
    const places: Destination[] = [
      makePlace({
        id: 'p1',
        name: 'Site 64W',
        category: 'lodging',
        attributes: { Hammocks: 'No', Shade: 'Low' },
      }),
      makePlace({
        id: 'p2',
        name: 'Site 12',
        category: 'lodging',
        attributes: { Shade: 'Full', Site: '12' },
      }),
      makePlace({
        id: 'p3',
        name: 'Ardbeg',
        category: 'activity',
        attributes: { Booking: 'Required', Reservations: 'Online' },
      }),
    ];

    const keysForLodging = suggestAttributeKeys(places, 'lodging');
    expect(keysForLodging.slice(0, 3)).toEqual(['Shade', 'Hammocks', 'Site']);
    expect(keysForLodging.slice(3)).toEqual(['Booking', 'Reservations']);
  });

  it('categorizes places into favorites, untried, done_once, and warnings', () => {
    const places: Destination[] = [
      makePlace({ id: 'p_fav', name: 'Ardbeg Distillery' }),
      makePlace({ id: 'p_once', name: 'Edinburgh Castle' }),
      makePlace({ id: 'p_untried', name: 'Lagavulin' }),
      makePlace({ id: 'p_avoid', name: 'Tourist Trap', stance: 'avoid' }),
      makePlace({ id: 'p_skip', name: 'Overpriced Tour' }),
    ];

    const visits: Visit[] = [
      {
        id: 'v1',
        trip: 't_old',
        destination: 'p_fav',
        status: 'visited',
        date: '2024-09-23',
        time: null,
        sort_order: 1,
        verdict: 'repeat',
        notes: 'Loved it',
      },
      {
        id: 'v2',
        trip: 't_old',
        destination: 'p_once',
        status: 'visited',
        date: '2024-09-20',
        time: null,
        sort_order: 2,
        verdict: 'once',
        notes: 'Glad we saw it',
      },
      {
        id: 'v3',
        trip: 't_old',
        destination: 'p_skip',
        status: 'visited',
        date: '2024-09-21',
        time: null,
        sort_order: 3,
        verdict: 'skip_next_time',
        notes: 'Too crowded',
      },
    ];

    const grouped = categorizeDestinations(places, visits);
    expect(grouped.favorites.map((x) => x.destination.id)).toEqual(['p_fav']);
    expect(grouped.done_once.map((x) => x.destination.id)).toEqual(['p_once']);
    expect(grouped.untried.map((x) => x.destination.id)).toEqual(['p_untried']);
    expect(grouped.warnings.map((x) => x.destination.id)).toEqual(['p_skip', 'p_avoid']);
  });

  it('builds encoded in-app links for destinations and normalizes place tags', () => {
    expect(destinationHref('dest_1')).toBe('/destinations/dest_1');
    expect(destinationHref('dest/with spaces')).toBe('/destinations/dest%2Fwith%20spaces');
    expect(normalizePlaceTags([' Florida Keys ', 'florida keys', '', 'Snorkeling'])).toEqual([
      'Florida Keys',
      'Snorkeling',
    ]);
  });

  it('resolves visit coordinates preferring Visit pin overrides over Place coordinates', () => {
    const campground = makePlace({
      id: 'd_burt',
      name: 'Burt Lake State Park',
      category: 'lodging',
      latitude: 45.4744,
      longitude: -84.6669,
    });
    const unpinnedPlace = makePlace({ id: 'd_unpinned', name: 'No Pin Place' });

    const visitWithOverride: Visit = {
      id: 'v1',
      trip: 't1',
      destination: 'd_burt',
      status: 'visited',
      date: '2026-07-24',
      time: null,
      sort_order: 1,
      latitude: 45.4751,
      longitude: -84.6682,
      radius_m: 150,
      verdict: 'repeat',
      notes: 'Site 64W',
    };
    const visitWithoutOverride: Visit = {
      id: 'v2',
      trip: 't1',
      destination: 'd_burt',
      status: 'planned',
      date: '2026-07-25',
      time: null,
      sort_order: 2,
      verdict: null,
      notes: '',
    };

    expect(resolveVisitCoordinates(visitWithOverride, campground)).toEqual({
      latitude: 45.4751,
      longitude: -84.6682,
      radius_m: 150,
      isOverride: true,
    });
    expect(resolveVisitCoordinates(visitWithoutOverride, campground)).toEqual({
      latitude: 45.4744,
      longitude: -84.6669,
      radius_m: null,
      isOverride: false,
    });
    expect(resolveVisitCoordinates(visitWithoutOverride, unpinnedPlace)).toBeNull();
  });

  it('computes last visited dates per destination from visited visits and done/active trips', () => {
    const destinations: Destination[] = [
      makePlace({ id: 'd_unvisited', name: 'Iceland' }),
      makePlace({ id: 'd_planned', name: 'Japan' }),
      makePlace({ id: 'd_trip_only', name: 'Islay' }),
      makePlace({ id: 'd_visit_newer', name: 'Burt Lake' }),
      makePlace({ id: 'd_undated_done', name: 'Key West' }),
    ];
    const trips = [
      { id: 't_plan', start: '2027-05-01', end: '2027-05-10', status: 'planning' },
      { id: 't_islay_old', start: '2022-09-01', end: '2022-09-05', status: 'done' },
      { id: 't_islay_new', start: '2024-09-19', end: '2024-09-26', status: 'done' },
      { id: 't_bl_old', start: '2023-07-01', end: '2023-07-04', status: 'done' },
      { id: 't_kw', start: null, end: null, status: 'done' },
    ];
    const visits: Visit[] = [
      {
        id: 'v_planned',
        trip: 't_plan',
        destination: 'd_planned',
        status: 'planned',
        date: '2027-05-02',
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      {
        id: 'v_islay_1',
        trip: 't_islay_old',
        destination: 'd_trip_only',
        status: 'visited',
        date: null,
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      {
        id: 'v_islay_2',
        trip: 't_islay_new',
        destination: 'd_trip_only',
        status: 'visited',
        date: null,
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      {
        id: 'v_bl_old',
        trip: 't_bl_old',
        destination: 'd_visit_newer',
        status: 'visited',
        date: null,
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      {
        id: 'v_bl_recent',
        trip: 't_bl_old',
        destination: 'd_visit_newer',
        status: 'visited',
        date: '2026-07-10',
        time: null,
        sort_order: 2,
        verdict: 'repeat',
        notes: '',
      },
      {
        id: 'v_kw',
        trip: 't_kw',
        destination: 'd_undated_done',
        status: 'visited',
        date: null,
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
    ];

    const lastVisited = computeDestinationLastVisited(destinations, visits, trips);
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
      endDate: null,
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
      'd_visit_newer', // 2026-07-10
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

  it('searches flat places by name, tags, and address for 1-click trip quick-add', () => {
    const dests: Destination[] = [
      makePlace({ id: 'd_ardbeg', name: 'Ardbeg Distillery', tags: ['Islay', 'Whisky'] }),
      makePlace({ id: 'd_talisker', name: 'Talisker Distillery', tags: ['Isle of Skye'] }),
      makePlace({ id: 'd_theater', name: 'Theater of the Sea', tags: ['Islamorada'] }),
    ];

    const res = searchDestinationsForTrip('distillery', dests, new Set(['d_ardbeg']));
    expect(res.matches.map((r) => r.destination.id)).toEqual(['d_talisker', 'd_ardbeg']);
    expect(res.matches[0].alreadyOnTrip).toBe(false);
    expect(res.matches[1].alreadyOnTrip).toBe(true);
    expect(res.exactMatchExists).toBe(false);

    const tagSearch = searchDestinationsForTrip('islamorada', dests, new Set());
    expect(tagSearch.matches.map((r) => r.destination.id)).toEqual(['d_theater']);

    const exactSearch = searchDestinationsForTrip('Theater of the Sea', dests, new Set());
    expect(exactSearch.exactMatchExists).toBe(true);
  });
});
