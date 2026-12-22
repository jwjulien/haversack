import { describe, expect, it } from 'vitest';
import {
  extractExifDateAndTime,
  formatExifTimestamp,
  matchPhotoToTripEntities,
} from './exif';
import type { Lodging } from './logistics';
import type { Destination, Visit } from './places';

const PLACE_ISLAY: Destination = {
  id: 'd-islay',
  name: 'Islay',
  category: 'area',
  stance: 'recommended',
  tags: [],
  recommended_by: '',
  url: '',
  address: '',
  latitude: 55.6408,
  longitude: -6.1095,
  radius_m: 15_000,
  estimated_cost: null,
  estimated_cost_currency: null,
  estimated_cost_unit: null,
  attributes: {},
  notes: '',
};

const PLACE_ARDBEG: Destination = {
  id: 'd-ardbeg',
  name: 'Ardbeg Distillery',
  category: 'activity',
  stance: 'recommended',
  tags: ['Islay'],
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

const PLACE_LAGAVULIN: Destination = {
  ...PLACE_ARDBEG,
  id: 'd-lagavulin',
  name: 'Lagavulin Distillery',
  latitude: 55.6356,
  longitude: -6.1262,
  radius_m: 300,
};

const LODGING_HOTEL: Lodging = {
  id: 'l-1',
  trip: 't-1',
  destination: 'd-islay',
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
    destination: 'd-ardbeg',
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
    destination: 'd-ardbeg',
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
      visits: VISITS,
      lodgings: [LODGING_HOTEL],
      destinations: [PLACE_ISLAY, PLACE_ARDBEG, PLACE_LAGAVULIN],
    });

    expect(res.outsideAllPlaces).toBe(false);
    expect(res.bestMatch).toMatchObject({
      kind: 'visit',
      visitId: 'v-day2',
      destinationId: 'd-ardbeg',
      label: 'Ardbeg Distillery',
      dateMatches: true,
    });
  });

  it('matches a geotagged photo against a Visit pin override (e.g. specific campsite pin)', () => {
    const campVisit: Visit = {
      id: 'v-camp-site',
      trip: 't-1',
      destination: 'd-islay',
      status: 'visited',
      date: '2026-09-24',
      time: null,
      sort_order: 1,
      latitude: 55.68,
      longitude: -6.15,
      radius_m: 150,
      verdict: 'repeat',
      notes: 'Site 64W',
    };
    const res = matchPhotoToTripEntities({
      latitude: 55.6802,
      longitude: -6.1501,
      takenAt: '2026-09-24T18:00:00',
      visits: [...VISITS, campVisit],
      lodgings: [LODGING_HOTEL],
      destinations: [PLACE_ISLAY, PLACE_ARDBEG, PLACE_LAGAVULIN],
    });

    expect(res.outsideAllPlaces).toBe(false);
    expect(res.bestMatch).toMatchObject({
      kind: 'visit',
      visitId: 'v-camp-site',
      destinationId: 'd-islay',
      effectiveRadiusM: 150,
      dateMatches: true,
    });
  });

  it('matches a Lodging stay when taken at the hotel', () => {
    const res = matchPhotoToTripEntities({
      latitude: 55.6296,
      longitude: -6.1894,
      takenAt: '2026-09-23T20:00:00',
      visits: VISITS,
      lodgings: [LODGING_HOTEL],
      destinations: [PLACE_ISLAY, PLACE_ARDBEG, PLACE_LAGAVULIN],
    });

    expect(res.outsideAllPlaces).toBe(false);
    expect(res.bestMatch).toMatchObject({
      kind: 'lodging',
      lodgingId: 'l-1',
      label: 'Port Ellen Inn',
      dateMatches: true,
    });
  });

  it('flags outsideAllPlaces when inside a broad area Place but outside all narrow Place/Lodging zones', () => {
    // 4km away from Ardbeg & Port Ellen, still inside Islay 15km area zone
    const res = matchPhotoToTripEntities({
      latitude: 55.675,
      longitude: -6.11,
      takenAt: '2026-09-23T16:30:00',
      visits: VISITS,
      lodgings: [LODGING_HOTEL],
      destinations: [PLACE_ISLAY, PLACE_ARDBEG, PLACE_LAGAVULIN],
    });

    expect(res.outsideAllPlaces).toBe(true);
    expect(res.bestMatch?.kind).toBe('destination');
    expect(res.nearestDestinationId).toBe('d-islay');
  });

  it('returns empty match cleanly when GPS is absent', () => {
    const res = matchPhotoToTripEntities({
      latitude: null,
      longitude: null,
      visits: VISITS,
      lodgings: [LODGING_HOTEL],
      destinations: [PLACE_ISLAY, PLACE_ARDBEG],
    });

    expect(res.bestMatch).toBeNull();
    expect(res.outsideAllPlaces).toBe(false);
  });
});
