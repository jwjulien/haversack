import { describe, expect, it } from 'vitest';
import {
  buildPhotoMapLocations,
  enrichGalleryPhotos,
  filterGalleryPhotos,
  getGalleryYears,
  groupPhotosByMonth,
  groupPhotosByTrip,
} from './gallery';
import type { Destination, Spot, Visit } from './places';
import type { TripPhoto } from './timeline';

const destinations: Destination[] = [
  { id: 'd1', name: 'Edinburgh', latitude: 55.9533, longitude: -3.1883, notes: '' },
  { id: 'd2', name: 'Au Sable Camping', latitude: 44.4681, longitude: -83.5879, notes: '' },
  { id: 'd3', name: 'No Coords Park', latitude: null, longitude: null, notes: '' },
];

const spots: Spot[] = [
  {
    id: 's1',
    destination: 'd1',
    name: 'Edinburgh Castle',
    category: 'activity',
    stance: 'recommended',
    recommended_by: '',
    url: '',
    address: '',
    latitude: null, // inherits d1
    longitude: null,
    estimated_cost: null,
    estimated_cost_currency: 'USD',
    estimated_cost_unit: null,
    attributes: {},
    notes: '',
  },
  {
    id: 's2',
    destination: 'd2',
    name: 'Site 68D',
    category: 'lodging',
    stance: 'recommended',
    recommended_by: '',
    url: '',
    address: '',
    latitude: 44.4707, // own spot coords
    longitude: -83.5911,
    estimated_cost: null,
    estimated_cost_currency: 'USD',
    estimated_cost_unit: null,
    attributes: {},
    notes: '',
  },
  {
    id: 's3',
    destination: 'd3',
    name: 'Mystery Trail',
    category: 'park',
    stance: 'neutral',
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
  },
];

const trips = [
  { id: 't1', name: 'Scotland 2024', start: '2024-09-19', end: '2024-09-29', destinations: ['d1'] },
  { id: 't2', name: 'Au Sable 2023', start: '2023-07-14', end: '2023-07-16', destinations: ['d2'] },
  { id: 't3', name: 'Mystery Trip', start: '2022-05-01', end: '2022-05-02', destinations: ['d3'] },
];

const visits: Visit[] = [
  {
    id: 'v1',
    trip: 't1',
    spot: 's1',
    status: 'visited',
    date: '2024-09-20',
    time: null,
    sort_order: 1,
    verdict: null,
    notes: '',
  },
  {
    id: 'v2',
    trip: 't2',
    spot: 's2',
    status: 'visited',
    date: '2023-07-14',
    time: null,
    sort_order: 1,
    verdict: null,
    notes: '',
  },
  {
    id: 'v3',
    trip: 't3',
    spot: 's3',
    status: 'visited',
    date: '2022-05-01',
    time: null,
    sort_order: 1,
    verdict: null,
    notes: '',
  },
];

const photos: TripPhoto[] = [
  {
    id: 'p1',
    collectionId: 'c',
    collectionName: 'trip_photos',
    trip: 't1',
    visit: 'v1',
    journal_entry: null,
    file: 'castle1.jpg',
    caption: 'Castle view',
    uploaded_by: 'u1',
    created: '2025-01-01 10:00:00Z',
  },
  {
    id: 'p2',
    collectionId: 'c',
    collectionName: 'trip_photos',
    trip: 't1',
    visit: null, // trip-level photo -> falls back to sole trip destination d1
    journal_entry: null,
    file: 'edinburgh_street.jpg',
    caption: 'Victoria Street',
    uploaded_by: 'u1',
    created: '2025-01-01 10:05:00Z',
  },
  {
    id: 'p3',
    collectionId: 'c',
    collectionName: 'trip_photos',
    trip: 't2',
    visit: 'v2',
    journal_entry: null,
    file: 'camp.jpg',
    caption: 'Kayak launch',
    uploaded_by: 'u1',
    created: '2023-07-15 12:00:00Z',
  },
  {
    id: 'p4',
    collectionId: 'c',
    collectionName: 'trip_photos',
    trip: 't3',
    visit: 'v3',
    journal_entry: null,
    file: 'mystery.jpg',
    caption: 'Foggy woods',
    uploaded_by: 'u1',
    created: '2022-05-02 12:00:00Z',
  },
];

describe('global gallery projections', () => {
  const enriched = enrichGalleryPhotos(photos, trips, visits, spots, destinations);

  it('resolves coordinates via Spot -> Destination -> sole Trip Destination cascade', () => {
    const p1 = enriched.find((x) => x.photo.id === 'p1')!;
    expect(p1.latitude).toBe(55.9533);
    expect(p1.coordSource).toBe('destination');

    const p2 = enriched.find((x) => x.photo.id === 'p2')!;
    expect(p2.latitude).toBe(55.9533);
    expect(p2.coordSource).toBe('destination');

    const p3 = enriched.find((x) => x.photo.id === 'p3')!;
    expect(p3.latitude).toBe(44.4707);
    expect(p3.coordSource).toBe('spot');

    const p4 = enriched.find((x) => x.photo.id === 'p4')!;
    expect(p4.latitude).toBeNull();
    expect(p4.coordSource).toBeNull();
  });

  it('filters by query and year, and extracts sorted years', () => {
    expect(getGalleryYears(enriched)).toEqual(['2024', '2023', '2022']);
    expect(filterGalleryPhotos(enriched, { query: 'kayak' }).map((x) => x.photo.id)).toEqual([
      'p3',
    ]);
    expect(filterGalleryPhotos(enriched, { year: '2024' }).map((x) => x.photo.id)).toEqual([
      'p1',
      'p2',
    ]);
  });

  it('groups photos by Trip and by Month newest first', () => {
    const byTrip = groupPhotosByTrip(enriched);
    expect(byTrip.map((g) => g.tripId)).toEqual(['t1', 't2', 't3']);
    expect(byTrip[0].photos).toHaveLength(2);

    const byMonth = groupPhotosByMonth(enriched);
    expect(byMonth.map((g) => g.label)).toEqual(['September 2024', 'July 2023', 'May 2022']);
  });

  it('aggregates geotagged photos by location and counts unmapped photos', () => {
    const mapProj = buildPhotoMapLocations(enriched);
    expect(mapProj.mappedPhotoCount).toBe(3);
    expect(mapProj.unmappedPhotoCount).toBe(1);
    // p1 & p2 both resolve to destination d1 (Edinburgh), p3 resolves to spot s2 (Site 68D)
    expect(mapProj.locations).toHaveLength(2);
    const edinburghPin = mapProj.locations.find((l) => l.destinationId === 'd1')!;
    expect(edinburghPin.photos).toHaveLength(2);
    const sitePin = mapProj.locations.find((l) => l.spotId === 's2')!;
    expect(sitePin.label).toBe('Site 68D');
    expect(sitePin.photos).toHaveLength(1);
  });

  it('prioritizes exact photo EXIF/Location Picker coordinates and taken_at over Spot/Destination', () => {
    const photoWithExif: TripPhoto = {
      id: 'p-exif',
      collectionId: 'c',
      collectionName: 'trip_photos',
      trip: 't1',
      visit: 'v1',
      journal_entry: null,
      file: 'exact.jpg',
      caption: 'Exact overlook',
      uploaded_by: 'u1',
      latitude: 55.9486,
      longitude: -3.1999,
      taken_at: '2024-09-21T16:45:00',
      created: '2025-01-01 10:00:00Z',
    };
    const photoTripLevelExif: TripPhoto = {
      ...photoWithExif,
      id: 'p-exif-trip',
      visit: null,
      taken_at: '2024-09-22T09:15:00',
    };

    const res = enrichGalleryPhotos(
      [photoWithExif, photoTripLevelExif],
      trips,
      visits,
      spots,
      destinations,
    );
    const e1 = res.find((x) => x.photo.id === 'p-exif')!;
    expect(e1.coordSource).toBe('photo');
    expect(e1.latitude).toBe(55.9486);
    expect(e1.longitude).toBe(-3.1999);

    const e2 = res.find((x) => x.photo.id === 'p-exif-trip')!;
    expect(e2.coordSource).toBe('photo');
    expect(e2.date).toBe('2024-09-22');

    const proj = buildPhotoMapLocations(res);
    expect(proj.mappedPhotoCount).toBe(2);
    expect(proj.locations).toHaveLength(1);
    expect(proj.locations[0].latitude).toBe(55.9486);
  });
});
