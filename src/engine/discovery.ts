import { haversineDistanceMeters } from './geo-zones';
import { resolveLodgingCoordinates, type Lodging } from './logistics';
import {
  normalizePlaceTags,
  resolveVisitCoordinates,
  type Destination,
  type PlaceCategory,
  type Visit,
  type VisitVerdict,
} from './places';

export type DiscoveryLens = 'notable' | 'outdoors' | 'culture';
export type DiscoverySource = 'wikipedia' | 'osm' | 'nominatim' | 'wikivoyage';

export interface DiscoveredPlace {
  externalId: string;
  source: DiscoverySource;
  lens: DiscoveryLens;
  name: string;
  category: PlaceCategory;
  latitude: number;
  longitude: number;
  summary: string;
  address: string;
  url: string;
  wikipediaUrl: string;
  thumbnailUrl: string | null;
  tags: string[];
  distanceM: number | null;
}

export interface AnnotatedDiscoveredPlace {
  place: DiscoveredPlace;
  existingDestination: Destination | null;
  isVisited: boolean;
  latestVerdict: VisitVerdict | null;
  isAvoided: boolean;
  alreadyOnTrip: boolean;
}

export interface SavedPlaceNearby {
  destination: Destination;
  distanceM: number;
  isVisited: boolean;
  latestVerdict: VisitVerdict | null;
  isAvoided: boolean;
}

export interface TripDiscoveryAnchor {
  id: string;
  kind: 'lodging' | 'visit' | 'custom';
  label: string;
  latitude: number;
  longitude: number;
  subtitle?: string;
}

export interface DiscoveredPlaceDraft {
  name: string;
  category: PlaceCategory;
  latitude: number;
  longitude: number;
  address: string;
  url: string;
  notes: string;
  tags: string[];
}

export const DISCOVERY_LENS_LABELS: Record<DiscoveryLens, string> = {
  notable: 'Notable & Novel',
  outdoors: 'Outdoors & Parks',
  culture: 'Food, Drink & Culture',
};

export const DISCOVERY_SOURCE_LABELS: Record<DiscoverySource, string> = {
  wikipedia: 'Wikipedia',
  osm: 'OpenStreetMap',
  nominatim: 'OpenStreetMap',
  wikivoyage: 'Wikivoyage',
};

export const DISCOVERY_RADIUS_PRESETS_MI = [5, 15, 30] as const;
export const METERS_PER_MILE = 1609.344;

export function milesToMeters(miles: number): number {
  return Math.round(miles * METERS_PER_MILE);
}

export function formatDiscoveryDistance(distanceM: number | null | undefined): string {
  if (distanceM === null || distanceM === undefined || !Number.isFinite(distanceM) || distanceM < 0) {
    return '';
  }
  const miles = distanceM / METERS_PER_MILE;
  if (miles < 0.2) {
    const feet = Math.round(distanceM / 0.3048);
    return `${feet} ft`;
  }
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles)} mi`;
}

function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function nameTokensOverlap(aNorm: string, bNorm: string): boolean {
  if (!aNorm || !bNorm) return false;
  if (aNorm === bNorm || aNorm.includes(bNorm) || bNorm.includes(aNorm)) return true;
  const aTokens = new Set(aNorm.split(' ').filter((t) => t.length >= 3));
  const bTokens = bNorm.split(' ').filter((t) => t.length >= 3);
  if (aTokens.size === 0 || bTokens.length === 0) return false;
  let hits = 0;
  for (const t of bTokens) {
    if (aTokens.has(t)) hits += 1;
  }
  return hits >= Math.min(2, Math.min(aTokens.size, bTokens.length));
}

interface DestinationVisitStats {
  isVisited: boolean;
  latestVerdict: VisitVerdict | null;
}

function buildVisitStatsByDestination(visits: readonly Visit[]): Map<string, DestinationVisitStats> {
  const byDest = new Map<string, Visit[]>();
  for (const v of visits) {
    if (!v.destination) continue;
    const list = byDest.get(v.destination) ?? [];
    list.push(v);
    byDest.set(v.destination, list);
  }

  const out = new Map<string, DestinationVisitStats>();
  for (const [destId, list] of byDest.entries()) {
    const visited = list.filter((v) => v.status === 'visited');
    const sorted = [...visited].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    const latestWithVerdict = sorted.find((v) => v.verdict !== null);
    out.set(destId, {
      isVisited: visited.length > 0,
      latestVerdict: latestWithVerdict?.verdict ?? null,
    });
  }
  return out;
}

/**
 * Finds saved Places in the user's library near a given anchor point (100% offline).
 */
export function findSavedPlacesNearby(
  anchor: { latitude: number; longitude: number },
  destinations: readonly Destination[],
  allVisits: readonly Visit[],
  options: {
    radiusM: number;
    excludeDestinationIds?: ReadonlySet<string>;
    onlyUnvisited?: boolean;
    limit?: number;
  },
): SavedPlaceNearby[] {
  const statsByDest = buildVisitStatsByDestination(allVisits);
  const exclude = options.excludeDestinationIds;
  const results: SavedPlaceNearby[] = [];

  for (const dest of destinations) {
    if (exclude?.has(dest.id)) continue;
    if (
      typeof dest.latitude !== 'number' ||
      typeof dest.longitude !== 'number' ||
      !Number.isFinite(dest.latitude) ||
      !Number.isFinite(dest.longitude)
    ) {
      continue;
    }

    const distanceM = Math.round(
      haversineDistanceMeters(anchor.latitude, anchor.longitude, dest.latitude, dest.longitude),
    );
    if (distanceM > options.radiusM) continue;

    const stats = statsByDest.get(dest.id);
    const isVisited = stats?.isVisited ?? false;
    const latestVerdict = stats?.latestVerdict ?? null;
    const isAvoided = dest.stance === 'avoid' || latestVerdict === 'skip_next_time';

    if (options.onlyUnvisited && (isVisited || isAvoided)) continue;

    results.push({
      destination: dest,
      distanceM,
      isVisited,
      latestVerdict,
      isAvoided,
    });
  }

  results.sort((a, b) => a.distanceM - b.distanceM || a.destination.name.localeCompare(b.destination.name));
  return options.limit ? results.slice(0, options.limit) : results;
}

/**
 * Annotates external discovery candidates against the user's saved Places library and
 * optional current-trip destination set to prevent duplicates and badge visited/avoid status.
 */
export function annotateDiscoveredPlaces(
  candidates: readonly DiscoveredPlace[],
  destinations: readonly Destination[],
  allVisits: readonly Visit[],
  tripDestinationIds?: ReadonlySet<string>,
): AnnotatedDiscoveredPlace[] {
  const statsByDest = buildVisitStatsByDestination(allVisits);
  const destByNormName = new Map<string, Destination>();
  const mappedDests: Array<{ dest: Destination; norm: string; lat: number; lng: number }> = [];

  for (const d of destinations) {
    const norm = normalizeName(d.name);
    if (norm && !destByNormName.has(norm)) destByNormName.set(norm, d);
    if (typeof d.latitude === 'number' && typeof d.longitude === 'number') {
      mappedDests.push({ dest: d, norm, lat: d.latitude, lng: d.longitude });
    }
  }

  return candidates.map((place) => {
    const norm = normalizeName(place.name);
    let existing = destByNormName.get(norm) ?? null;

    if (!existing) {
      for (const entry of mappedDests) {
        const dist = haversineDistanceMeters(
          place.latitude,
          place.longitude,
          entry.lat,
          entry.lng,
        );
        if (dist <= 75 && nameTokensOverlap(norm, entry.norm)) {
          existing = entry.dest;
          break;
        }
      }
    }

    const stats = existing ? statsByDest.get(existing.id) : undefined;
    const isVisited = stats?.isVisited ?? false;
    const latestVerdict = stats?.latestVerdict ?? null;
    const isAvoided = existing
      ? existing.stance === 'avoid' || latestVerdict === 'skip_next_time'
      : false;
    const alreadyOnTrip = existing ? Boolean(tripDestinationIds?.has(existing.id)) : false;

    return {
      place,
      existingDestination: existing,
      isVisited,
      latestVerdict,
      isAvoided,
      alreadyOnTrip,
    };
  });
}

/**
 * Resolves selectable discovery anchor points for a Trip: mapped non-cancelled Lodging bases first,
 * followed by mapped Visits (using Visit pin overrides when present).
 */
export function resolveTripDiscoveryAnchors(
  lodgings: readonly Lodging[],
  visits: readonly Visit[],
  destinations: readonly Destination[],
): TripDiscoveryAnchor[] {
  const destsById = new Map(destinations.map((d) => [d.id, d]));
  const anchors: TripDiscoveryAnchor[] = [];
  const seenCoords = new Set<string>();

  const pushUnique = (anchor: TripDiscoveryAnchor) => {
    const key = `${anchor.latitude.toFixed(4)},${anchor.longitude.toFixed(4)}`;
    if (seenCoords.has(key)) return;
    seenCoords.add(key);
    anchors.push(anchor);
  };

  for (const l of lodgings) {
    if (l.status === 'cancelled') continue;
    const coords = resolveLodgingCoordinates(l, destsById);
    if (!coords) continue;
    pushUnique({
      id: `lodging:${l.id}`,
      kind: 'lodging',
      label: l.name,
      latitude: coords.latitude,
      longitude: coords.longitude,
      subtitle: l.check_in && l.check_out ? `${l.check_in} → ${l.check_out}` : 'Lodging Base',
    });
  }

  for (const v of visits) {
    if (v.status === 'skipped') continue;
    const dest = destsById.get(v.destination);
    const coords = resolveVisitCoordinates(v, dest);
    if (!coords) continue;
    pushUnique({
      id: `visit:${v.id}`,
      kind: 'visit',
      label: dest?.name ?? 'Planned Stop',
      latitude: coords.latitude,
      longitude: coords.longitude,
      subtitle: v.date ? `Visit · ${v.date}` : 'Visit',
    });
  }

  return anchors;
}

/**
 * Converts a DiscoveredPlace into a clean pre-filled draft suitable for 1-click Save
 * or populating the Add Place form.
 */
export function discoveredPlaceToDraft(
  place: DiscoveredPlace,
  options?: {
    extraTags?: readonly string[];
    extraNote?: string;
  },
): DiscoveredPlaceDraft {
  const tags = normalizePlaceTags([...place.tags, ...(options?.extraTags ?? [])]);
  const noteParts: string[] = [];
  if (options?.extraNote?.trim()) {
    noteParts.push(options.extraNote.trim());
  }
  if (place.summary.trim() && place.summary.trim() !== place.address.trim()) {
    noteParts.push(place.summary.trim());
  }
  const sourceLabel = DISCOVERY_SOURCE_LABELS[place.source];
  if (place.wikipediaUrl && place.wikipediaUrl !== place.url) {
    noteParts.push(`Source: [${sourceLabel}](${place.wikipediaUrl})`);
  }

  return {
    name: place.name.trim(),
    category: place.category,
    latitude: place.latitude,
    longitude: place.longitude,
    address: place.address.trim(),
    url: (place.url || place.wikipediaUrl).trim(),
    notes: noteParts.join('\n\n'),
    tags,
  };
}
