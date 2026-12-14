import {
  DEFAULT_SPOT_RADIUS_BY_CATEGORY,
  haversineDistanceMeters,
  matchPointToGeoZones,
  resolveEffectiveRadiusMeters,
  type GeoZoneCandidate,
} from './geo-zones';
import { resolveLodgingCoordinates, type Lodging } from './logistics';
import type { Destination, Spot, Visit } from './places';

export interface PhotoExifData {
  latitude: number | null;
  longitude: number | null;
  /** ISO-like timestamp from EXIF DateTimeOriginal / CreateDate (e.g. "2026-07-10T14:15:00"). */
  takenAt: string | null;
}

export type PhotoMatchKind = 'visit' | 'lodging' | 'spot' | 'destination';

export interface PhotoAutoMatch {
  kind: PhotoMatchKind;
  visitId: string | null;
  spotId: string | null;
  lodgingId: string | null;
  destinationId: string | null;
  label: string;
  distanceM: number;
  effectiveRadiusM: number;
  /** True when the photo's takenAt date (or selectedDate) matches the Visit/Lodging date. */
  dateMatches: boolean;
}

export interface MatchPhotoToTripInput {
  latitude: number | null;
  longitude: number | null;
  takenAt?: string | null;
  /** Optional active recap/today date (`YYYY-MM-DD`) used to break ties when takenAt is absent. */
  selectedDate?: string | null;
  tripDestinationIds?: readonly string[];
  visits: readonly Visit[];
  spots: readonly Spot[];
  lodgings: readonly Lodging[];
  destinations: readonly Destination[];
}

export interface PhotoTripMatchResult {
  bestMatch: PhotoAutoMatch | null;
  allMatches: PhotoAutoMatch[];
  /** Best Destination ID for prefilling an impromptu Spot (matched zone, else nearest linked Destination). */
  nearestDestinationId: string | null;
  /** True when valid GPS coordinates were provided but fell outside every Visit, Lodging, and Spot zone. */
  outsideAllSpots: boolean;
}

/**
 * Extracts `date` (`YYYY-MM-DD`) and `time` (`HH:mm`) from an EXIF timestamp string.
 */
export function extractExifDateAndTime(
  takenAt: string | null | undefined,
): { date: string | null; time: string | null } {
  if (!takenAt) return { date: null, time: null };
  const trimmed = takenAt.trim();
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}:\d{2}))?/.exec(trimmed);
  if (!match) return { date: null, time: null };
  return {
    date: match[1] ?? null,
    time: match[2] ?? null,
  };
}

/**
 * Formats an EXIF timestamp string into a concise label like `Sep 23, 2:14 PM`.
 */
export function formatExifTimestamp(takenAt: string | null | undefined): string | null {
  if (!takenAt) return null;
  const trimmed = takenAt.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/.exec(trimmed);
  if (!m) return null;

  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = m[4] !== undefined ? Number(m[4]) : null;
  const minute = m[5] !== undefined ? Number(m[5]) : null;

  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const monthName = months[month];
  if (!monthName || !Number.isFinite(year) || !Number.isFinite(day)) return null;

  if (hour === null || minute === null) {
    return `${monthName} ${day}`;
  }
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const minStr = String(minute).padStart(2, '0');
  return `${monthName} ${day}, ${h12}:${minStr} ${suffix}`;
}

function isValidCoordPair(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

const MATCH_KIND_PRIORITY: Record<PhotoMatchKind, number> = {
  visit: 0,
  lodging: 1,
  spot: 2,
  destination: 3,
};

/**
 * Matches a geotagged photo against Trip Visits, Lodgings, and linked Destination Spots/Destinations
 * using each entity's Geo-Zone `radius_m` (or category default).
 *
 * Ranking order:
 * 1. Entity specificity: `visit` > `lodging` > `spot` > `destination`
 * 2. Date match (photo `takenAt` date or `selectedDate` matches Visit date / Lodging stay window)
 * 3. Narrower effective Geo-Zone radius
 * 4. Closer center distance
 */
export function matchPhotoToTripEntities(input: MatchPhotoToTripInput): PhotoTripMatchResult {
  const { latitude, longitude } = input;
  if (!isValidCoordPair(latitude, longitude)) {
    return {
      bestMatch: null,
      allMatches: [],
      nearestDestinationId: input.tripDestinationIds?.[0] ?? input.destinations[0]?.id ?? null,
      outsideAllSpots: false,
    };
  }

  const lat = latitude as number;
  const lng = longitude as number;
  const exifDate = extractExifDateAndTime(input.takenAt).date;
  const refDate = exifDate ?? input.selectedDate ?? null;

  const spotsById = new Map<string, Spot>(input.spots.map((s) => [s.id, s]));
  const destsById = new Map<string, Destination>(input.destinations.map((d) => [d.id, d]));

  const tripDestSet =
    input.tripDestinationIds && input.tripDestinationIds.length > 0
      ? new Set(input.tripDestinationIds)
      : null;

  const matches: PhotoAutoMatch[] = [];
  const matchedVisitSpotIds = new Set<string>();

  // 1. Trip Visits (via their Spot's Geo-Zone)
  for (const visit of input.visits) {
    const spot = spotsById.get(visit.spot);
    if (!spot || !isValidCoordPair(spot.latitude, spot.longitude)) continue;
    const { radiusM } = resolveEffectiveRadiusMeters({ kind: 'spot', entity: spot });
    const distanceM = haversineDistanceMeters(lat, lng, spot.latitude!, spot.longitude!);
    if (distanceM <= radiusM) {
      matchedVisitSpotIds.add(spot.id);
      matches.push({
        kind: 'visit',
        visitId: visit.id,
        spotId: spot.id,
        lodgingId: null,
        destinationId: spot.destination || null,
        label: spot.name,
        distanceM,
        effectiveRadiusM: radiusM,
        dateMatches: Boolean(refDate && visit.date && visit.date === refDate),
      });
    }
  }

  // 2. Trip Lodgings (non-cancelled)
  for (const lodging of input.lodgings) {
    if (lodging.status === 'cancelled') continue;
    const resolved = resolveLodgingCoordinates(lodging, spotsById, destsById);
    if (!resolved || !isValidCoordPair(resolved.latitude, resolved.longitude)) continue;

    const linkedSpot = lodging.spot ? spotsById.get(lodging.spot) : undefined;
    const radiusM = linkedSpot
      ? resolveEffectiveRadiusMeters({ kind: 'spot', entity: linkedSpot }).radiusM
      : DEFAULT_SPOT_RADIUS_BY_CATEGORY.lodging;
    const distanceM = haversineDistanceMeters(lat, lng, resolved.latitude, resolved.longitude);
    if (distanceM <= radiusM) {
      const dateMatches = Boolean(
        refDate &&
          lodging.check_in &&
          lodging.check_out &&
          refDate >= lodging.check_in &&
          refDate <= lodging.check_out,
      );
      matches.push({
        kind: 'lodging',
        visitId: null,
        spotId: linkedSpot?.id ?? null,
        lodgingId: lodging.id,
        destinationId: lodging.destination ?? linkedSpot?.destination ?? null,
        label: lodging.name,
        distanceM,
        effectiveRadiusM: radiusM,
        dateMatches,
      });
    }
  }

  // 3. Other linked Destination Spots & Destinations via matchPointToGeoZones
  const zoneCandidates: GeoZoneCandidate[] = [];
  for (const spot of input.spots) {
    if (matchedVisitSpotIds.has(spot.id)) continue;
    if (tripDestSet && !tripDestSet.has(spot.destination)) continue;
    zoneCandidates.push({ kind: 'spot', entity: spot });
  }
  for (const dest of input.destinations) {
    if (tripDestSet && !tripDestSet.has(dest.id)) continue;
    zoneCandidates.push({ kind: 'destination', entity: dest });
  }

  const zoneMatches = matchPointToGeoZones(lat, lng, zoneCandidates);
  for (const zm of zoneMatches) {
    if (zm.candidate.kind === 'spot') {
      matches.push({
        kind: 'spot',
        visitId: null,
        spotId: zm.candidate.entity.id,
        lodgingId: null,
        destinationId: zm.candidate.entity.destination || null,
        label: zm.candidate.entity.name,
        distanceM: zm.distanceM,
        effectiveRadiusM: zm.effectiveRadiusM,
        dateMatches: false,
      });
    } else {
      matches.push({
        kind: 'destination',
        visitId: null,
        spotId: null,
        lodgingId: null,
        destinationId: zm.candidate.entity.id,
        label: zm.candidate.entity.name,
        distanceM: zm.distanceM,
        effectiveRadiusM: zm.effectiveRadiusM,
        dateMatches: false,
      });
    }
  }

  matches.sort((a, b) => {
    const pa = MATCH_KIND_PRIORITY[a.kind];
    const pb = MATCH_KIND_PRIORITY[b.kind];
    if (pa !== pb) return pa - pb;
    if (a.dateMatches !== b.dateMatches) return a.dateMatches ? -1 : 1;
    if (a.effectiveRadiusM !== b.effectiveRadiusM) {
      return a.effectiveRadiusM - b.effectiveRadiusM;
    }
    return a.distanceM - b.distanceM;
  });

  const bestMatch = matches[0] ?? null;
  const hasSpotLevelMatch = matches.some(
    (m) => m.kind === 'visit' || m.kind === 'lodging' || m.kind === 'spot',
  );

  // Determine nearest Destination for impromptu Spot prefill
  let nearestDestinationId: string | null =
    matches.find((m) => m.destinationId)?.destinationId ?? null;
  if (!nearestDestinationId) {
    const candidateDests = tripDestSet
      ? input.destinations.filter((d) => tripDestSet.has(d.id))
      : input.destinations;
    let bestDist = Infinity;
    for (const d of candidateDests) {
      if (!isValidCoordPair(d.latitude, d.longitude)) continue;
      const dist = haversineDistanceMeters(lat, lng, d.latitude!, d.longitude!);
      if (dist < bestDist) {
        bestDist = dist;
        nearestDestinationId = d.id;
      }
    }
    if (!nearestDestinationId) {
      nearestDestinationId = candidateDests[0]?.id ?? input.destinations[0]?.id ?? null;
    }
  }

  return {
    bestMatch,
    allMatches: matches,
    nearestDestinationId,
    outsideAllSpots: !hasSpotLevelMatch,
  };
}
