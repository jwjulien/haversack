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
import type { TripWaypoint } from './waypoints';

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
  kind: 'lodging' | 'visit' | 'waypoint' | 'custom';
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

export type RegionGuideSection = 'see' | 'do' | 'eat' | 'drink' | 'sleep' | 'buy';

export interface RegionGuideListing {
  externalId: string;
  source: 'wikivoyage';
  section: RegionGuideSection;
  lens: DiscoveryLens;
  name: string;
  category: PlaceCategory;
  latitude: number | null;
  longitude: number | null;
  summary: string;
  address: string;
  url: string;
  wikipediaUrl: string;
  thumbnailUrl: null;
  tags: string[];
}

export interface RegionGuide {
  title: string;
  url: string;
  summary: string;
  listings: RegionGuideListing[];
}

export const REGION_GUIDE_SECTION_LABELS: Record<RegionGuideSection, string> = {
  see: 'See',
  do: 'Do',
  eat: 'Eat',
  drink: 'Drink',
  sleep: 'Sleep',
  buy: 'Buy',
};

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
 * followed by mapped Visits (using Visit pin overrides when present), and finally any trip-scoped
 * Route Sketch Waypoints.
 */
export function resolveTripDiscoveryAnchors(
  lodgings: readonly Lodging[],
  visits: readonly Visit[],
  destinations: readonly Destination[],
  waypoints: readonly TripWaypoint[] = [],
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

  for (const wp of waypoints) {
    pushUnique({
      id: `waypoint:${wp.id}`,
      kind: 'waypoint',
      label: wp.label,
      latitude: wp.latitude,
      longitude: wp.longitude,
      subtitle:
        wp.approx_nights && wp.approx_nights > 0
          ? `~${wp.approx_nights} night${wp.approx_nights === 1 ? '' : 's'} · Route Sketch`
          : 'Route Sketch',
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

/**
 * Builds an ordered route polyline ([lat, lng][]) from a trip's mapped Lodging bases
 * and Visits, falling back to trip-scoped Route Sketch Waypoints when committed stops
 * have fewer than 2 mapped vertices. Ready for Along-the-Route corridor discovery
 * (and directly replaceable by a Valhalla road-following polyline later).
 */
export function buildTripRoutePolyline(
  lodgings: readonly Lodging[],
  visits: readonly Visit[],
  destinations: readonly Destination[],
  waypoints: readonly TripWaypoint[] = [],
): Array<[number, number]> {
  const destsById = new Map(destinations.map((d) => [d.id, d]));

  interface TimedStop {
    sortKey: string;
    order: number;
    lat: number;
    lng: number;
  }

  const stops: TimedStop[] = [];
  for (const l of lodgings) {
    if (l.status === 'cancelled') continue;
    const coords = resolveLodgingCoordinates(l, destsById);
    if (!coords) continue;
    stops.push({
      sortKey: `${l.check_in || '9999-99-99'}T00:00`,
      order: 0,
      lat: coords.latitude,
      lng: coords.longitude,
    });
  }

  for (const v of visits) {
    if (v.status === 'skipped') continue;
    const dest = destsById.get(v.destination);
    const coords = resolveVisitCoordinates(v, dest);
    if (!coords) continue;
    stops.push({
      sortKey: `${v.date || '9999-99-99'}T${v.time || '12:00'}`,
      order: v.sort_order ?? 0,
      lat: coords.latitude,
      lng: coords.longitude,
    });
  }

  stops.sort((a, b) => a.sortKey.localeCompare(b.sortKey) || a.order - b.order);

  const polyline: Array<[number, number]> = [];
  for (const s of stops) {
    const prev = polyline[polyline.length - 1];
    if (prev && haversineDistanceMeters(prev[0], prev[1], s.lat, s.lng) < 250) {
      continue;
    }
    polyline.push([s.lat, s.lng]);
  }

  if (polyline.length < 2 && waypoints.length >= 2) {
    const wpPolyline: Array<[number, number]> = [];
    for (const wp of waypoints) {
      const prev = wpPolyline[wpPolyline.length - 1];
      if (prev && haversineDistanceMeters(prev[0], prev[1], wp.latitude, wp.longitude) < 250) {
        continue;
      }
      wpPolyline.push([wp.latitude, wp.longitude]);
    }
    if (wpPolyline.length >= 2) {
      return wpPolyline;
    }
  }

  return polyline;
}

/**
 * Computes minimum distance in meters from a point to a polyline of [lat, lng] vertices.
 */
export function distanceToPolylineMeters(
  lat: number,
  lng: number,
  polyline: ReadonlyArray<[number, number]>,
): number {
  if (polyline.length === 0) return Infinity;
  if (polyline.length === 1) {
    return Math.round(haversineDistanceMeters(lat, lng, polyline[0][0], polyline[0][1]));
  }

  let best = Infinity;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const toX = (lon: number) => lon * cosLat;

  for (let i = 0; i < polyline.length - 1; i++) {
    const [lat1, lng1] = polyline[i];
    const [lat2, lng2] = polyline[i + 1];
    const ax = toX(lng1);
    const ay = lat1;
    const bx = toX(lng2);
    const by = lat2;
    const px = toX(lng);
    const py = lat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    }
    const projLat = lat1 + t * (lat2 - lat1);
    const projLng = lng1 + t * (lng2 - lng1);
    const dist = haversineDistanceMeters(lat, lng, projLat, projLng);
    if (dist < best) best = dist;
  }

  return Math.round(best);
}

/**
 * Samples evenly spaced corridor query points along a polyline (capped at `maxPoints`
 * so public API queries stay fast and polite).
 */
export function sampleRouteCorridorPoints(
  polyline: ReadonlyArray<[number, number]>,
  maxPoints = 5,
): Array<{ latitude: number; longitude: number }> {
  if (polyline.length === 0) return [];
  if (polyline.length === 1) {
    return [{ latitude: polyline[0][0], longitude: polyline[0][1] }];
  }

  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < polyline.length - 1; i++) {
    const d = haversineDistanceMeters(
      polyline[i][0],
      polyline[i][1],
      polyline[i + 1][0],
      polyline[i + 1][1],
    );
    segLengths.push(d);
    totalLen += d;
  }

  if (totalLen < 500) {
    return [{ latitude: polyline[0][0], longitude: polyline[0][1] }];
  }

  const count = Math.max(2, Math.min(maxPoints, Math.ceil(totalLen / 30000) + 1));
  const samples: Array<{ latitude: number; longitude: number }> = [];

  for (let s = 0; s < count; s++) {
    const targetDist = (totalLen * s) / (count - 1);
    let acc = 0;
    let placed = false;
    for (let i = 0; i < segLengths.length; i++) {
      const len = segLengths[i];
      if (acc + len >= targetDist || i === segLengths.length - 1) {
        const ratio = len > 0 ? Math.max(0, Math.min(1, (targetDist - acc) / len)) : 0;
        const lat = polyline[i][0] + ratio * (polyline[i + 1][0] - polyline[i][0]);
        const lng = polyline[i][1] + ratio * (polyline[i + 1][1] - polyline[i][1]);
        samples.push({
          latitude: Number(lat.toFixed(5)),
          longitude: Number(lng.toFixed(5)),
        });
        placed = true;
        break;
      }
      acc += len;
    }
    if (!placed) {
      const last = polyline[polyline.length - 1];
      samples.push({ latitude: last[0], longitude: last[1] });
    }
  }
  return samples;
}

/**
 * Finds saved Places in the user's library within `corridorWidthM` of a trip route polyline.
 */
export function findSavedPlacesAlongRoute(
  polyline: ReadonlyArray<[number, number]>,
  destinations: readonly Destination[],
  allVisits: readonly Visit[],
  options: {
    corridorWidthM: number;
    excludeDestinationIds?: ReadonlySet<string>;
    onlyUnvisited?: boolean;
    limit?: number;
  },
): SavedPlaceNearby[] {
  if (polyline.length === 0) return [];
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

    const distanceM = distanceToPolylineMeters(dest.latitude, dest.longitude, polyline);
    if (distanceM > options.corridorWidthM) continue;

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
 * Merges and deduplicates discovered places fetched across multiple corridor sample points,
 * computing each place's off-route distance to the polyline.
 */
export function mergeCorridorDiscoveredPlaces(
  batches: ReadonlyArray<readonly DiscoveredPlace[]>,
  polyline: ReadonlyArray<[number, number]>,
  corridorWidthM: number,
): DiscoveredPlace[] {
  const byNorm = new Map<string, DiscoveredPlace>();
  for (const batch of batches) {
    for (const place of batch) {
      const distM = distanceToPolylineMeters(place.latitude, place.longitude, polyline);
      if (distM > corridorWidthM * 1.15) continue;
      const norm = normalizeName(place.name);
      if (!norm) continue;
      const existing = byNorm.get(norm);
      if (!existing) {
        byNorm.set(norm, { ...place, distanceM: distM });
      } else {
        byNorm.set(norm, {
          ...existing,
          distanceM: Math.min(existing.distanceM ?? distM, distM),
          url: existing.url || place.url,
          address: existing.address || place.address,
          thumbnailUrl: existing.thumbnailUrl || place.thumbnailUrl,
          summary: existing.summary || place.summary,
        });
      }
    }
  }

  return Array.from(byNorm.values()).sort(
    (a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity),
  );
}

// ============================================================================
// Phase 3: Household Taste Profile & Deterministic Taste-Aware Ranking
// ============================================================================

export interface HouseholdTasteProfile {
  /** Positive category affinity weights derived from repeat verdicts & recommended places. */
  categoryWeights: Partial<Record<PlaceCategory, number>>;
  /** Positive tag affinity weights (lowercase tag -> weight). */
  tagWeights: Record<string, number>;
  /** Lowercase tags associated with avoid / skip_next_time places. */
  avoidedTags: string[];
  /** Top loved categories ordered by affinity. */
  topCategories: PlaceCategory[];
  /** Top loved tags ordered by affinity. */
  topTags: string[];
  /** Sample of loved place names (for AI prompts & summaries). */
  favoritePlaceNames: string[];
  /** Sample of avoided/skipped place names (for AI prompts). */
  avoidedPlaceNames: string[];
  repeatCount: number;
  skipCount: number;
  visitedCount: number;
  /** True when the household has enough history to produce meaningful taste rankings. */
  hasSignal: boolean;
}

export interface TasteRankedDiscoveredPlace extends AnnotatedDiscoveredPlace {
  tasteScore: number;
  tasteReasons: string[];
}

const GENERIC_TAGS = new Set([
  'wikipedia',
  'osm',
  'wikivoyage',
  'see',
  'do',
  'eat',
  'drink',
  'sleep',
  'buy',
  'other',
]);

/**
 * Builds a deterministic household taste profile from saved Places and Visit verdicts.
 * - `repeat` verdicts strongly boost category + tags (+3).
 * - `visited` + `recommended` places gently boost category + tags (+1).
 * - `skip_next_time` verdicts or `stance: 'avoid'` penalize category + tags (-2.5).
 */
export function buildHouseholdTasteProfile(
  destinations: readonly Destination[],
  allVisits: readonly Visit[],
): HouseholdTasteProfile {
  const destById = new Map(destinations.map((d) => [d.id, d]));
  const categoryWeights: Partial<Record<PlaceCategory, number>> = {};
  const tagWeights: Record<string, number> = {};
  const avoidedTagSet = new Set<string>();
  const favoritePlaceNames: string[] = [];
  const avoidedPlaceNames: string[] = [];
  const seenFav = new Set<string>();
  const seenAvoid = new Set<string>();

  let repeatCount = 0;
  let skipCount = 0;
  let visitedCount = 0;

  const addSignal = (dest: Destination, weight: number) => {
    if (dest.category && dest.category !== 'area' && dest.category !== 'other') {
      categoryWeights[dest.category] = (categoryWeights[dest.category] ?? 0) + weight;
    }
    for (const rawTag of dest.tags ?? []) {
      const tag = rawTag.trim().toLowerCase();
      if (!tag || tag.length < 2 || GENERIC_TAGS.has(tag)) continue;
      tagWeights[tag] = (tagWeights[tag] ?? 0) + weight;
      if (weight < 0) avoidedTagSet.add(tag);
    }
  };

  for (const v of allVisits) {
    const dest = destById.get(v.destination);
    if (!dest) continue;
    if (v.status === 'visited') visitedCount++;

    if (v.verdict === 'repeat') {
      repeatCount++;
      addSignal(dest, 3);
      if (!seenFav.has(dest.id)) {
        seenFav.add(dest.id);
        favoritePlaceNames.push(dest.name);
      }
    } else if (v.verdict === 'skip_next_time') {
      skipCount++;
      addSignal(dest, -2.5);
      if (!seenAvoid.has(dest.id)) {
        seenAvoid.add(dest.id);
        avoidedPlaceNames.push(dest.name);
      }
    } else if (v.status === 'visited' && dest.stance === 'recommended') {
      addSignal(dest, 1);
    }
  }

  for (const d of destinations) {
    if (d.stance === 'avoid') {
      addSignal(d, -2);
      if (!seenAvoid.has(d.id)) {
        seenAvoid.add(d.id);
        avoidedPlaceNames.push(d.name);
      }
    }
  }

  const topCategories = (Object.entries(categoryWeights) as Array<[PlaceCategory, number]>)
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([cat]) => cat)
    .slice(0, 4);

  const topTags = Object.entries(tagWeights)
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([tag]) => tag)
    .slice(0, 8);

  const avoidedTags = Array.from(avoidedTagSet).filter((t) => (tagWeights[t] ?? 0) < 0);

  const hasSignal = repeatCount > 0 || skipCount > 0 || visitedCount >= 2 || topTags.length > 0;

  return {
    categoryWeights,
    tagWeights,
    avoidedTags,
    topCategories,
    topTags,
    favoritePlaceNames: favoritePlaceNames.slice(0, 10),
    avoidedPlaceNames: avoidedPlaceNames.slice(0, 8),
    repeatCount,
    skipCount,
    visitedCount,
    hasSignal,
  };
}

/**
 * Scores a single annotated discovered candidate against the household's taste profile.
 */
export function scoreCandidateForTaste(
  item: AnnotatedDiscoveredPlace,
  profile: HouseholdTasteProfile,
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (item.isAvoided) {
    score -= 30;
    reasons.push('Previously marked to avoid');
  } else if (item.latestVerdict === 'repeat') {
    score += 12;
    reasons.push('Past favorite (Repeat)');
  } else if (item.isVisited) {
    score -= 4;
  }

  const catWeight = profile.categoryWeights[item.place.category] ?? 0;
  if (catWeight > 0) {
    score += Math.min(12, catWeight * 2);
    reasons.push(`Matches favorite category: ${item.place.category}`);
  } else if (catWeight < 0) {
    score += Math.max(-8, catWeight * 1.5);
  }

  const haystack = `${item.place.name} ${item.place.summary} ${(item.place.tags ?? []).join(' ')}`.toLowerCase();
  const matchedTags: string[] = [];
  for (const tag of profile.topTags) {
    if (haystack.includes(tag)) {
      const w = profile.tagWeights[tag] ?? 1;
      score += Math.min(8, w * 1.5);
      matchedTags.push(tag);
    }
  }
  if (matchedTags.length > 0) {
    reasons.push(`Matches tags: ${matchedTags.slice(0, 2).join(', ')}`);
  }

  for (const badTag of profile.avoidedTags) {
    if (haystack.includes(badTag)) {
      score -= 6;
    }
  }

  // Gentle quality signals (rich summary/Wikipedia/website)
  if (item.place.source === 'wikipedia' || item.place.wikipediaUrl) score += 2;
  if (item.place.thumbnailUrl) score += 1;
  if (item.place.url) score += 1;

  return { score: Math.round(score * 10) / 10, reasons: reasons.slice(0, 2) };
}

/**
 * Ranks annotated discovery candidates by household taste score descending,
 * using proximity as a tiebreaker.
 */
export function rankAnnotatedPlacesByTaste(
  items: readonly AnnotatedDiscoveredPlace[],
  profile: HouseholdTasteProfile,
): TasteRankedDiscoveredPlace[] {
  return items
    .map((item) => {
      const { score, reasons } = scoreCandidateForTaste(item, profile);
      return {
        ...item,
        tasteScore: score,
        tasteReasons: reasons,
      };
    })
    .sort(
      (a, b) =>
        b.tasteScore - a.tasteScore ||
        (a.place.distanceM ?? Infinity) - (b.place.distanceM ?? Infinity),
    );
}
