import { describe, expect, it } from 'vitest';
import {
  extractExifDateAndTime,
  formatExifTimestamp,
  matchPhotoToTripEntities,
} from './exif';
import type { Lodging } from './logistics';
import type { Destination, Spot, Visit } from './places';

const DEST_ISLAY: Destination = {
  id: 'd-islay',
  name: 'Islay',
  latitude: 55.6408,
  longitude: -6.1095,
  radius_m: 15_000,
  notes: '',
};

const SPOT_ARDBEG: Spot = {
  id: 's-ardbeg',
  destination: 'd-islay',
  name: 'Ardbeg Distillery',
  category: 'activity',
  stance: 'recommended',
  recommended_by: '',
  url: '',
  address: '',
  latitude: 55.6406,
  longitude: -6.1086,
  radius_m: 400,
  estimated_cost: null,
  estimated_cost_currency: null,
  estimated_cost_unit: null,
  attributes: {},
  notes: '',
};

const SPOT_LAGAVULIN: Spot = {
  ...SPOT_ARDBEG,
  id: 's-lagavulin',
  name: 'Lagavulin Distillery',
  latitude: 55.6356,
  longitude: -6.1262,
  radius_m: 300,
};

const LODGING_HOTEL: Lodging = {
  id: 'l-1',
  trip: 't-1',
  destination: 'd-islay',
  spot: null,
  name: 'Port Ellen Inn',
  kind: 'hotel',
  status: 'booked',
  check_in: '2026-09-22',
  check_out: '2026-09-25',
  check_in_time: '15:00',
  check_out_time: '11:00',
  address: '',
  latitude: 55.6295,
  longitude: -6.1895,
  confirmation_number: '',
  url: '',
  estimated_cost: null,
  currency: 'USD',
  attributes: {},
  notes: '',
};

const VISITS: Visit[] = [
  {
    id: 'v-day1',
    trip: 't-1',
    spot: 's-ardbeg',
    status: 'visited',
    date: '2026-09-22',
    time: '11:00',
    sort_order: 1,
    verdict: null,
    notes: '',
  },
  {
    id: 'v-day2',
    trip: 't-1',
    spot: 's-ardbeg',
    status: 'planned',
    date: '2026-09-23',
    time: '14:00',
    sort_order: 1,
    verdict: null,
    notes: '',
  },
];

describe('EXIF timestamp helpers', () => {
  it('extracts date/time and formats friendly timestamp labels', () => {
    expect(extractExifDateAndTime('2026-09-23T14:14:00')).toEqual({
      date: '2026-09-23',
      time: '14:14',
    });
    expect(formatExifTimestamp('2026-09-23T14:14:00')).toBe('Sep 23, 2:14 PM');
    expect(formatExifTimestamp('2026-09-23T00:05:00')).toBe('Sep 23, 12:05 AM');
    expect(formatExifTimestamp('2026-09-23')).toBe('Sep 23');
    expect(formatExifTimestamp(null)).toBeNull();
  });
});

describe('matchPhotoToTripEntities', () => {
  it('matches a geotagged photo to the same-day Visit inside its Geo-Zone', () => {
    const res = matchPhotoToTripEntities({
      latitude: 55.6407,
      longitude: -6.1088,
      takenAt: '2026-09-23T14:14:00',
      tripDestinationIds: ['d-islay'],
      visits: VISITS,
      spots: [SPOT_ARDBEG, SPOT_LAGAVULIN],
      lodgings: [LODGING_HOTEL],
      destinations: [DEST_ISLAY],
    });

    expect(res.outsideAllSpots).toBe(false);
    expect(res.bestMatch).toMatchObject({
      kind: 'visit',
      visitId: 'v-day2',
      spotId: 's-ardbeg',
      label: 'Ardbeg Distillery',
      dateMatches: true,
    });
  });

  it('matches a Lodging stay when taken at the hotel', () => {
    const res = matchPhotoToTripEntities({
      latitude: 55.6296,
      longitude: -6.1894,
      takenAt: '2026-09-23T20:00:00',
      tripDestinationIds: ['d-islay'],
      visits: VISITS,
      spots: [SPOT_ARDBEG, SPOT_LAGAVULIN],
      lodgings: [LODGING_HOTEL],
      destinations: [DEST_ISLAY],
    });

    expect(res.outsideAllSpots).toBe(false);
    expect(res.bestMatch).toMatchObject({
      kind: 'lodging',
      lodgingId: 'l-1',
      label: 'Port Ellen Inn',
      dateMatches: true,
    });
  });

  it('flags outsideAllSpots when inside a Destination zone but outside all Spot/Lodging zones', () => {
    // 4km away from Ardbeg & Port Ellen, still inside Islay 15km zone
    const res = matchPhotoToTripEntities({
      latitude: 55.675,
      longitude: -6.11,
      takenAt: '2026-09-23T16:30:00',
      tripDestinationIds: ['d-islay'],
      visits: VISITS,
      spots: [SPOT_ARDBEG, SPOT_LAGAVULIN],
      lodgings: [LODGING_HOTEL],
      destinations: [DEST_ISLAY],
    });

    expect(res.outsideAllSpots).toBe(true);
    expect(res.bestMatch?.kind).toBe('destination');
    expect(res.nearestDestinationId).toBe('d-islay');
  });

  it('returns empty match cleanly when GPS is absent', () => {
    const res = matchPhotoToTripEntities({
      latitude: null,
      longitude: null,
      tripDestinationIds: ['d-islay'],
      visits: VISITS,
      spots: [SPOT_ARDBEG],
      lodgings: [LODGING_HOTEL],
      destinations: [DEST_ISLAY],
    });

    expect(res.bestMatch).toBeNull();
    expect(res.outsideAllSpots).toBe(false);
  });
});
