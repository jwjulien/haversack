import { addDaysIso, parseIsoDateUtc } from './derived';
import { validateCoordinates, type SpotCategory } from './places';

export interface LegacyPlaceRow {
  id: string;
  title: string;
  description: string | null;
  longitude: string | number | null;
  latitude: string | number | null;
}

export interface LegacyTripRow {
  id: string;
  title: string;
  notes: string | null;
}

export interface LegacyVisitRow {
  id: string;
  idPlace: string;
  date: string | null;
  length: string | number | null;
  notes: string | null;
  idTrip: string | null;
  longitude: string | number | null;
  latitude: string | number | null;
  time: string | null;
}

export interface LegacyActivityRow {
  id: string;
  idVisit: string;
  title: string;
  description: string | null;
  date: string | null;
}

export interface LegacyImageRow {
  id: string;
  idVisit: string | null;
  idActivity: string | null;
  filename: string | null;
  caption: string | null;
}

export interface LegacyPlacesDataset {
  places: LegacyPlaceRow[];
  trips: LegacyTripRow[];
  visits: LegacyVisitRow[];
  activities: LegacyActivityRow[];
  images: LegacyImageRow[];
  imageCount: number;
}

export interface LegacyImportOptions {
  skipMigrated: boolean;
  groupAuSableSites: boolean;
  importStandaloneVisits: boolean;
  /** Attach unassigned visits (`idTrip = null`) to overlapping/nearby legacy trips. Default: true. */
  attachOrphansToTrips?: boolean;
  /** Merge remaining nearby standalone visits into multi-stop trips. Default: true. */
  clusterStandaloneVisits?: boolean;
  /** Maximum day gap allowed when attaching orphans or clustering standalone visits. Default: 1. */
  clusterGapDays?: number;
}

export interface PlannedDestination {
  key: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  notes: string;
}

export interface PlannedSpot {
  key: string;
  destinationKey: string;
  name: string;
  category: SpotCategory;
  latitude: number | null;
  longitude: number | null;
  attributes: Record<string, string>;
  notes: string;
}

export interface PlannedTrip {
  key: string;
  name: string;
  start: string | null;
  end: string | null;
  notes: string;
  destinationKeys: string[];
  isStandalone: boolean;
  /** True when synthesized by clustering 2+ unassigned visits. */
  isClustered: boolean;
  /** Number of visits planned on this trip (filled after visit & activity planning). */
  visitCount: number;
}

export interface PlannedVisit {
  key: string;
  tripKey: string;
  spotKey: string;
  date: string | null;
  end_date: string | null;
  time: string | null;
  sort_order: number;
  notes: string;
}

export interface PlannedPhoto {
  key: string;
  tripKey: string;
  visitKey: string;
  filename: string;
  caption: string;
}

export interface LegacyImportPlan {
  destinations: PlannedDestination[];
  spots: PlannedSpot[];
  trips: PlannedTrip[];
  visits: PlannedVisit[];
  photos: PlannedPhoto[];
  skippedMigratedPlaces: number;
  skippedMigratedActivities: number;
  attachedOrphanVisitsCount: number;
  deferredImagesCount: number;
}

const AU_SABLE_SITE_RE = /^Au Sable Camping\s*-\s*(.+)$/i;
const MIGRATED_RE = /\*?migrated\*?/i;
const MAX_CAPTION_LEN = 500;

function parseCoordPair(
  latRaw: string | number | null | undefined,
  lngRaw: string | number | null | undefined,
): { latitude: number | null; longitude: number | null } {
  if (latRaw === null || latRaw === undefined || latRaw === '') {
    return { latitude: null, longitude: null };
  }
  if (lngRaw === null || lngRaw === undefined || lngRaw === '') {
    return { latitude: null, longitude: null };
  }
  const latitude = Number(latRaw);
  const longitude = Number(lngRaw);
  if (validateCoordinates(latitude, longitude) !== null) {
    return { latitude: null, longitude: null };
  }
  if (latitude === 0 && longitude === 0) {
    return { latitude: null, longitude: null };
  }
  return { latitude, longitude };
}

/**
 * Extracts key-value attributes from legacy campsite notes, supporting both:
 * 1. Leading `Key: Value` lines (e.g. `Site: 64W`)
 * 2. Markdown definition-list blocks (`Shade\n:    Partial`)
 * Returns extracted attributes plus the remaining narrative prose.
 */
export function extractAttributesFromNotes(raw: string | null | undefined): {
  attributes: Record<string, string>;
  cleanedNotes: string;
} {
  if (!raw) return { attributes: {}, cleanedNotes: '' };

  const normalized = raw.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const attributes: Record<string, string> = {};
  const keptLines: string[] = [];

  // Pass 1: strip leading `Key: Value` header block if 2+ consecutive key-value lines appear at top
  let startIdx = 0;
  const leadingPairs: Array<[string, string]> = [];
  const kvLineRe = /^([A-Za-z][A-Za-z0-9 /()-]{1,28}):\s+(.+)$/;

  let probe = 0;
  while (probe < lines.length) {
    const trimmed = lines[probe].trim();
    if (!trimmed) {
      if (leadingPairs.length > 0) break;
      probe++;
      continue;
    }
    const m = kvLineRe.exec(trimmed);
    if (m && !m[2].startsWith('//')) {
      leadingPairs.push([m[1].trim(), m[2].trim()]);
      probe++;
    } else {
      break;
    }
  }

  if (leadingPairs.length >= 2) {
    for (const [k, v] of leadingPairs) {
      attributes[k] = v;
    }
    startIdx = probe;
  }

  // Pass 2: parse Markdown definition-list blocks (`Key\n:    Value`)
  let i = startIdx;
  while (i < lines.length) {
    const current = lines[i].trim();
    const next = i + 1 < lines.length ? lines[i + 1] : '';
    const defMatch = /^:\s+(.+)$/.exec(next.trim());

    if (
      current &&
      current.length <= 32 &&
      !current.endsWith('.') &&
      !current.includes(':') &&
      defMatch
    ) {
      attributes[current] = defMatch[1].trim();
      i += 2;
      continue;
    }

    keptLines.push(lines[i]);
    i++;
  }

  const cleanedNotes = keptLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { attributes, cleanedNotes };
}

/**
 * Parses a phpMyAdmin JSON export (`tools_places.json`) into typed legacy table arrays.
 */
export function parsePhpMyAdminPlacesJson(jsonText: string): LegacyPlacesDataset {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('File is not valid JSON.');
  }

  if (!Array.isArray(parsed)) {
    throw new Error('Expected a phpMyAdmin JSON export array.');
  }

  const tables = new Map<string, unknown[]>();
  for (const entry of parsed) {
    if (
      entry &&
      typeof entry === 'object' &&
      (entry as { type?: string }).type === 'table' &&
      typeof (entry as { name?: string }).name === 'string'
    ) {
      const data = (entry as { data?: unknown[] }).data;
      tables.set((entry as { name: string }).name, Array.isArray(data) ? data : []);
    }
  }

  if (!tables.has('places') && !tables.has('visits')) {
    throw new Error('Could not find "places" or "visits" tables in this JSON export.');
  }

  const images = (tables.get('images') ?? []) as LegacyImageRow[];

  return {
    places: (tables.get('places') ?? []) as LegacyPlaceRow[],
    trips: (tables.get('trips') ?? []) as LegacyTripRow[],
    visits: (tables.get('visits') ?? []) as LegacyVisitRow[],
    activities: (tables.get('activities') ?? []) as LegacyActivityRow[],
    images,
    imageCount: images.length,
  };
}

function normalizeIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

/**
 * Converts legacy `visits.length` (stored as nights) to an ISO `end_date` (checkout date).
 * - `null`, `''`, or `<= 0`: single-day stop → `null`
 * - `>= 1`: overnight stay of `N` nights → `addDaysIso(startIso, Math.trunc(N))`
 */
export function computeEndDate(
  startIso: string | null,
  lengthRaw: string | number | null,
): string | null {
  if (!startIso) return null;
  if (lengthRaw === null || lengthRaw === undefined || lengthRaw === '') return null;
  const nights = Number(lengthRaw);
  if (!Number.isFinite(nights) || nights < 1) return null;
  return addDaysIso(startIso, Math.trunc(nights));
}

function parseNights(lengthRaw: string | number | null): number {
  if (lengthRaw === null || lengthRaw === undefined || lengthRaw === '') return 0;
  const n = Number(lengthRaw);
  return Number.isFinite(n) && n >= 1 ? Math.trunc(n) : 0;
}

function diffDaysIso(startIso: string, endIso: string): number | null {
  const a = parseIsoDateUtc(startIso);
  const b = parseIsoDateUtc(endIso);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86_400_000);
}

/**
 * Distance in days between two inclusive ISO date ranges `[aStart, aEnd]` and `[bStart, bEnd]`.
 * Returns 0 if they overlap or touch on the same day.
 */
function rangeGapDays(aStart: string, aEnd: string, bStart: string, bEnd: string): number {
  if (aEnd < bStart) {
    return diffDaysIso(aEnd, bStart) ?? Number.POSITIVE_INFINITY;
  }
  if (bEnd < aStart) {
    return diffDaysIso(bEnd, aStart) ?? Number.POSITIVE_INFINITY;
  }
  return 0;
}

interface PreparedVisit {
  seq: number;
  legacyId: string;
  visitKey: string;
  destKey: string;
  spotKey: string;
  date: string | null;
  end_date: string | null;
  nights: number;
  time: string | null;
  notes: string;
  explicitTripKey: string | null;
}

/**
 * Builds a deterministic, dry-runnable import plan from a legacy Places dataset.
 */
export function buildLegacyImportPlan(
  dataset: LegacyPlacesDataset,
  options: LegacyImportOptions,
): LegacyImportPlan {
  const attachOrphans = options.attachOrphansToTrips ?? true;
  const clusterStandalone = options.clusterStandaloneVisits ?? true;
  const gapDays = Math.max(0, Math.trunc(options.clusterGapDays ?? 1));

  const destinationsByKey = new Map<string, PlannedDestination>();
  const spotsByKey = new Map<string, PlannedSpot>();
  const placeIdToSpotKey = new Map<string, string>();
  const placeIdToDestKey = new Map<string, string>();

  let skippedMigratedPlaces = 0;
  let skippedMigratedActivities = 0;
  let attachedOrphanVisitsCount = 0;

  // Locate or prepare the canonical Au Sable Camping destination if grouping is enabled.
  const auSableRoot = dataset.places.find(
    (p) => p.title.trim().toLowerCase() === 'au sable camping',
  );
  const auSableDestKey = 'dest:au_sable_camping';

  const ensureDestination = (
    key: string,
    name: string,
    coords: { latitude: number | null; longitude: number | null },
    notes: string,
  ): PlannedDestination => {
    const existing = destinationsByKey.get(key);
    if (existing) return existing;
    const dest: PlannedDestination = {
      key,
      name,
      latitude: coords.latitude,
      longitude: coords.longitude,
      notes,
    };
    destinationsByKey.set(key, dest);
    return dest;
  };

  for (const place of dataset.places) {
    const title = String(place.title ?? '').trim();
    if (!title) continue;

    if (options.skipMigrated && MIGRATED_RE.test(title)) {
      skippedMigratedPlaces++;
      continue;
    }

    const coords = parseCoordPair(place.latitude, place.longitude);
    const { attributes, cleanedNotes } = extractAttributesFromNotes(place.description);

    const auSableMatch = options.groupAuSableSites ? AU_SABLE_SITE_RE.exec(title) : null;
    if (auSableMatch) {
      const rootCoords = auSableRoot
        ? parseCoordPair(auSableRoot.latitude, auSableRoot.longitude)
        : coords;
      ensureDestination(
        auSableDestKey,
        'Au Sable Camping',
        rootCoords,
        auSableRoot?.description?.trim() ?? '',
      );

      const siteLabel = `Site ${auSableMatch[1].trim()}`;
      const spotKey = `spot:place:${place.id}`;
      spotsByKey.set(spotKey, {
        key: spotKey,
        destinationKey: auSableDestKey,
        name: siteLabel,
        category: 'lodging',
        latitude: coords.latitude,
        longitude: coords.longitude,
        attributes: { Site: auSableMatch[1].trim(), ...attributes },
        notes: cleanedNotes,
      });
      placeIdToDestKey.set(String(place.id), auSableDestKey);
      placeIdToSpotKey.set(String(place.id), spotKey);
      continue;
    }

    const isAuSableRoot =
      options.groupAuSableSites && title.toLowerCase() === 'au sable camping';
    const destKey = isAuSableRoot ? auSableDestKey : `dest:place:${place.id}`;

    ensureDestination(destKey, title, coords, cleanedNotes);

    const spotKey = `spot:place:${place.id}`;
    spotsByKey.set(spotKey, {
      key: spotKey,
      destinationKey: destKey,
      name: title,
      category: Object.keys(attributes).length > 0 ? 'lodging' : 'other',
      latitude: null, // Inherits parent Destination coordinates
      longitude: null,
      attributes,
      notes: '',
    });

    placeIdToDestKey.set(String(place.id), destKey);
    placeIdToSpotKey.set(String(place.id), spotKey);
  }

  // Initialize explicit legacy trips
  const tripsById = new Map(dataset.trips.map((t) => [String(t.id), t]));
  const plannedTripsByKey = new Map<string, PlannedTrip>();

  for (const trip of dataset.trips) {
    const tripKey = `trip:legacy:${trip.id}`;
    plannedTripsByKey.set(tripKey, {
      key: tripKey,
      name: String(trip.title ?? '').trim() || `Legacy Trip #${trip.id}`,
      start: null,
      end: null,
      notes: (trip.notes ?? '').replace(/\r\n/g, '\n').trim(),
      destinationKeys: [],
      isStandalone: false,
      isClustered: false,
      visitCount: 0,
    });
  }

  // Prepare normalized visits
  const preparedVisits: PreparedVisit[] = [];
  let visitSeq = 0;

  for (const visit of dataset.visits) {
    const placeId = String(visit.idPlace ?? '');
    const destKey = placeIdToDestKey.get(placeId);
    const spotKey = placeIdToSpotKey.get(placeId);
    if (!destKey || !spotKey) continue;

    const dateIso = normalizeIsoDate(visit.date);
    const endDateIso = computeEndDate(dateIso, visit.length);
    const { attributes, cleanedNotes } = extractAttributesFromNotes(visit.notes);

    // If visit notes contain a Site: header on Au Sable Camping root, merge attributes into a site Spot
    let resolvedSpotKey = spotKey;
    if (options.groupAuSableSites && destKey === auSableDestKey && attributes.Site) {
      const siteSpotKey = `spot:ausable_site:${attributes.Site.toLowerCase()}`;
      if (!spotsByKey.has(siteSpotKey)) {
        const visitCoords = parseCoordPair(visit.latitude, visit.longitude);
        spotsByKey.set(siteSpotKey, {
          key: siteSpotKey,
          destinationKey: auSableDestKey,
          name: `Site ${attributes.Site}`,
          category: 'lodging',
          latitude: visitCoords.latitude,
          longitude: visitCoords.longitude,
          attributes,
          notes: '',
        });
      }
      resolvedSpotKey = siteSpotKey;
    }

    const explicitTripKey =
      visit.idTrip && tripsById.has(String(visit.idTrip))
        ? `trip:legacy:${visit.idTrip}`
        : null;

    preparedVisits.push({
      seq: visitSeq++,
      legacyId: String(visit.id),
      visitKey: `visit:legacy:${visit.id}`,
      destKey,
      spotKey: resolvedSpotKey,
      date: dateIso,
      end_date: endDateIso,
      nights: parseNights(visit.length),
      time: visit.time ? String(visit.time).trim() : null,
      notes: cleanedNotes,
      explicitTripKey,
    });
  }

  const visitIdToContext = new Map<
    string,
    { tripKey: string; visitKey: string; destKey: string; date: string | null }
  >();
  const rawPlannedVisits: Array<
    Omit<PlannedVisit, 'sort_order'> & { isActivity: boolean; seq: number }
  > = [];

  const attachVisitToTrip = (trip: PlannedTrip, v: PreparedVisit) => {
    if (!trip.destinationKeys.includes(v.destKey)) {
      trip.destinationKeys.push(v.destKey);
    }
    if (v.date) {
      if (!trip.start || v.date < trip.start) trip.start = v.date;
      const visitEnd = v.end_date ?? v.date;
      if (!trip.end || visitEnd > trip.end) trip.end = visitEnd;
    }

    rawPlannedVisits.push({
      key: v.visitKey,
      tripKey: trip.key,
      spotKey: v.spotKey,
      date: v.date,
      end_date: v.end_date,
      time: v.time,
      notes: v.notes,
      isActivity: false,
      seq: v.seq,
    });

    visitIdToContext.set(v.legacyId, {
      tripKey: trip.key,
      visitKey: v.visitKey,
      destKey: v.destKey,
      date: v.date,
    });
  };

  // Pass 1: Explicit legacy trips
  const orphanVisits: PreparedVisit[] = [];
  for (const v of preparedVisits) {
    if (v.explicitTripKey) {
      const trip = plannedTripsByKey.get(v.explicitTripKey)!;
      attachVisitToTrip(trip, v);
    } else {
      orphanVisits.push(v);
    }
  }

  // Snapshot explicit trip spans (before orphan attachment expands them) so matching is deterministic
  const explicitTripsWithDates = Array.from(plannedTripsByKey.values()).filter(
    (t) => !t.isStandalone && t.start && t.end,
  );

  // Pass 2: Attach orphan visits that overlap or sit within `gapDays` of an explicit legacy trip
  const remainingOrphans: PreparedVisit[] = [];
  for (const v of orphanVisits) {
    if (attachOrphans && v.date) {
      const vEnd = v.end_date ?? v.date;
      let bestTrip: PlannedTrip | null = null;
      let bestGap = Number.POSITIVE_INFINITY;

      for (const trip of explicitTripsWithDates) {
        const gap = rangeGapDays(v.date, vEnd, trip.start!, trip.end!);
        if (gap <= gapDays && gap < bestGap) {
          bestGap = gap;
          bestTrip = trip;
        }
      }

      if (bestTrip) {
        attachVisitToTrip(bestTrip, v);
        attachedOrphanVisitsCount++;
        continue;
      }
    }
    remainingOrphans.push(v);
  }

  // Pass 3: Standalone visits (either clustered by date proximity or 1 trip per visit)
  if (options.importStandaloneVisits) {
    const datedOrphans = remainingOrphans.filter((v) => v.date !== null);
    const undatedOrphans = remainingOrphans.filter((v) => v.date === null);

    if (clusterStandalone && datedOrphans.length > 0) {
      const sorted = [...datedOrphans].sort((a, b) => {
        const cmpDate = (a.date ?? '').localeCompare(b.date ?? '');
        if (cmpDate !== 0) return cmpDate;
        const cmpEnd = (a.end_date ?? a.date ?? '').localeCompare(b.end_date ?? b.date ?? '');
        if (cmpEnd !== 0) return cmpEnd;
        return a.seq - b.seq;
      });

      const clusters: Array<{ start: string; end: string; visits: PreparedVisit[] }> = [];
      for (const v of sorted) {
        const vStart = v.date!;
        const vEnd = v.end_date ?? vStart;
        const current = clusters[clusters.length - 1];

        const clusterLimit = current ? addDaysIso(current.end, gapDays) : null;
        if (current && clusterLimit && vStart <= clusterLimit) {
          current.visits.push(v);
          if (vEnd > current.end) current.end = vEnd;
        } else {
          clusters.push({ start: vStart, end: vEnd, visits: [v] });
        }
      }

      for (const cluster of clusters) {
        const isMulti = cluster.visits.length > 1;
        const tripKey = isMulti
          ? `trip:cluster:${cluster.start}:${cluster.visits[0].legacyId}`
          : `trip:visit:${cluster.visits[0].legacyId}`;

        // Rank unique destinations by total nights spent (descending), then first appearance
        const nightsByDest = new Map<string, number>();
        const destOrder: string[] = [];
        for (const v of cluster.visits) {
          if (!nightsByDest.has(v.destKey)) {
            nightsByDest.set(v.destKey, 0);
            destOrder.push(v.destKey);
          }
          nightsByDest.set(v.destKey, (nightsByDest.get(v.destKey) ?? 0) + v.nights);
        }
        destOrder.sort((a, b) => (nightsByDest.get(b) ?? 0) - (nightsByDest.get(a) ?? 0));

        const destNames = destOrder.map((dk) => destinationsByKey.get(dk)?.name ?? 'Place');
        let tripName: string;
        if (destNames.length === 1) {
          tripName = `${cluster.start} – ${destNames[0]}`;
        } else if (destNames.length === 2) {
          tripName = `${cluster.start} – ${destNames[0]} & ${destNames[1]}`;
        } else {
          tripName = `${cluster.start} – ${destNames[0]} (+${destNames.length - 1} more)`;
        }

        const trip: PlannedTrip = {
          key: tripKey,
          name: tripName,
          start: cluster.start,
          end: cluster.end,
          notes: '',
          destinationKeys: [],
          isStandalone: true,
          isClustered: isMulti,
          visitCount: 0,
        };
        plannedTripsByKey.set(tripKey, trip);

        for (const v of cluster.visits) {
          attachVisitToTrip(trip, v);
        }
      }
    } else {
      for (const v of datedOrphans) {
        const dest = destinationsByKey.get(v.destKey)!;
        const tripKey = `trip:visit:${v.legacyId}`;
        const trip: PlannedTrip = {
          key: tripKey,
          name: `${v.date} – ${dest.name}`,
          start: v.date,
          end: v.end_date ?? v.date,
          notes: '',
          destinationKeys: [],
          isStandalone: true,
          isClustered: false,
          visitCount: 0,
        };
        plannedTripsByKey.set(tripKey, trip);
        attachVisitToTrip(trip, v);
      }
    }

    for (const v of undatedOrphans) {
      const dest = destinationsByKey.get(v.destKey)!;
      const tripKey = `trip:visit:${v.legacyId}`;
      const trip: PlannedTrip = {
        key: tripKey,
        name: dest.name,
        start: null,
        end: null,
        notes: '',
        destinationKeys: [],
        isStandalone: true,
        isClustered: false,
        visitCount: 0,
      };
      plannedTripsByKey.set(tripKey, trip);
      attachVisitToTrip(trip, v);
    }
  }

  // Pass 4: Map legacy activities -> activity Spots + Visits on the parent Trip
  const activityIdToContext = new Map<string, { tripKey: string; visitKey: string }>();
  let activitySeq = 0;

  for (const act of dataset.activities) {
    const title = String(act.title ?? '').trim();
    if (!title) continue;
    if (options.skipMigrated && MIGRATED_RE.test(title)) {
      skippedMigratedActivities++;
      continue;
    }

    const ctx = visitIdToContext.get(String(act.idVisit));
    if (!ctx) continue;

    const spotKey = `spot:activity:${ctx.destKey}:${title.toLowerCase()}`;
    if (!spotsByKey.has(spotKey)) {
      spotsByKey.set(spotKey, {
        key: spotKey,
        destinationKey: ctx.destKey,
        name: title,
        category: 'activity',
        latitude: null,
        longitude: null,
        attributes: {},
        notes: '',
      });
    }

    const visitKey = `visit:activity:${act.id}`;
    rawPlannedVisits.push({
      key: visitKey,
      tripKey: ctx.tripKey,
      spotKey,
      date: normalizeIsoDate(act.date) ?? ctx.date,
      end_date: null,
      time: null,
      notes: (act.description ?? '').replace(/\r\n/g, '\n').trim(),
      isActivity: true,
      seq: activitySeq++,
    });

    activityIdToContext.set(String(act.id), {
      tripKey: ctx.tripKey,
      visitKey,
    });
  }

  // Pass 5: Assign chronological sort_order within each trip and update trip.visitCount
  const visitsByTrip = new Map<
    string,
    Array<Omit<PlannedVisit, 'sort_order'> & { isActivity: boolean; seq: number }>
  >();
  for (const rv of rawPlannedVisits) {
    const list = visitsByTrip.get(rv.tripKey) ?? [];
    list.push(rv);
    visitsByTrip.set(rv.tripKey, list);
  }

  const plannedVisits: PlannedVisit[] = [];
  for (const [tripKey, list] of visitsByTrip.entries()) {
    list.sort((a, b) => {
      const da = a.date ?? '9999-99-99';
      const db = b.date ?? '9999-99-99';
      if (da !== db) return da.localeCompare(db);
      const ta = a.time ?? '99:99:99';
      const tb = b.time ?? '99:99:99';
      if (ta !== tb) return ta.localeCompare(tb);
      if (a.isActivity !== b.isActivity) return a.isActivity ? 1 : -1;
      return a.seq - b.seq;
    });

    const trip = plannedTripsByKey.get(tripKey);
    if (trip) trip.visitCount = list.length;

    list.forEach((rv, idx) => {
      plannedVisits.push({
        key: rv.key,
        tripKey: rv.tripKey,
        spotKey: rv.spotKey,
        date: rv.date,
        end_date: rv.end_date,
        time: rv.time,
        sort_order: idx + 1,
        notes: rv.notes,
      });
    });
  }

  // Pass 6: Map legacy images -> PlannedPhotos (prefer activity Visit, fall back to parent Visit)
  const plannedPhotos: PlannedPhoto[] = [];
  for (const img of dataset.images) {
    const filename = String(img.filename ?? '').trim();
    if (!filename) continue;

    const actCtx =
      img.idActivity !== null && img.idActivity !== undefined && img.idActivity !== ''
        ? activityIdToContext.get(String(img.idActivity))
        : undefined;
    const visitCtx =
      img.idVisit !== null && img.idVisit !== undefined && img.idVisit !== ''
        ? visitIdToContext.get(String(img.idVisit))
        : undefined;

    const target = actCtx ?? visitCtx;
    if (!target) continue;

    const caption = (img.caption ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_CAPTION_LEN);
    plannedPhotos.push({
      key: `photo:legacy:${img.id}`,
      tripKey: target.tripKey,
      visitKey: target.visitKey,
      filename,
      caption,
    });
  }

  return {
    destinations: Array.from(destinationsByKey.values()),
    spots: Array.from(spotsByKey.values()),
    trips: Array.from(plannedTripsByKey.values()),
    visits: plannedVisits,
    photos: plannedPhotos,
    skippedMigratedPlaces,
    skippedMigratedActivities,
    attachedOrphanVisitsCount,
    deferredImagesCount: dataset.imageCount,
  };
}
