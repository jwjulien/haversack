export type PlaceCategory =
  | 'area'
  | 'activity'
  | 'restaurant'
  | 'lodging'
  | 'park'
  | 'shop'
  | 'tip'
  | 'other';

export type PlaceStance = 'recommended' | 'avoid' | 'neutral';

export type EstimatedCostUnit = 'total' | 'per_person' | 'per_night';

export type VisitStatus = 'planned' | 'visited' | 'skipped';

export type VisitVerdict = 'repeat' | 'once' | 'skip_next_time';

export interface Destination {
  id: string;
  household?: string;
  shared_editor_households?: string[];
  shared_viewer_households?: string[];
  shared_editors?: string[];
  shared_viewers?: string[];
  name: string;
  category: PlaceCategory;
  stance: PlaceStance;
  tags: string[];
  recommended_by: string;
  url: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  radius_m?: number | null;
  estimated_cost: number | null;
  estimated_cost_currency: string | null;
  estimated_cost_unit: EstimatedCostUnit | null;
  attributes: Record<string, string>;
  notes: string;
  requires_reservation?: boolean;
  booking_lead_value?: number | null;
  booking_lead_unit?: 'days' | 'months' | null;
  booking_open_time?: string | null;
  booking_url?: string;
  booking_notes?: string;
}

export interface Visit {
  id: string;
  trip: string;
  destination: string;
  status: VisitStatus;
  date: string | null;
  time: string | null;
  sort_order: number;
  verdict: VisitVerdict | null;
  latitude?: number | null;
  longitude?: number | null;
  radius_m?: number | null;
  notes: string;
  requires_reservation?: boolean;
  booking_lead_value?: number | null;
  booking_lead_unit?: 'days' | 'months' | null;
  booking_open_time?: string | null;
  book_by?: string | null;
  booking_reminder_dismissed?: boolean;
}

export type PlaceHistoryGroupKey = 'favorites' | 'untried' | 'done_once' | 'warnings';

export interface PlaceWithHistory {
  destination: Destination;
  priorVisits: Visit[];
  latestVerdict: VisitVerdict | null;
  group: PlaceHistoryGroupKey;
}

export interface ResolvedVisitCoordinates {
  latitude: number;
  longitude: number;
  radius_m: number | null;
  isOverride: boolean;
}

/**
 * Resolves effective coordinates for a Visit: uses the Visit's optional overriding
 * `latitude`/`longitude`/`radius_m` when set (e.g. a specific campsite pin),
 * falling back to the linked Destination's coordinates and radius otherwise.
 */
export function resolveVisitCoordinates(
  visit: Pick<Visit, 'latitude' | 'longitude' | 'radius_m'>,
  destination: Pick<Destination, 'latitude' | 'longitude' | 'radius_m'> | null | undefined,
): ResolvedVisitCoordinates | null {
  if (
    visit.latitude !== undefined &&
    visit.latitude !== null &&
    visit.longitude !== undefined &&
    visit.longitude !== null
  ) {
    return {
      latitude: visit.latitude,
      longitude: visit.longitude,
      radius_m: visit.radius_m ?? null,
      isOverride: true,
    };
  }
  if (destination && destination.latitude !== null && destination.longitude !== null) {
    return {
      latitude: destination.latitude,
      longitude: destination.longitude,
      radius_m: destination.radius_m ?? null,
      isOverride: false,
    };
  }
  return null;
}

/**
 * Builds the in-app Places route for a Destination (Place) detail page.
 */
export function destinationHref(destinationId: string): string {
  return `/destinations/${encodeURIComponent(destinationId)}`;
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
 * Normalizes a comma-separated tag string or array into clean, deduplicated tags.
 */
export function normalizePlaceTags(raw: string | readonly string[] | null | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(',');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = String(item ?? '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Suggests existing attribute keys used across Destinations, prioritizing keys used in the
 * same `category` first.
 */
export function suggestAttributeKeys(
  destinations: Destination[],
  category?: PlaceCategory,
): string[] {
  const sameCategoryCounts = new Map<string, number>();
  const otherCounts = new Map<string, number>();

  for (const dest of destinations) {
    const targetMap = category && dest.category === category ? sameCategoryCounts : otherCounts;
    for (const key of Object.keys(dest.attributes ?? {})) {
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
 * Categorizes Places using prior Visit history:
 * - Warnings: stance === 'avoid' OR latest verdict === 'skip_next_time'
 * - Favorites: latest verdict === 'repeat'
 * - Done Once: latest verdict === 'once' (or visited previously without verdict)
 * - Untried: no prior visited records
 */
export function categorizeDestinations(
  destinations: Destination[],
  priorVisits: Visit[],
): Record<PlaceHistoryGroupKey, PlaceWithHistory[]> {
  const visitsByDest = new Map<string, Visit[]>();
  for (const visit of priorVisits) {
    const arr = visitsByDest.get(visit.destination) ?? [];
    arr.push(visit);
    visitsByDest.set(visit.destination, arr);
  }

  for (const list of visitsByDest.values()) {
    list.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  }

  const result: Record<PlaceHistoryGroupKey, PlaceWithHistory[]> = {
    favorites: [],
    untried: [],
    done_once: [],
    warnings: [],
  };

  for (const dest of [...destinations].sort((a, b) => a.name.localeCompare(b.name))) {
    const history = visitsByDest.get(dest.id) ?? [];
    const visitedHistory = history.filter((v) => v.status === 'visited');
    const latestWithVerdict = visitedHistory.find((v) => v.verdict !== null);
    const latestVerdict = latestWithVerdict?.verdict ?? null;

    let group: PlaceHistoryGroupKey = 'untried';
    if (dest.stance === 'avoid' || latestVerdict === 'skip_next_time') {
      group = 'warnings';
    } else if (latestVerdict === 'repeat') {
      group = 'favorites';
    } else if (latestVerdict === 'once' || visitedHistory.length > 0) {
      group = 'done_once';
    }

    result[group].push({
      destination: dest,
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
  firstStartDate: string | null;
  firstEndDate: string | null;
}

export type DestinationSortMode = 'name' | 'last_visited' | 'first_visited';

export interface TripForLastVisited {
  id: string;
  start: string | null;
  end: string | null;
  status: string;
}

export interface LodgingForLastVisited {
  destination: string | null;
  status: string;
  check_in: string;
  check_out: string;
}

/**
 * Computes the most recent and earliest visited dates (or ranges) for each Place from:
 * - `visited` Visits referencing that Place
 * - `stayed` Lodgings referencing that Place
 */
export function computeDestinationLastVisited(
  destinations: Destination[],
  visits: Visit[],
  trips: TripForLastVisited[],
  lodgings: LodgingForLastVisited[] = [],
): Map<string, DestinationLastVisited> {
  const result = new Map<string, DestinationLastVisited>();
  for (const d of destinations) {
    result.set(d.id, {
      visited: false,
      startDate: null,
      endDate: null,
      firstStartDate: null,
      firstEndDate: null,
    });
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

    const latestCandidateKey = endDate ?? startDate;
    const latestCurrentKey = current.endDate ?? current.startDate;
    const earliestCandidateKey = startDate ?? endDate;
    const earliestCurrentKey = current.firstStartDate ?? current.firstEndDate;

    if (!current.visited) {
      result.set(destId, {
        visited: true,
        startDate,
        endDate,
        firstStartDate: startDate,
        firstEndDate: endDate,
      });
      return;
    }

    let nextStart = current.startDate;
    let nextEnd = current.endDate;
    if (latestCandidateKey && (!latestCurrentKey || latestCandidateKey > latestCurrentKey)) {
      nextStart = startDate;
      nextEnd = endDate;
    }

    let nextFirstStart = current.firstStartDate;
    let nextFirstEnd = current.firstEndDate;
    if (
      earliestCandidateKey &&
      (!earliestCurrentKey || earliestCandidateKey < earliestCurrentKey)
    ) {
      nextFirstStart = startDate;
      nextFirstEnd = endDate;
    }

    result.set(destId, {
      visited: true,
      startDate: nextStart,
      endDate: nextEnd,
      firstStartDate: nextFirstStart,
      firstEndDate: nextFirstEnd,
    });
  };

  for (const visit of visits) {
    if (visit.status !== 'visited') continue;
    const trip = tripsById.get(visit.trip);
    const startDate = visit.date ?? trip?.start ?? null;
    const endDate = visit.date ? null : (trip?.end ?? null);
    recordCandidate(visit.destination, startDate, endDate);
  }

  for (const lodging of lodgings) {
    if (lodging.status !== 'stayed' || !lodging.destination) continue;
    recordCandidate(lodging.destination, lodging.check_in || null, lodging.check_out || null);
  }

  return result;
}

/**
 * Sorts Places alphabetically (`name`), by most recent visit (`last_visited`, descending),
 * or by earliest visit (`first_visited`, ascending). Undated visited Places sort after
 * dated ones, and unvisited Places sort last (alphabetically within each tier).
 */
export function sortDestinations(
  destinations: Destination[],
  visitSummaryById: Map<string, DestinationLastVisited>,
  mode: DestinationSortMode,
): Destination[] {
  const copy = [...destinations];
  if (mode === 'name') {
    return copy.sort((a, b) => a.name.localeCompare(b.name));
  }

  const tierAndKey = (d: Destination): [number, string] => {
    const info = visitSummaryById.get(d.id);
    if (!info?.visited) return [2, ''];
    const key =
      mode === 'last_visited'
        ? (info.endDate ?? info.startDate)
        : (info.firstStartDate ?? info.firstEndDate);
    if (!key) return [1, ''];
    return [0, key];
  };

  return copy.sort((a, b) => {
    const [tierA, keyA] = tierAndKey(a);
    const [tierB, keyB] = tierAndKey(b);
    if (tierA !== tierB) return tierA - tierB;
    if (tierA === 0 && keyA !== keyB) {
      return mode === 'last_visited' ? keyB.localeCompare(keyA) : keyA.localeCompare(keyB);
    }
    return a.name.localeCompare(b.name);
  });
}

export interface TripPlaceQuickSearchResult {
  matches: Array<{
    destination: Destination;
    alreadyOnTrip: boolean;
  }>;
  exactMatchExists: boolean;
}

/**
 * Unified 1-click search across all saved Places (matching name, tags, category, or notes),
 * prioritizing unadded Places and prefix matches.
 */
export function searchDestinationsForTrip(
  query: string,
  allDestinations: readonly Destination[],
  tripVisitDestIds: ReadonlySet<string>,
  maxResults = 10,
): TripPlaceQuickSearchResult {
  const q = query.trim().toLowerCase();
  const exactMatchExists =
    !q || allDestinations.some((d) => d.name.trim().toLowerCase() === q);

  const matches = allDestinations
    .filter((d) => {
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        d.notes.toLowerCase().includes(q)
      );
    })
    .map((destination) => ({
      destination,
      alreadyOnTrip: tripVisitDestIds.has(destination.id),
      startsWith: q ? destination.name.toLowerCase().startsWith(q) : false,
    }))
    .sort((a, b) => {
      if (a.alreadyOnTrip !== b.alreadyOnTrip) return a.alreadyOnTrip ? 1 : -1;
      if (a.startsWith !== b.startsWith) return a.startsWith ? -1 : 1;
      return a.destination.name.localeCompare(b.destination.name);
    })
    .slice(0, maxResults)
    .map(({ destination, alreadyOnTrip }) => ({ destination, alreadyOnTrip }));

  return { matches, exactMatchExists };
}
