import type { LegacyImportPlan } from '@/engine';
import { listTripPhotos, uploadTripPhoto } from './pb-journal';
import {
  createDestination,
  createSpot,
  createVisit,
  listDestinations,
  listSpots,
  listVisits,
} from './pb-places';
import { createTripWithEntries, listTrips } from './pb-trips';
import { pb } from './pocketbase';

export interface ImportProgress {
  step: string;
  done: number;
  total: number;
}

export interface ExecuteLegacyImportOptions {
  /** Local File objects keyed by lowercase basename (e.g. `20250103_215902482210.jpeg`). */
  photoFiles?: Map<string, File>;
  /** Resize & EXIF-orient photos to max 2048px JPEG via `preparePhotoForUpload`. Default: true. */
  resizePhotos?: boolean;
}

export interface LegacyImportResult {
  created: {
    destinations: number;
    spots: number;
    trips: number;
    visits: number;
    photos: number;
  };
  skippedExisting: {
    destinations: number;
    spots: number;
    trips: number;
    visits: number;
    photos: number;
  };
  missingPhotoFiles: number;
  failedPhotos: Array<{ filename: string; error: string }>;
}

function stripExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').toLowerCase();
}

function photoMatchesStem(storedFilename: string, legacyStem: string): boolean {
  const lower = storedFilename.toLowerCase();
  return lower.startsWith(`${legacyStem}_`) || lower.startsWith(`${legacyStem}.`);
}

async function uploadRawTripPhoto(payload: {
  trip: string;
  visit: string;
  file: File;
  caption: string;
}): Promise<void> {
  const form = new FormData();
  form.append('trip', payload.trip);
  form.append('visit', payload.visit);
  form.append('file', payload.file);
  form.append('caption', payload.caption.trim());
  await pb.collection('trip_photos').create(form, { requestKey: null });
}

/**
 * Executes a LegacyImportPlan idempotently against PocketBase.
 * Reuses existing records matched by normalized name / trip+start / trip+spot+date / photo stem.
 */
export async function executeLegacyImport(
  plan: LegacyImportPlan,
  memberIds: string[],
  onProgress?: (progress: ImportProgress) => void,
  importOpts?: ExecuteLegacyImportOptions,
): Promise<LegacyImportResult> {
  if (memberIds.length === 0) {
    throw new Error('Select at least one household member for imported trips.');
  }

  const photoFiles = importOpts?.photoFiles;
  const resizePhotos = importOpts?.resizePhotos ?? true;
  const hasPhotoFolder = Boolean(photoFiles && photoFiles.size > 0);
  const photoWorkCount = hasPhotoFolder ? plan.photos.length : 0;

  const totalOps =
    plan.destinations.length +
    plan.spots.length +
    plan.trips.length +
    plan.visits.length +
    photoWorkCount;
  let doneOps = 0;
  const tick = (step: string) => {
    doneOps++;
    onProgress?.({ step, done: doneOps, total: Math.max(1, totalOps) });
  };

  onProgress?.({
    step: 'Checking existing PocketBase records…',
    done: 0,
    total: Math.max(1, totalOps),
  });

  const [existingDests, existingSpots, existingTrips, existingVisits, existingPhotos] =
    await Promise.all([
      listDestinations(),
      listSpots(),
      listTrips(),
      listVisits(),
      hasPhotoFolder ? listTripPhotos() : Promise.resolve([]),
    ]);

  const result: LegacyImportResult = {
    created: { destinations: 0, spots: 0, trips: 0, visits: 0, photos: 0 },
    skippedExisting: { destinations: 0, spots: 0, trips: 0, visits: 0, photos: 0 },
    missingPhotoFiles: 0,
    failedPhotos: [],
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
  const visitIdByKey = new Map<string, string>();
  const existingVisitIdByDedupe = new Map(
    existingVisits.map((v) => [`${v.trip}::${v.spot}::${v.date ?? ''}::${v.sort_order}`, v.id]),
  );

  for (const v of plan.visits) {
    const tripId = tripIdByKey.get(v.tripKey);
    const spotId = spotIdByKey.get(v.spotKey);
    if (!tripId || !spotId) {
      tick('Visits');
      continue;
    }

    const dedupeKey = `${tripId}::${spotId}::${v.date ?? ''}::${v.sort_order}`;
    const existingId = existingVisitIdByDedupe.get(dedupeKey);
    if (existingId) {
      visitIdByKey.set(v.key, existingId);
      result.skippedExisting.visits++;
    } else {
      const created = await createVisit({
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
      visitIdByKey.set(v.key, created.id);
      existingVisitIdByDedupe.set(dedupeKey, created.id);
      result.created.visits++;
    }
    tick('Visits');
  }

  // 5. Photos (optional, when a local folder was selected)
  if (hasPhotoFolder && photoFiles) {
    // Group existing stored filenames by `${tripId}::${visitId}`
    const existingPhotoFilesByTarget = new Map<string, string[]>();
    for (const p of existingPhotos) {
      const targetKey = `${p.trip}::${p.visit ?? ''}`;
      const list = existingPhotoFilesByTarget.get(targetKey) ?? [];
      list.push(p.file);
      existingPhotoFilesByTarget.set(targetKey, list);
    }

    const queue = [...plan.photos];
    let cursor = 0;
    const CONCURRENCY = 3;

    const worker = async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= queue.length) break;
        const p = queue[idx];

        const tripId = tripIdByKey.get(p.tripKey);
        const visitId = visitIdByKey.get(p.visitKey);
        const file = photoFiles.get(p.filename.toLowerCase());

        if (!tripId || !visitId) {
          tick(`Photos (${p.filename})`);
          continue;
        }
        if (!file) {
          result.missingPhotoFiles++;
          tick(`Photos (${p.filename})`);
          continue;
        }

        const targetKey = `${tripId}::${visitId}`;
        const stem = stripExtension(p.filename);
        const existingList = existingPhotoFilesByTarget.get(targetKey) ?? [];

        if (existingList.some((stored) => photoMatchesStem(stored, stem))) {
          result.skippedExisting.photos++;
          tick(`Photos (${p.filename})`);
          continue;
        }

        try {
          if (resizePhotos) {
            await uploadTripPhoto({
              trip: tripId,
              visit: visitId,
              file,
              caption: p.caption,
            });
          } else {
            await uploadRawTripPhoto({
              trip: tripId,
              visit: visitId,
              file,
              caption: p.caption,
            });
          }
          existingList.push(`${stem}_uploaded.jpg`);
          existingPhotoFilesByTarget.set(targetKey, existingList);
          result.created.photos++;
        } catch (err) {
          result.failedPhotos.push({
            filename: p.filename,
            error: err instanceof Error ? err.message : 'Upload failed',
          });
        }
        tick(`Photos (${p.filename})`);
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()),
    );
  }

  return result;
}
