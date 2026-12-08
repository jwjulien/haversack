import { describe, expect, it } from 'vitest';
import {
  categorizeDestinationSpots,
  destinationHref,
  parseCoordinatePair,
  spotHref,
  suggestAttributeKeys,
  validateCoordinates,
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
});
