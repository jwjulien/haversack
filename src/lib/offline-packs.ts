import { createSignal } from 'solid-js';
import {
  collectTripGeoPoints,
  computeTripTilePlan,
  resolveTripEmergencyProfiles,
  type Destination,
  type EmergencyFacility,
  type EmergencyProfile,
  type OfflinePackSummary,
  type OfflineTripPack,
  type Spot,
  type TripDocument,
  type TripPhoto,
  type Visit,
  type VisitVote,
} from '@/engine';
import {
  dbDeleteTripPack,
  dbDeleteTripPackBlobs,
  dbGetMediaBlob,
  dbGetTripPack,
  dbListTripPacks,
  dbPutMediaBlob,
  dbPutTripPack,
  requestPersistentStorage,
} from './offline-db';
import { downloadTilePlan, pruneUnusedTiles } from './offline-tiles';
import { listBudgetCategories, listExpenses } from './pb-budget';
import { fetchCatalogData } from './pb-catalog';
import { getDocumentFileUrl, listTripDocuments } from './pb-documents';
import {
  listEmergencyProfiles,
  listTripEmergencyAttachments,
  listTripEmergencyFacilities,
} from './pb-emergency';
import {
  getPhotoUrl,
  getProtectedFileToken,
  listJournalEntries,
  listTripPhotos,
} from './pb-journal';
import { listLodgings, listTransits } from './pb-logistics';
import { listDestinations, listSpots, listTripVisitVotes, listVisits } from './pb-places';
import { getTrip, listTripEntries, type TripRecord } from './pb-trips';

const [packSummaries, setPackSummaries] = createSignal<OfflinePackSummary[]>([]);
const [packIndexLoaded, setPackIndexLoaded] = createSignal(false);

const blobUrlCache = new Map<string, string>();

function toSummary(pack: OfflineTripPack): OfflinePackSummary {
  return {
    tripId: pack.tripId,
    tripName: pack.trip.name,
    savedAt: pack.savedAt,
    approxBytes: pack.approxBytes,
    tileCount: pack.tileUrls.length,
    includesMaps: pack.includesMaps,
    includesZoom15: pack.includesZoom15,
    includesPhotos: pack.includesPhotos,
    includesDocuments: pack.includesDocuments ?? true,
  };
}

export function offlinePackSummaries(): OfflinePackSummary[] {
  return packSummaries();
}

export function offlinePackIndexReady(): boolean {
  return packIndexLoaded();
}

export function hasAnyOfflinePacks(): boolean {
  return packSummaries().length > 0;
}

export function isTripSavedOffline(tripId: string): boolean {
  return packSummaries().some((p) => p.tripId === tripId);
}

export function getOfflinePackSummary(tripId: string): OfflinePackSummary | undefined {
  return packSummaries().find((p) => p.tripId === tripId);
}

export async function refreshOfflinePackIndex(): Promise<OfflinePackSummary[]> {
  try {
    const packs = await dbListTripPacks();
    const summaries = packs.map(toSummary);
    setPackSummaries(summaries);
    setPackIndexLoaded(true);
    return summaries;
  } catch {
    setPackIndexLoaded(true);
    return [];
  }
}

export function photoThumbBlobKey(photoId: string): string {
  return `photo_thumb:${photoId}`;
}

export function documentBlobKey(docId: string): string {
  return `doc:${docId}`;
}

export async function getOfflineBlobUrl(key: string): Promise<string | null> {
  const existing = blobUrlCache.get(key);
  if (existing) return existing;
  const entry = await dbGetMediaBlob(key);
  if (!entry) return null;
  const url = URL.createObjectURL(entry.blob);
  blobUrlCache.set(key, url);
  return url;
}

export function revokeCachedBlobUrl(key: string): void {
  const existing = blobUrlCache.get(key);
  if (existing) {
    URL.revokeObjectURL(existing);
    blobUrlCache.delete(key);
  }
}

export interface SaveTripOfflineOptions {
  includePhotos: boolean;
  includeDocuments?: boolean;
  includeMaps: boolean;
  includeZoom15: boolean;
}

export interface SaveTripOfflineProgress {
  stage: 'data' | 'documents' | 'photos' | 'maps' | 'saving';
  message: string;
  completed?: number;
  total?: number;
}

/**
 * Downloads a trip's complete offline pack (JSON data, linked Destinations & Spots,
 * optional photo thumbnails, and optional bounded OSM map tiles) into IndexedDB & Cache Storage.
 */
export async function saveTripOffline(
  tripId: string,
  options: SaveTripOfflineOptions,
  onProgress?: (p: SaveTripOfflineProgress) => void,
  signal?: AbortSignal,
): Promise<OfflineTripPack> {
  await requestPersistentStorage();

  onProgress?.({ stage: 'data', message: 'Downloading trip itinerary, lodging, transit, and places…' });

  const [
    trip,
    entries,
    catalogData,
    allDestinations,
    allSpots,
    allVisits,
    visitVotes,
    lodgings,
    transits,
    journalEntries,
    tripPhotos,
    documents,
    budgetCategories,
    expenses,
    allEmergencyProfiles,
    emergencyAttachments,
    emergencyFacilities,
  ] = await Promise.all([
    getTrip(tripId),
    listTripEntries(tripId),
    fetchCatalogData(),
    listDestinations().catch(() => []),
    listSpots().catch(() => []),
    listVisits().catch(() => []),
    listTripVisitVotes(tripId).catch(() => []),
    listLodgings(tripId).catch(() => []),
    listTransits(tripId).catch(() => []),
    listJournalEntries(tripId).catch(() => []),
    listTripPhotos(tripId).catch(() => []),
    listTripDocuments(tripId).catch(() => []),
    listBudgetCategories(tripId).catch(() => []),
    listExpenses(tripId).catch(() => []),
    listEmergencyProfiles().catch(() => [] as EmergencyProfile[]),
    listTripEmergencyAttachments(tripId).catch(() => []),
    listTripEmergencyFacilities(tripId).catch(() => [] as EmergencyFacility[]),
  ]);

  const emergencyProfiles = resolveTripEmergencyProfiles(
    allEmergencyProfiles,
    emergencyAttachments,
    trip.members,
  );

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const tripVisits = allVisits.filter((v) => v.trip === tripId);

  // Collect all Destination IDs referenced by trip.destinations, lodgings, or visited spots
  const spotById = new Map(allSpots.map((s) => [s.id, s]));
  const destIdSet = new Set<string>(trip.destinations);
  for (const l of lodgings) {
    if (l.destination) destIdSet.add(l.destination);
    if (l.spot) {
      const sp = spotById.get(l.spot);
      if (sp) destIdSet.add(sp.destination);
    }
  }
  for (const v of tripVisits) {
    const sp = spotById.get(v.spot);
    if (sp) destIdSet.add(sp.destination);
  }

  const destinations = allDestinations.filter((d) => destIdSet.has(d.id));
  // Include ALL spots belonging to the trip's destinations so the traveler can explore nearby spots offline
  const spots = allSpots.filter((s) => destIdSet.has(s.destination));

  let mediaBytes = 0;
  const wantDocs = options.includeDocuments !== false;
  const docsWithFiles = documents.filter((d) => Boolean(d.file));
  const needsToken = (wantDocs && docsWithFiles.length > 0) || (options.includePhotos && tripPhotos.length > 0);
  const fileToken = needsToken ? await getProtectedFileToken().catch(() => '') : '';

  if (wantDocs && docsWithFiles.length > 0 && fileToken) {
    onProgress?.({
      stage: 'documents',
      message: `Caching ${docsWithFiles.length} trip document${docsWithFiles.length === 1 ? '' : 's'}…`,
      completed: 0,
      total: docsWithFiles.length,
    });
    for (let i = 0; i < docsWithFiles.length; i++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const doc = docsWithFiles[i];
      try {
        const url = getDocumentFileUrl(doc, fileToken);
        const res = await fetch(url, { signal });
        if (res.ok) {
          const blob = await res.blob();
          mediaBytes += blob.size;
          await dbPutMediaBlob({
            key: documentBlobKey(doc.id),
            tripId,
            kind: 'document',
            blob,
            mimeType: blob.type || 'application/octet-stream',
            bytes: blob.size,
          });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
      }
      onProgress?.({
        stage: 'documents',
        message: `Caching trip documents (${i + 1} / ${docsWithFiles.length})…`,
        completed: i + 1,
        total: docsWithFiles.length,
      });
    }
  }

  if (options.includePhotos && tripPhotos.length > 0) {
    onProgress?.({
      stage: 'photos',
      message: `Caching ${tripPhotos.length} photo thumbnail${tripPhotos.length === 1 ? '' : 's'}…`,
      completed: 0,
      total: tripPhotos.length,
    });
    if (fileToken) {
      for (let i = 0; i < tripPhotos.length; i++) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const photo = tripPhotos[i];
        try {
          const url = getPhotoUrl(photo, fileToken, '300x300');
          const res = await fetch(url, { signal });
          if (res.ok) {
            const blob = await res.blob();
            mediaBytes += blob.size;
            await dbPutMediaBlob({
              key: photoThumbBlobKey(photo.id),
              tripId,
              kind: 'photo_thumb',
              blob,
              mimeType: blob.type || 'image/jpeg',
              bytes: blob.size,
            });
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') throw err;
          // Skip individual photo failure gracefully
        }
        onProgress?.({
          stage: 'photos',
          message: `Caching photo thumbnails (${i + 1} / ${tripPhotos.length})…`,
          completed: i + 1,
          total: tripPhotos.length,
        });
      }
    }
  }

  let tileUrls: string[] = [];
  let tileBytes = 0;
  if (options.includeMaps) {
    const geoPoints = collectTripGeoPoints({ destinations, spots, lodgings, transits });
    const plan = computeTripTilePlan(geoPoints, {
      minZoom: 10,
      maxZoom: options.includeZoom15 ? 15 : 14,
      bufferKm: 8,
      maxTiles: 600,
    });
    if (plan.tiles.length > 0) {
      onProgress?.({
        stage: 'maps',
        message: `Downloading map tiles (0 / ${plan.tiles.length})…`,
        completed: 0,
        total: plan.tiles.length,
      });
      const result = await downloadTilePlan(
        plan.tiles.map((t) => t.url),
        {
          delayMs: 200,
          signal,
          onProgress: (p) => {
            onProgress?.({
              stage: 'maps',
              message: `Downloading map tiles (${p.completed} / ${p.total})…`,
              completed: p.completed,
              total: p.total,
            });
          },
        },
      );
      tileUrls = result.cachedUrls;
      tileBytes = result.bytes;
    }
  }

  onProgress?.({ stage: 'saving', message: 'Finalizing offline pack…' });

  const jsonPayload = {
    trip,
    entries,
    lodgings,
    transits,
    visits: tripVisits,
    visitVotes,
    journalEntries,
    tripPhotos,
    documents,
    emergencyProfiles,
    emergencyFacilities,
    budgetCategories,
    expenses,
    destinations,
    spots,
    users: catalogData.users,
  };
  const jsonBytes = new Blob([JSON.stringify(jsonPayload)]).size;

  const pack: OfflineTripPack = {
    tripId,
    savedAt: new Date().toISOString(),
    approxBytes: jsonBytes + mediaBytes + tileBytes,
    tileUrls,
    includesMaps: options.includeMaps,
    includesZoom15: options.includeZoom15,
    includesPhotos: options.includePhotos,
    includesDocuments: wantDocs,
    ...jsonPayload,
  };

  await dbPutTripPack(pack);
  await refreshOfflinePackIndex();
  return pack;
}

/**
 * Opportunistically refreshes the structured JSON data inside an already-pinned
 * OfflineTripPack when the user views that trip while online, keeping its existing
 * tileUrls and approximate media size intact.
 */
export async function refreshOfflinePackSnapshotIfPinned(
  tripId: string,
  fresh: {
    trip: TripRecord;
    entries: OfflineTripPack['entries'];
    lodgings: OfflineTripPack['lodgings'];
    transits: OfflineTripPack['transits'];
    visits: Visit[];
    visitVotes?: VisitVote[];
    journalEntries: OfflineTripPack['journalEntries'];
    tripPhotos: TripPhoto[];
    documents?: TripDocument[];
    emergencyProfiles?: EmergencyProfile[];
    emergencyFacilities?: EmergencyFacility[];
    budgetCategories: OfflineTripPack['budgetCategories'];
    expenses: OfflineTripPack['expenses'];
    allDestinations: Destination[];
    allSpots: Spot[];
    users: OfflineTripPack['users'];
  },
): Promise<void> {
  const existing = await dbGetTripPack(tripId);
  if (!existing) return;

  const spotById = new Map(fresh.allSpots.map((s) => [s.id, s]));
  const destIdSet = new Set<string>(fresh.trip.destinations);
  for (const l of fresh.lodgings) {
    if (l.destination) destIdSet.add(l.destination);
    if (l.spot) {
      const sp = spotById.get(l.spot);
      if (sp) destIdSet.add(sp.destination);
    }
  }
  for (const v of fresh.visits) {
    const sp = spotById.get(v.spot);
    if (sp) destIdSet.add(sp.destination);
  }

  const destinations = fresh.allDestinations.filter((d) => destIdSet.has(d.id));
  const spots = fresh.allSpots.filter((s) => destIdSet.has(s.destination));

  const updated: OfflineTripPack = {
    ...existing,
    savedAt: new Date().toISOString(),
    trip: fresh.trip,
    entries: fresh.entries,
    lodgings: fresh.lodgings,
    transits: fresh.transits,
    visits: fresh.visits,
    visitVotes: fresh.visitVotes ?? existing.visitVotes ?? [],
    journalEntries: fresh.journalEntries,
    tripPhotos: fresh.tripPhotos,
    documents: fresh.documents ?? existing.documents ?? [],
    emergencyProfiles: fresh.emergencyProfiles ?? existing.emergencyProfiles ?? [],
    emergencyFacilities: fresh.emergencyFacilities ?? existing.emergencyFacilities ?? [],
    budgetCategories: fresh.budgetCategories,
    expenses: fresh.expenses,
    destinations,
    spots,
    users: fresh.users,
  };

  await dbPutTripPack(updated);
  await refreshOfflinePackIndex();
}

export async function removeTripOffline(tripId: string): Promise<void> {
  const existing = await dbGetTripPack(tripId);
  await dbDeleteTripPack(tripId);
  await dbDeleteTripPackBlobs(tripId);
  if (existing) {
    for (const p of existing.tripPhotos) {
      revokeCachedBlobUrl(photoThumbBlobKey(p.id));
    }
    for (const d of existing.documents ?? []) {
      revokeCachedBlobUrl(documentBlobKey(d.id));
    }
    const remaining = await dbListTripPacks();
    await pruneUnusedTiles(existing.tileUrls, remaining);
  }
  await refreshOfflinePackIndex();
}

export async function getOfflineTripPack(tripId: string): Promise<OfflineTripPack | null> {
  return dbGetTripPack(tripId);
}

export async function listOfflineTripRecords(): Promise<TripRecord[]> {
  const packs = await dbListTripPacks();
  return packs.map((p) => p.trip);
}

export async function listOfflinePlacesData(): Promise<{
  destinations: Destination[];
  spots: Spot[];
  visits: Visit[];
  trips: TripRecord[];
  photos: TripPhoto[];
}> {
  const packs = await dbListTripPacks();
  const destMap = new Map<string, Destination>();
  const spotMap = new Map<string, Spot>();
  const visitMap = new Map<string, Visit>();
  const tripMap = new Map<string, TripRecord>();
  const photoMap = new Map<string, TripPhoto>();

  for (const pack of packs) {
    tripMap.set(pack.trip.id, pack.trip);
    for (const d of pack.destinations) destMap.set(d.id, d);
    for (const s of pack.spots) spotMap.set(s.id, s);
    for (const v of pack.visits) visitMap.set(v.id, v);
    for (const ph of pack.tripPhotos) photoMap.set(ph.id, ph);
  }

  return {
    destinations: [...destMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    spots: [...spotMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    visits: [...visitMap.values()],
    trips: [...tripMap.values()],
    photos: [...photoMap.values()],
  };
}
