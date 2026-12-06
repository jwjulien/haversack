import { addDaysIso } from './derived';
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

export interface LegacyPlacesDataset {
  places: LegacyPlaceRow[];
  trips: LegacyTripRow[];
  visits: LegacyVisitRow[];
  activities: LegacyActivityRow[];
  imageCount: number;
}

export interface LegacyImportOptions {
  skipMigrated: boolean;
  groupAuSableSites: boolean;
  importStandaloneVisits: boolean;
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
}

export interface PlannedVisit {
  tripKey: string;
  spotKey: string;
  date: string | null;
  end_date: string | null;
  time: string | null;
  sort_order: number;
  notes: string;
}

export interface LegacyImportPlan {
  destinations: PlannedDestination[];
  spots: PlannedSpot[];
  trips: PlannedTrip[];
  visits: PlannedVisit[];
  skippedMigratedPlaces: number;
  skippedMigratedActivities: number;
  deferredImagesCount: number;
}

const AU_SABLE_SITE_RE = /^Au Sable Camping\s*-\s*(.+)$/i;
const MIGRATED_RE = /\*?migrated\*?/i;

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

  return {
    places: (tables.get('places') ?? []) as LegacyPlaceRow[],
    trips: (tables.get('trips') ?? []) as LegacyTripRow[],
    visits: (tables.get('visits') ?? []) as LegacyVisitRow[],
    activities: (tables.get('activities') ?? []) as LegacyActivityRow[],
    imageCount: (tables.get('images') ?? []).length,
  };
}

function normalizeIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function computeEndDate(startIso: string | null, lengthRaw: string | number | null): string | null {
  if (!startIso) return null;
  const days = Number(lengthRaw);
  if (!Number.isFinite(days) || days <= 1) return null;
  return addDaysIso(startIso, Math.trunc(days) - 1);
}

/**
 * Builds a deterministic, dry-runnable import plan from a legacy Places dataset.
 */
export function buildLegacyImportPlan(
  dataset: LegacyPlacesDataset,
  options: LegacyImportOptions,
): LegacyImportPlan {
  const destinationsByKey = new Map<string, PlannedDestination>();
  const spotsByKey = new Map<string, PlannedSpot>();
  const placeIdToSpotKey = new Map<string, string>();
  const placeIdToDestKey = new Map<string, string>();

  let skippedMigratedPlaces = 0;
  let skippedMigratedActivities = 0;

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

  // Group legacy visits by idTrip
  const tripsById = new Map(dataset.trips.map((t) => [String(t.id), t]));
  const plannedTripsByKey = new Map<string, PlannedTrip>();
  const plannedVisits: PlannedVisit[] = [];
  const visitIdToContext = new Map<
    string,
    { tripKey: string; destKey: string; date: string | null }
  >();

  // Create planned multi-stop trips first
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
    });
  }

  const visitCounterByTrip = new Map<string, number>();

  for (const visit of dataset.visits) {
    const placeId = String(visit.idPlace ?? '');
    const destKey = placeIdToDestKey.get(placeId);
    const spotKey = placeIdToSpotKey.get(placeId);
    if (!destKey || !spotKey) continue;

    const dest = destinationsByKey.get(destKey)!;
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

    let tripKey: string;
    if (visit.idTrip && tripsById.has(String(visit.idTrip))) {
      tripKey = `trip:legacy:${visit.idTrip}`;
    } else if (options.importStandaloneVisits) {
      tripKey = `trip:visit:${visit.id}`;
      const label = dateIso ? `${dateIso} – ${dest.name}` : dest.name;
      plannedTripsByKey.set(tripKey, {
        key: tripKey,
        name: label,
        start: dateIso,
        end: endDateIso ?? dateIso,
        notes: '',
        destinationKeys: [destKey],
        isStandalone: true,
      });
    } else {
      continue;
    }

    const trip = plannedTripsByKey.get(tripKey)!;
    if (!trip.destinationKeys.includes(destKey)) {
      trip.destinationKeys.push(destKey);
    }
    if (dateIso) {
      if (!trip.start || dateIso < trip.start) trip.start = dateIso;
      const visitEnd = endDateIso ?? dateIso;
      if (!trip.end || visitEnd > trip.end) trip.end = visitEnd;
    }

    const nextOrder = (visitCounterByTrip.get(tripKey) ?? 0) + 1;
    visitCounterByTrip.set(tripKey, nextOrder);

    plannedVisits.push({
      tripKey,
      spotKey: resolvedSpotKey,
      date: dateIso,
      end_date: endDateIso,
      time: visit.time ? String(visit.time).trim() : null,
      sort_order: nextOrder,
      notes: cleanedNotes,
    });

    visitIdToContext.set(String(visit.id), { tripKey, destKey, date: dateIso });
  }

  // Map legacy activities -> activity Spots + Visits on the parent Trip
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

    const nextOrder = (visitCounterByTrip.get(ctx.tripKey) ?? 0) + 1;
    visitCounterByTrip.set(ctx.tripKey, nextOrder);

    plannedVisits.push({
      tripKey: ctx.tripKey,
      spotKey,
      date: normalizeIsoDate(act.date) ?? ctx.date,
      end_date: null,
      time: null,
      sort_order: nextOrder,
      notes: (act.description ?? '').replace(/\r\n/g, '\n').trim(),
    });
  }

  return {
    destinations: Array.from(destinationsByKey.values()),
    spots: Array.from(spotsByKey.values()),
    trips: Array.from(plannedTripsByKey.values()),
    visits: plannedVisits,
    skippedMigratedPlaces,
    skippedMigratedActivities,
    deferredImagesCount: dataset.imageCount,
  };
}
