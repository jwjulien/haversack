import { resolveSpotCoordinates } from './map';
import type { Destination, Spot, Visit } from './places';
import type { TripPhoto } from './timeline';

export interface GalleryTripInput {
  id: string;
  name: string;
  start: string | null;
  end: string | null;
  destinations: string[];
}

export interface EnrichedGalleryPhoto {
  photo: TripPhoto;
  tripId: string;
  tripName: string;
  tripStart: string | null;
  tripEnd: string | null;
  /** Best-available ISO date: visit.date → trip.start → photo.created.slice(0, 10) */
  date: string | null;
  /** 4-digit year string (e.g. '2024') or 'Undated' */
  year: string;
  visitId: string | null;
  spotId: string | null;
  spotName: string | null;
  destinationId: string | null;
  destinationName: string | null;
  latitude: number | null;
  longitude: number | null;
  coordSource: 'photo' | 'spot' | 'destination' | null;
}

export interface GalleryFilterOptions {
  query?: string;
  year?: string | null;
  tripId?: string | null;
}

export interface GalleryTripGroup {
  tripId: string;
  tripName: string;
  tripStart: string | null;
  tripEnd: string | null;
  sortKey: string;
  photos: EnrichedGalleryPhoto[];
}

export interface GalleryMonthGroup {
  /** 'YYYY-MM' or 'undated' */
  key: string;
  /** Readable label e.g. 'September 2024' or 'Undated' */
  label: string;
  photos: EnrichedGalleryPhoto[];
}

export interface PhotoMapLocation {
  key: string;
  label: string;
  subtitle: string;
  latitude: number;
  longitude: number;
  destinationId: string | null;
  spotId: string | null;
  tripIds: string[];
  tripNames: string[];
  coverPhoto: EnrichedGalleryPhoto;
  photos: EnrichedGalleryPhoto[];
}

export interface PhotoMapProjection {
  locations: PhotoMapLocation[];
  mappedPhotoCount: number;
  unmappedPhotoCount: number;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function normalizeDatePrefix(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const prefix = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(prefix) ? prefix : null;
}

function formatMonthLabel(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return 'Undated';
  const monthIdx = Number(m[2]) - 1;
  const monthName = MONTH_NAMES[monthIdx] ?? m[2];
  return `${monthName} ${m[1]}`;
}

/**
 * Enriches raw `TripPhoto` records with trip, visit, spot, destination, date, and
 * resolved coordinates (Spot → parent Destination → sole Trip Destination → null).
 */
export function enrichGalleryPhotos(
  photos: TripPhoto[],
  trips: GalleryTripInput[],
  visits: Visit[],
  spots: Spot[],
  destinations: Destination[],
): EnrichedGalleryPhoto[] {
  const tripsById = new Map(trips.map((t) => [t.id, t]));
  const visitsById = new Map(visits.map((v) => [v.id, v]));
  const spotsById = new Map(spots.map((s) => [s.id, s]));
  const destinationsById = new Map(destinations.map((d) => [d.id, d]));

  const enriched: EnrichedGalleryPhoto[] = [];

  for (const photo of photos) {
    const trip = tripsById.get(photo.trip);
    const visit = photo.visit ? visitsById.get(photo.visit) ?? null : null;
    const spot = visit ? spotsById.get(visit.spot) ?? null : null;

    let destination: Destination | null = spot
      ? destinationsById.get(spot.destination) ?? null
      : null;

    // Coordinate resolution cascade:
    // 1. Exact photo coordinates (EXIF GPS or manual Location Picker override)
    // 2. Visit's Spot (with Destination fallback via resolveSpotCoordinates)
    // 3. If trip-level photo and trip has exactly 1 linked Destination with coordinates, use that
    let latitude: number | null = null;
    let longitude: number | null = null;
    let coordSource: 'photo' | 'spot' | 'destination' | null = null;

    if (
      typeof photo.latitude === 'number' &&
      typeof photo.longitude === 'number' &&
      Number.isFinite(photo.latitude) &&
      Number.isFinite(photo.longitude) &&
      !(photo.latitude === 0 && photo.longitude === 0)
    ) {
      latitude = photo.latitude;
      longitude = photo.longitude;
      coordSource = 'photo';
      if (!destination && trip && trip.destinations.length === 1) {
        destination = destinationsById.get(trip.destinations[0]) ?? null;
      }
    } else if (spot) {
      const resolved = resolveSpotCoordinates(spot, destinationsById);
      if (resolved) {
        latitude = resolved.latitude;
        longitude = resolved.longitude;
        coordSource = resolved.inheritedFromDestination ? 'destination' : 'spot';
      }
    } else if (trip && trip.destinations.length === 1) {
      const soleDest = destinationsById.get(trip.destinations[0]) ?? null;
      if (soleDest) {
        destination = soleDest;
        if (soleDest.latitude !== null && soleDest.longitude !== null) {
          latitude = soleDest.latitude;
          longitude = soleDest.longitude;
          coordSource = 'destination';
        }
      }
    }

    const date =
      normalizeDatePrefix(visit?.date) ??
      normalizeDatePrefix(photo.taken_at) ??
      normalizeDatePrefix(trip?.start) ??
      normalizeDatePrefix(photo.created);
    const year = date ? date.slice(0, 4) : 'Undated';

    enriched.push({
      photo,
      tripId: photo.trip,
      tripName: trip?.name ?? 'Untitled Trip',
      tripStart: trip?.start ?? null,
      tripEnd: trip?.end ?? null,
      date,
      year,
      visitId: visit?.id ?? null,
      spotId: spot?.id ?? null,
      spotName: spot?.name ?? null,
      destinationId: destination?.id ?? null,
      destinationName: destination?.name ?? null,
      latitude,
      longitude,
      coordSource,
    });
  }

  // Default order: newest date first, then newest created first
  enriched.sort((a, b) => {
    const da = a.date ?? '0000-00-00';
    const db = b.date ?? '0000-00-00';
    if (da !== db) return db.localeCompare(da);
    return b.photo.created.localeCompare(a.photo.created);
  });

  return enriched;
}

/**
 * Returns sorted distinct years present in the gallery (newest first, 'Undated' last).
 */
export function getGalleryYears(items: EnrichedGalleryPhoto[]): string[] {
  const years = new Set<string>();
  for (const item of items) years.add(item.year);
  return Array.from(years).sort((a, b) => {
    if (a === 'Undated') return 1;
    if (b === 'Undated') return -1;
    return b.localeCompare(a);
  });
}

/**
 * Filters enriched gallery photos by free-text query, year, and/or tripId.
 */
export function filterGalleryPhotos(
  items: EnrichedGalleryPhoto[],
  opts: GalleryFilterOptions,
): EnrichedGalleryPhoto[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  const year = opts.year ?? null;
  const tripId = opts.tripId ?? null;

  return items.filter((item) => {
    if (year && item.year !== year) return false;
    if (tripId && item.tripId !== tripId) return false;
    if (q) {
      const haystack = [
        item.photo.caption,
        item.tripName,
        item.spotName ?? '',
        item.destinationName ?? '',
        item.date ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Groups gallery photos by Trip, sorted newest-trip-first.
 */
export function groupPhotosByTrip(items: EnrichedGalleryPhoto[]): GalleryTripGroup[] {
  const map = new Map<string, GalleryTripGroup>();

  for (const item of items) {
    let group = map.get(item.tripId);
    if (!group) {
      group = {
        tripId: item.tripId,
        tripName: item.tripName,
        tripStart: item.tripStart,
        tripEnd: item.tripEnd,
        sortKey: item.tripStart ?? item.date ?? '0000-00-00',
        photos: [],
      };
      map.set(item.tripId, group);
    }
    group.photos.push(item);
    const candidate = item.date ?? '0000-00-00';
    if (!group.tripStart && candidate > group.sortKey) {
      group.sortKey = candidate;
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.sortKey.localeCompare(a.sortKey) || a.tripName.localeCompare(b.tripName),
  );
}

/**
 * Groups gallery photos by Month & Year (`YYYY-MM`), sorted newest first (`Undated` last).
 */
export function groupPhotosByMonth(items: EnrichedGalleryPhoto[]): GalleryMonthGroup[] {
  const map = new Map<string, GalleryMonthGroup>();

  for (const item of items) {
    const key = item.date ? item.date.slice(0, 7) : 'undated';
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        label: key === 'undated' ? 'Undated' : formatMonthLabel(key),
        photos: [],
      };
      map.set(key, group);
    }
    group.photos.push(item);
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.key === 'undated') return 1;
    if (b.key === 'undated') return -1;
    return b.key.localeCompare(a.key);
  });
}

/**
 * Aggregates geotagged gallery photos by location (Spot or Destination, or rounded lat/lng)
 * so multiple photos at the same stop render as a single thumbnail marker with a count badge.
 */
export function buildPhotoMapLocations(items: EnrichedGalleryPhoto[]): PhotoMapProjection {
  const locMap = new Map<string, PhotoMapLocation>();
  let mappedPhotoCount = 0;
  let unmappedPhotoCount = 0;

  for (const item of items) {
    if (item.latitude === null || item.longitude === null) {
      unmappedPhotoCount++;
      continue;
    }

    mappedPhotoCount++;

    // Key by exact photo coords (when photo has own pin), else spot, else destination, else rounded coords
    const locKey =
      item.coordSource === 'photo'
        ? `photo:${item.latitude.toFixed(4)},${item.longitude.toFixed(4)}`
        : item.coordSource === 'spot' && item.spotId
          ? `spot:${item.spotId}`
          : item.destinationId
            ? `dest:${item.destinationId}`
            : `coord:${item.latitude.toFixed(4)},${item.longitude.toFixed(4)}`;

    let loc = locMap.get(locKey);
    if (!loc) {
      const label =
        item.coordSource === 'photo'
          ? item.spotName ?? item.destinationName ?? item.tripName
          : item.coordSource === 'spot' && item.spotName && item.spotName !== item.destinationName
            ? item.spotName
            : item.destinationName ?? item.spotName ?? item.tripName;
      const subtitle =
        (item.coordSource === 'spot' || item.coordSource === 'photo') &&
        item.destinationName &&
        item.destinationName !== label
          ? item.destinationName
          : item.tripName;

      loc = {
        key: locKey,
        label,
        subtitle,
        latitude: item.latitude,
        longitude: item.longitude,
        destinationId: item.destinationId,
        spotId: item.coordSource === 'spot' ? item.spotId : null,
        tripIds: [],
        tripNames: [],
        coverPhoto: item,
        photos: [],
      };
      locMap.set(locKey, loc);
    }

    loc.photos.push(item);
    if (!loc.tripIds.includes(item.tripId)) {
      loc.tripIds.push(item.tripId);
      loc.tripNames.push(item.tripName);
    }
  }

  return {
    locations: Array.from(locMap.values()),
    mappedPhotoCount,
    unmappedPhotoCount,
  };
}
