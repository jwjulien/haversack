import type { LegacyImportPlan } from '@/engine';
import {
  createDestination,
  createSpot,
  createVisit,
  listDestinations,
  listSpots,
  listVisits,
} from './pb-places';
import { createTripWithEntries, listTrips } from './pb-trips';

export interface ImportProgress {
  step: string;
  done: number;
  total: number;
}

export interface LegacyImportResult {
  created: {
    destinations: number;
    spots: number;
    trips: number;
    visits: number;
  };
  skippedExisting: {
    destinations: number;
    spots: number;
    trips: number;
    visits: number;
  };
}

/**
 * Executes a LegacyImportPlan idempotently against PocketBase.
 * Reuses existing records matched by normalized name / trip+start / trip+spot+date.
 */
export async function executeLegacyImport(
  plan: LegacyImportPlan,
  memberIds: string[],
  onProgress?: (progress: ImportProgress) => void,
): Promise<LegacyImportResult> {
  if (memberIds.length === 0) {
    throw new Error('Select at least one household member for imported trips.');
  }

  const totalOps =
    plan.destinations.length + plan.spots.length + plan.trips.length + plan.visits.length;
  let doneOps = 0;
  const tick = (step: string) => {
    doneOps++;
    onProgress?.({ step, done: doneOps, total: Math.max(1, totalOps) });
  };

  onProgress?.({ step: 'Checking existing PocketBase records…', done: 0, total: Math.max(1, totalOps) });

  const [existingDests, existingSpots, existingTrips, existingVisits] = await Promise.all([
    listDestinations(),
    listSpots(),
    listTrips(),
    listVisits(),
  ]);

  const result: LegacyImportResult = {
    created: { destinations: 0, spots: 0, trips: 0, visits: 0 },
    skippedExisting: { destinations: 0, spots: 0, trips: 0, visits: 0 },
  };

  // 1. Destinations
  const destIdByKey = new Map<string, string>();
  const existingDestByName = new Map(existingDests.map((d) => [d.name.trim().toLowerCase(), d.id]));

  for (const d of plan.destinations) {
    const norm = d.name.trim().toLowerCase();
    const existingId = existingDestByName.get(norm);
    if (existingId) {
      destIdByKey.set(d.key, existingId);
      result.skippedExisting.destinations++;
    } else {
      const created = await createDestination({
        name: d.name,
        latitude: d.latitude,
        longitude: d.longitude,
        notes: d.notes,
      });
      destIdByKey.set(d.key, created.id);
      existingDestByName.set(norm, created.id);
      result.created.destinations++;
    }
    tick(`Destinations (${d.name})`);
  }

  // 2. Spots
  const spotIdByKey = new Map<string, string>();
  const existingSpotByDestAndName = new Map(
    existingSpots.map((s) => [`${s.destination}::${s.name.trim().toLowerCase()}`, s.id]),
  );

  for (const s of plan.spots) {
    const destId = destIdByKey.get(s.destinationKey);
    if (!destId) {
      tick(`Spots (${s.name})`);
      continue;
    }

    const lookupKey = `${destId}::${s.name.trim().toLowerCase()}`;
    const existingId = existingSpotByDestAndName.get(lookupKey);
    if (existingId) {
      spotIdByKey.set(s.key, existingId);
      result.skippedExisting.spots++;
    } else {
      const created = await createSpot({
        destination: destId,
        name: s.name,
        category: s.category,
        stance: 'recommended',
        recommended_by: 'Legacy Places import',
        url: '',
        address: '',
        latitude: s.latitude,
        longitude: s.longitude,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: s.attributes,
        notes: s.notes,
      });
      spotIdByKey.set(s.key, created.id);
      existingSpotByDestAndName.set(lookupKey, created.id);
      result.created.spots++;
    }
    tick(`Spots (${s.name})`);
  }

  // 3. Trips
  const tripIdByKey = new Map<string, string>();
  const existingTripByKey = new Map(
    existingTrips.map((t) => [`${t.name.trim().toLowerCase()}::${t.start ?? ''}`, t.id]),
  );

  for (const t of plan.trips) {
    const lookupKey = `${t.name.trim().toLowerCase()}::${t.start ?? ''}`;
    const existingId = existingTripByKey.get(lookupKey);
    if (existingId) {
      tripIdByKey.set(t.key, existingId);
      result.skippedExisting.trips++;
    } else {
      const destIds = t.destinationKeys
        .map((k) => destIdByKey.get(k))
        .filter((id): id is string => Boolean(id));

      const created = await createTripWithEntries(
        {
          name: t.name,
          start: t.start,
          end: t.end,
          destinations: destIds,
          members: memberIds,
          answers: {},
          setup: null,
          status: 'done',
          notes: t.notes,
        },
        [],
      );
      tripIdByKey.set(t.key, created.id);
      existingTripByKey.set(lookupKey, created.id);
      result.created.trips++;
    }
    tick(`Trips (${t.name})`);
  }

  // 4. Visits
  const existingVisitKeys = new Set(
    existingVisits.map((v) => `${v.trip}::${v.spot}::${v.date ?? ''}::${v.sort_order}`),
  );

  for (const v of plan.visits) {
    const tripId = tripIdByKey.get(v.tripKey);
    const spotId = spotIdByKey.get(v.spotKey);
    if (!tripId || !spotId) {
      tick('Visits');
      continue;
    }

    const dedupeKey = `${tripId}::${spotId}::${v.date ?? ''}::${v.sort_order}`;
    if (existingVisitKeys.has(dedupeKey)) {
      result.skippedExisting.visits++;
    } else {
      await createVisit({
        trip: tripId,
        spot: spotId,
        status: 'visited',
        date: v.date,
        end_date: v.end_date,
        time: v.time,
        sort_order: v.sort_order,
        verdict: null,
        notes: v.notes,
      });
      existingVisitKeys.add(dedupeKey);
      result.created.visits++;
    }
    tick('Visits');
  }

  return result;
}
