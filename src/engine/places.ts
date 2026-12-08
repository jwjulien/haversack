export type SpotCategory =
  | 'activity'
  | 'restaurant'
  | 'lodging'
  | 'park'
  | 'shop'
  | 'tip'
  | 'other';

export type SpotStance = 'recommended' | 'avoid' | 'neutral';

export type EstimatedCostUnit = 'total' | 'per_person' | 'per_night';

export type VisitStatus = 'planned' | 'visited' | 'skipped';

export type VisitVerdict = 'repeat' | 'once' | 'skip_next_time';

export interface Destination {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  notes: string;
}

export interface Spot {
  id: string;
  destination: string;
  name: string;
  category: SpotCategory;
  stance: SpotStance;
  recommended_by: string;
  url: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  estimated_cost: number | null;
  estimated_cost_currency: string | null;
  estimated_cost_unit: EstimatedCostUnit | null;
  attributes: Record<string, string>;
  notes: string;
}

export interface Visit {
  id: string;
  trip: string;
  spot: string;
  status: VisitStatus;
  date: string | null;
  end_date: string | null;
  time: string | null;
  sort_order: number;
  verdict: VisitVerdict | null;
  notes: string;
}

export type SpotHistoryGroupKey = 'favorites' | 'untried' | 'done_once' | 'warnings';

export interface SpotWithHistory {
  spot: Spot;
  priorVisits: Visit[];
  latestVerdict: VisitVerdict | null;
  group: SpotHistoryGroupKey;
}

/**
 * Builds the in-app Places route for a Destination detail page.
 */
export function destinationHref(destinationId: string): string {
  return `/destinations/${encodeURIComponent(destinationId)}`;
}

/**
 * Builds the in-app Places deep link to a specific Spot under its Destination.
 */
export function spotHref(destinationId: string, spotId: string): string {
  return `${destinationHref(destinationId)}?spot=${encodeURIComponent(spotId)}`;
}

/**
 * Validates that latitude and longitude are either both null or both valid WGS84 numbers.
 */
export function validateCoordinates(
  lat: number | null,
  lng: number | null,
): string | null {
  if (lat === null && lng === null) return null;
  if (lat === null || lng === null) {
    return 'Latitude and longitude must either both be set or both be left blank.';
  }
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return 'Latitude must be between -90 and 90.';
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return 'Longitude must be between -180 and 180.';
  }
  return null;
}

/**
 * Parses a pasted `"lat, lng"` string (e.g. `"45.4744, -84.6669"`).
 * Returns `{ latitude, longitude }` or `null` if not a valid coordinate pair.
 */
export function parseCoordinatePair(
  raw: string,
): { latitude: number; longitude: number } | null {
  const parts = raw
    .trim()
    .split(/[,\s]+/)
    .filter(Boolean);
  if (parts.length !== 2) return null;
  const latitude = Number(parts[0]);
  const longitude = Number(parts[1]);
  if (validateCoordinates(latitude, longitude) !== null) return null;
  return { latitude, longitude };
}

/**
 * Suggests existing attribute keys used across Spots, prioritizing keys used in the
 * same `category` first.
 */
export function suggestAttributeKeys(spots: Spot[], category?: SpotCategory): string[] {
  const sameCategoryCounts = new Map<string, number>();
  const otherCounts = new Map<string, number>();

  for (const spot of spots) {
    const targetMap = category && spot.category === category ? sameCategoryCounts : otherCounts;
    for (const key of Object.keys(spot.attributes ?? {})) {
      const trimmed = key.trim();
      if (!trimmed) continue;
      targetMap.set(trimmed, (targetMap.get(trimmed) ?? 0) + 1);
    }
  }

  const sameSorted = Array.from(sameCategoryCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k]) => k);

  const sameSet = new Set(sameSorted);
  const otherSorted = Array.from(otherCounts.entries())
    .filter(([k]) => !sameSet.has(k))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k]) => k);

  return [...sameSorted, ...otherSorted];
}

/**
 * Categorizes Spots for a trip's Destinations using prior Visit history:
 * - Warnings: stance === 'avoid' OR latest verdict === 'skip_next_time'
 * - Favorites: latest verdict === 'repeat'
 * - Done Once: latest verdict === 'once' (or visited previously without verdict)
 * - Untried: no prior visited records
 */
export function categorizeDestinationSpots(
  spots: Spot[],
  priorVisits: Visit[],
): Record<SpotHistoryGroupKey, SpotWithHistory[]> {
  const visitsBySpot = new Map<string, Visit[]>();
  for (const visit of priorVisits) {
    const arr = visitsBySpot.get(visit.spot) ?? [];
    arr.push(visit);
    visitsBySpot.set(visit.spot, arr);
  }

  for (const list of visitsBySpot.values()) {
    list.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  }

  const result: Record<SpotHistoryGroupKey, SpotWithHistory[]> = {
    favorites: [],
    untried: [],
    done_once: [],
    warnings: [],
  };

  for (const spot of [...spots].sort((a, b) => a.name.localeCompare(b.name))) {
    const history = visitsBySpot.get(spot.id) ?? [];
    const visitedHistory = history.filter((v) => v.status === 'visited');
    const latestWithVerdict = visitedHistory.find((v) => v.verdict !== null);
    const latestVerdict = latestWithVerdict?.verdict ?? null;

    let group: SpotHistoryGroupKey = 'untried';
    if (spot.stance === 'avoid' || latestVerdict === 'skip_next_time') {
      group = 'warnings';
    } else if (latestVerdict === 'repeat') {
      group = 'favorites';
    } else if (latestVerdict === 'once' || visitedHistory.length > 0) {
      group = 'done_once';
    }

    result[group].push({
      spot,
      priorVisits: history,
      latestVerdict,
      group,
    });
  }

  return result;
}

export interface DestinationLastVisited {
  visited: boolean;
  startDate: string | null;
  endDate: string | null;
}

export interface TripForLastVisited {
  id: string;
  start: string | null;
  end: string | null;
  status: string;
  destinations: string[];
}

/**
 * Computes the most recent visited date (or range) for each Destination from:
 * - `visited` Visits on any Spot belonging to that Destination
 * - `done` or `active` Trips linked to that Destination
 *
 * Returns a map keyed by Destination ID. Destinations with neither have `visited: false`.
 */
export function computeDestinationLastVisited(
  destinations: Destination[],
  spots: Spot[],
  visits: Visit[],
  trips: TripForLastVisited[],
): Map<string, DestinationLastVisited> {
  const result = new Map<string, DestinationLastVisited>();
  for (const d of destinations) {
    result.set(d.id, { visited: false, startDate: null, endDate: null });
  }

  const spotDestById = new Map<string, string>();
  for (const s of spots) {
    spotDestById.set(s.id, s.destination);
  }

  const tripsById = new Map<string, TripForLastVisited>();
  for (const t of trips) {
    tripsById.set(t.id, t);
  }

  const recordCandidate = (
    destId: string,
    startDate: string | null,
    endDate: string | null,
  ) => {
    const current = result.get(destId);
    if (!current) return;

    const candidateKey = endDate ?? startDate;
    const currentKey = current.endDate ?? current.startDate;

    if (!current.visited) {
      result.set(destId, { visited: true, startDate, endDate });
      return;
    }

    if (candidateKey && (!currentKey || candidateKey > currentKey)) {
      result.set(destId, { visited: true, startDate, endDate });
    }
  };

  for (const trip of trips) {
    if (trip.status !== 'done' && trip.status !== 'active') continue;
    for (const destId of trip.destinations) {
      recordCandidate(destId, trip.start, trip.end);
    }
  }

  for (const visit of visits) {
    if (visit.status !== 'visited') continue;
    const destId = spotDestById.get(visit.spot);
    if (!destId) continue;
    const trip = tripsById.get(visit.trip);
    const startDate = visit.date ?? trip?.start ?? null;
    const endDate = visit.date ? visit.end_date : (trip?.end ?? null);
    recordCandidate(destId, startDate, endDate);
  }

  return result;
}
