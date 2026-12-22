import { describe, expect, it } from 'vitest';
import {
  annotateDiscoveredPlaces,
  buildHouseholdTasteProfile,
  buildTripRoutePolyline,
  discoveredPlaceToDraft,
  distanceToPolylineMeters,
  findSavedPlacesAlongRoute,
  findSavedPlacesNearby,
  formatDiscoveryDistance,
  mergeCorridorDiscoveredPlaces,
  milesToMeters,
  rankAnnotatedPlacesByTaste,
  resolveTripDiscoveryAnchors,
  sampleRouteCorridorPoints,
  type DiscoveredPlace,
} from './discovery';
import type { Lodging } from './logistics';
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

function makeDiscovered(
  overrides: Partial<DiscoveredPlace> & Pick<DiscoveredPlace, 'externalId' | 'name'>,
): DiscoveredPlace {
  return {
    source: 'wikipedia',
    lens: 'notable',
    category: 'activity',
    latitude: 24.9243,
    longitude: -80.6278,
    summary: 'Interesting landmark in the Florida Keys.',
    address: '',
    url: 'https://en.wikipedia.org/wiki/Example',
    wikipediaUrl: 'https://en.wikipedia.org/wiki/Example',
    thumbnailUrl: null,
    tags: ['Islamorada'],
    distanceM: 1200,
    ...overrides,
  };
}

describe('discovery engine', () => {
  const anchor = { latitude: 24.9243, longitude: -80.6278 }; // Islamorada

  it('finds saved places nearby, sorts by distance, and respects exclude & onlyUnvisited filters', () => {
    const places: Destination[] = [
      makePlace({ id: 'd_on_trip', name: 'Already Planned', latitude: 24.925, longitude: -80.628 }),
      makePlace({ id: 'd_visited', name: 'Robbies Marina', latitude: 24.915, longitude: -80.642 }),
      makePlace({ id: 'd_avoid', name: 'Skip Trap', stance: 'avoid', latitude: 24.926, longitude: -80.629 }),
      makePlace({ id: 'd_fresh_near', name: 'History of Diving Museum', latitude: 24.935, longitude: -80.618 }),
      makePlace({ id: 'd_fresh_mid', name: 'Windley Key Quarry', latitude: 24.950, longitude: -80.598 }),
      makePlace({ id: 'd_far', name: 'Key West', latitude: 24.555, longitude: -81.780 }),
    ];
    const visits: Visit[] = [
      {
        id: 'v1',
        trip: 't_old',
        destination: 'd_visited',
        status: 'visited',
        date: '2024-03-01',
        time: null,
        sort_order: 1,
        verdict: 'repeat',
        notes: '',
      },
    ];

    const allNearby = findSavedPlacesNearby(anchor, places, visits, {
      radiusM: milesToMeters(15),
      excludeDestinationIds: new Set(['d_on_trip']),
      onlyUnvisited: false,
    });
    expect(allNearby.map((r) => r.destination.id)).toEqual([
      'd_avoid',
      'd_fresh_near',
      'd_visited',
      'd_fresh_mid',
    ]);

    const unvisitedOnly = findSavedPlacesNearby(anchor, places, visits, {
      radiusM: milesToMeters(15),
      excludeDestinationIds: new Set(['d_on_trip']),
      onlyUnvisited: true,
    });
    expect(unvisitedOnly.map((r) => r.destination.id)).toEqual(['d_fresh_near', 'd_fresh_mid']);
  });

  it('annotates discovered places against saved library by exact name or 75m proximity', () => {
    const saved: Destination[] = [
      makePlace({
        id: 'd_diving',
        name: 'History of Diving Museum',
        latitude: 24.935,
        longitude: -80.618,
      }),
      makePlace({
        id: 'd_theater',
        name: 'Theater of the Sea',
        latitude: 24.961,
        longitude: -80.585,
      }),
    ];
    const visits: Visit[] = [
      {
        id: 'v1',
        trip: 't1',
        destination: 'd_theater',
        status: 'visited',
        date: '2025-02-10',
        time: null,
        sort_order: 1,
        verdict: 'repeat',
        notes: '',
      },
    ];

    const candidates: DiscoveredPlace[] = [
      // Exact normalized name match
      makeDiscovered({
        externalId: 'wiki:1',
        name: 'History of Diving Museum',
        latitude: 24.936,
        longitude: -80.619,
      }),
      // Slightly different name within 75m
      makeDiscovered({
        externalId: 'osm:2',
        source: 'osm',
        name: 'Theater of the Sea Marine Park',
        latitude: 24.9612,
        longitude: -80.5851,
      }),
      // Brand new discovery
      makeDiscovered({
        externalId: 'wiki:3',
        name: 'Indian Key Historic State Park',
        latitude: 24.877,
        longitude: -80.677,
      }),
    ];

    const annotated = annotateDiscoveredPlaces(candidates, saved, visits, new Set(['d_diving']));
    expect(annotated[0].existingDestination?.id).toBe('d_diving');
    expect(annotated[0].alreadyOnTrip).toBe(true);
    expect(annotated[1].existingDestination?.id).toBe('d_theater');
    expect(annotated[1].isVisited).toBe(true);
    expect(annotated[1].latestVerdict).toBe('repeat');
    expect(annotated[2].existingDestination).toBeNull();
    expect(annotated[2].alreadyOnTrip).toBe(false);
  });

  it('resolves trip discovery anchors preferring mapped lodgings over visits and deduplicating coords', () => {
    const places: Destination[] = [
      makePlace({ id: 'd1', name: 'Burt Lake State Park', latitude: 45.4744, longitude: -84.6669 }),
      makePlace({ id: 'd2', name: 'Sturgeon River', latitude: 45.41, longitude: -84.61 }),
    ];
    const lodgings: Lodging[] = [
      {
        id: 'l1',
        trip: 't1',
        destination: 'd1',
        name: 'Burt Lake Campground',
        kind: 'campground',
        status: 'booked',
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
      },
      {
        id: 'l_cancel',
        trip: 't1',
        destination: 'd2',
        name: 'Cancelled Stay',
        kind: 'hotel',
        status: 'cancelled',
        check_in: '2026-07-24',
        check_out: '2026-07-25',
        check_in_time: null,
        check_out_time: null,
        address: '',
        url: '',
        confirmation_number: '',
        latitude: 45.42,
        longitude: -84.62,
        estimated_cost: null,
        currency: 'USD',
        notes: '',
      },
    ];
    const visits: Visit[] = [
      {
        id: 'v1',
        trip: 't1',
        destination: 'd1', // same coords as lodging -> deduped
        status: 'planned',
        date: '2026-07-25',
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      {
        id: 'v2',
        trip: 't1',
        destination: 'd2',
        status: 'planned',
        date: '2026-07-26',
        time: null,
        sort_order: 2,
        verdict: null,
        notes: '',
      },
    ];

    const anchors = resolveTripDiscoveryAnchors(lodgings, visits, places);
    expect(anchors.map((a) => `${a.kind}:${a.label}`)).toEqual([
      'lodging:Burt Lake Campground',
      'visit:Sturgeon River',
    ]);
  });

  it('converts discovered places to drafts and formats distances cleanly', () => {
    const draft = discoveredPlaceToDraft(
      makeDiscovered({
        externalId: 'wiki:99',
        name: 'Alligator Reef Light',
        category: 'activity',
        url: 'https://example.org/reef',
        wikipediaUrl: 'https://en.wikipedia.org/wiki/Alligator_Reef_Light',
        tags: ['Islamorada'],
      }),
      { extraTags: ['Florida Keys', 'islamorada'], extraNote: 'Saw from the boat!' },
    );

    expect(draft.tags).toEqual(['Islamorada', 'Florida Keys']);
    expect(draft.notes).toContain('Saw from the boat!');
    expect(draft.notes).toContain('Wikipedia');
    expect(formatDiscoveryDistance(100)).toContain('ft');
    expect(formatDiscoveryDistance(4828)).toBe('3.0 mi');
    expect(formatDiscoveryDistance(24140)).toBe('15 mi');
  });

  it('builds trip route polylines, samples corridor points, and finds places along the route', () => {
    const polyline: Array<[number, number]> = [
      [45.4744, -84.6669], // Burt Lake
      [46.411, -86.6476], // Munising (~180 km NW)
    ];

    const samples = sampleRouteCorridorPoints(polyline, 4);
    expect(samples).toHaveLength(4);
    expect(samples[0]).toEqual({ latitude: 45.4744, longitude: -84.6669 });
    expect(samples[3]).toEqual({ latitude: 46.411, longitude: -86.6476 });

    // Mackinac Bridge sits near the midpoint of that corridor
    const distMackinac = distanceToPolylineMeters(45.8174, -84.7278, polyline);
    expect(distMackinac).toBeLessThan(milesToMeters(35));

    const places: Destination[] = [
      makePlace({ id: 'd_mid', name: 'Midway Stop', latitude: 45.95, longitude: -85.65 }),
      makePlace({ id: 'd_far', name: 'Key West', latitude: 24.555, longitude: -81.78 }),
    ];

    const along = findSavedPlacesAlongRoute(polyline, places, [], {
      corridorWidthM: milesToMeters(15),
      onlyUnvisited: true,
    });
    expect(along.map((x) => x.destination.id)).toEqual(['d_mid']);

    const merged = mergeCorridorDiscoveredPlaces(
      [
        [makeDiscovered({ externalId: 'w1', name: 'Midway Falls', latitude: 45.95, longitude: -85.65 })],
        [
          makeDiscovered({ externalId: 'w2', name: 'Midway Falls', latitude: 45.95, longitude: -85.65 }),
          makeDiscovered({ externalId: 'w3', name: 'Too Far Away', latitude: 40.0, longitude: -80.0 }),
        ],
      ],
      polyline,
      milesToMeters(15),
    );
    expect(merged.map((p) => p.name)).toEqual(['Midway Falls']);

    const built = buildTripRoutePolyline(
      [],
      [
        {
          id: 'v1',
          trip: 't1',
          destination: 'd_mid',
          status: 'planned',
          date: '2026-07-24',
          time: null,
          sort_order: 1,
          verdict: null,
          notes: '',
        },
        {
          id: 'v2',
          trip: 't1',
          destination: 'd_far',
          status: 'planned',
          date: '2026-07-25',
          time: null,
          sort_order: 2,
          verdict: null,
          notes: '',
        },
      ],
      places,
    );
    expect(built).toHaveLength(2);
  });

  it('builds a household taste profile from verdicts and ranks matching discoveries first', () => {
    const saved: Destination[] = [
      makePlace({
        id: 'd_park',
        name: 'Pictured Rocks',
        category: 'park',
        tags: ['waterfall', 'hiking'],
      }),
      makePlace({
        id: 'd_mall',
        name: 'Tourist Outlet Mall',
        category: 'shop',
        stance: 'avoid',
        tags: ['outlet'],
      }),
    ];
    const visits: Visit[] = [
      {
        id: 'v1',
        trip: 't1',
        destination: 'd_park',
        status: 'visited',
        date: '2025-07-01',
        time: null,
        sort_order: 1,
        verdict: 'repeat',
        notes: '',
      },
      {
        id: 'v2',
        trip: 't1',
        destination: 'd_mall',
        status: 'visited',
        date: '2025-07-02',
        time: null,
        sort_order: 2,
        verdict: 'skip_next_time',
        notes: '',
      },
    ];

    const profile = buildHouseholdTasteProfile(saved, visits);
    expect(profile.hasSignal).toBe(true);
    expect(profile.topCategories[0]).toBe('park');
    expect(profile.topTags).toContain('waterfall');
    expect(profile.avoidedTags).toContain('outlet');

    const candidates: DiscoveredPlace[] = [
      makeDiscovered({
        externalId: 'osm:shop1',
        source: 'osm',
        name: 'Big Outlet Center',
        category: 'shop',
        distanceM: 500,
      }),
      makeDiscovered({
        externalId: 'wiki:falls1',
        source: 'wikipedia',
        name: 'Tahquamenon Waterfall Trail',
        category: 'park',
        summary: 'Scenic hiking trail to a large waterfall.',
        distanceM: 4000,
      }),
    ];

    const annotated = annotateDiscoveredPlaces(candidates, saved, visits);
    const ranked = rankAnnotatedPlacesByTaste(annotated, profile);
    expect(ranked[0].place.name).toBe('Tahquamenon Waterfall Trail');
    expect(ranked[0].tasteScore).toBeGreaterThan(ranked[1].tasteScore);
    expect(ranked[0].tasteReasons.some((r) => r.includes('park'))).toBe(true);
  });
});
