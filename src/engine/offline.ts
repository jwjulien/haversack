import type { BudgetCategory, Expense, ExpenseStatus, TripExchangeRates } from './budget';
import type { TripClimateCache } from './climate';
import type { TripDocument } from './documents';
import type { EmergencyFacility, EmergencyProfile } from './emergency';
import type { Lodging, Transit } from './logistics';
import type { Destination, Visit } from './places';
import type { VisitVote } from './voting';
import type { JournalEntry, TripPhoto } from './timeline';
import type { AnswersMap, TripEntry, TripStatus } from './types';
import type { TripWaypoint } from './waypoints';

export interface OfflineTripSnapshot {
  id: string;
  name: string;
  start: string | null;
  end: string | null;
  members: string[];
  answers: AnswersMap;
  setup: string | null;
  status: TripStatus;
  home_currency: string;
  exchange_rates: TripExchangeRates;
  notes: string;
  climate_cache?: TripClimateCache | null;
  waypoints?: TripWaypoint[];
}

export interface OfflineHouseholdUser {
  id: string;
  name: string;
  email: string;
}

export interface OfflineTripPack {
  tripId: string;
  savedAt: string;
  approxBytes: number;
  tileUrls: string[];
  includesMaps: boolean;
  includesZoom15: boolean;
  includesPhotos: boolean;
  includesDocuments?: boolean;
  trip: OfflineTripSnapshot;
  entries: TripEntry[];
  lodgings: Lodging[];
  transits: Transit[];
  visits: Visit[];
  visitVotes?: VisitVote[];
  journalEntries: JournalEntry[];
  tripPhotos: TripPhoto[];
  documents?: TripDocument[];
  emergencyProfiles?: EmergencyProfile[];
  emergencyFacilities?: EmergencyFacility[];
  budgetCategories: BudgetCategory[];
  expenses: Expense[];
  destinations: Destination[];
  users: OfflineHouseholdUser[];
}

export interface OfflinePackSummary {
  tripId: string;
  tripName: string;
  savedAt: string;
  approxBytes: number;
  tileCount: number;
  includesMaps: boolean;
  includesZoom15: boolean;
  includesPhotos: boolean;
  includesDocuments?: boolean;
}

export type OutboxStatus = 'pending' | 'syncing' | 'failed';

export interface OutboxBase {
  id: string;
  tripId: string;
  createdAt: string;
  status: OutboxStatus;
  error?: string | null;
}

export interface OutboxJournalCreate extends OutboxBase {
  kind: 'journal.create';
  tempId: string;
  payload: {
    date: string;
    time: string | null;
    sort_order: number;
    title: string;
    body: string;
    author: string | null;
  };
}

export interface OutboxPhotoUpload extends OutboxBase {
  kind: 'photo.upload';
  tempId: string;
  payload: {
    visit: string | null;
    journal_entry: string | null;
    caption: string;
    blobKey: string;
    fileName: string;
    mimeType: string;
    uploaded_by: string | null;
    latitude?: number | null;
    longitude?: number | null;
    taken_at?: string | null;
  };
}

export type OfflineVisitPatch = Partial<
  Pick<Visit, 'status' | 'verdict' | 'notes' | 'date' | 'time'>
>;

export interface OutboxVisitUpdate extends OutboxBase {
  kind: 'visit.update';
  visitId: string;
  patch: OfflineVisitPatch;
}

export interface OutboxReceiptRef {
  blobKey: string;
  fileName: string;
  mimeType: string;
}

export interface OutboxExpenseCreate extends OutboxBase {
  kind: 'expense.create';
  tempId: string;
  payload: {
    category: string;
    visit: string | null;
    lodging: string | null;
    transit: string | null;
    title: string;
    status: ExpenseStatus;
    amount: number;
    currency: string;
    home_amount: number | null;
    date: string | null;
    notes: string;
  };
  receiptBlobs: OutboxReceiptRef[];
}

export type OutboxItem =
  | OutboxJournalCreate
  | OutboxPhotoUpload
  | OutboxVisitUpdate
  | OutboxExpenseCreate;

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface TileCoord {
  z: number;
  x: number;
  y: number;
  url: string;
}

export interface TilePlanOptions {
  minZoom?: number;
  maxZoom?: number;
  bufferKm?: number;
  clusterThresholdKm?: number;
  maxTiles?: number;
  tileUrlTemplate?: string;
}

export interface TilePlan {
  tiles: TileCoord[];
  truncated: boolean;
  clusterCount: number;
  estimatedBytes: number;
}

export const DEFAULT_TILE_URL_TEMPLATE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const AVG_OSM_TILE_BYTES = 22 * 1024;
const EARTH_RADIUS_KM = 6371;

/**
 * Converts WGS84 lat/lng to Slippy Map tile coordinates (x, y) at zoom `z`.
 */
export function latLngToTile(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (clampedLat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return {
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y)),
  };
}

function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Groups nearby geographic points into clusters so a trip with distant hubs
 * (e.g. departure airport + destination resort) downloads compact local tile boxes
 * around each hub instead of one giant bounding box spanning the space between them.
 */
export function clusterGeoPoints(points: GeoPoint[], thresholdKm = 25): GeoPoint[][] {
  const valid = points.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && !(p.lat === 0 && p.lng === 0),
  );
  if (valid.length === 0) return [];

  const visited = new Array<boolean>(valid.length).fill(false);
  const clusters: GeoPoint[][] = [];

  for (let i = 0; i < valid.length; i++) {
    if (visited[i]) continue;
    const queue = [i];
    visited[i] = true;
    const cluster: GeoPoint[] = [];

    while (queue.length > 0) {
      const idx = queue.shift()!;
      const curr = valid[idx];
      cluster.push(curr);
      for (let j = 0; j < valid.length; j++) {
        if (!visited[j] && haversineKm(curr, valid[j]) <= thresholdKm) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }
    clusters.push(cluster);
  }

  return clusters;
}

/**
 * Plans a deduplicated, bounded list of Slippy Map tiles around a trip's coordinates.
 * Lower zoom levels are added first so regional context is always complete even if `maxTiles` is hit.
 */
export function computeTripTilePlan(
  points: GeoPoint[],
  options: TilePlanOptions = {},
): TilePlan {
  const minZoom = options.minZoom ?? 10;
  const maxZoom = options.maxZoom ?? 14;
  const bufferKm = options.bufferKm ?? 8;
  const clusterThresholdKm = options.clusterThresholdKm ?? 25;
  const maxTiles = options.maxTiles ?? 600;
  const template = options.tileUrlTemplate ?? DEFAULT_TILE_URL_TEMPLATE;

  const clusters = clusterGeoPoints(points, clusterThresholdKm);
  if (clusters.length === 0) {
    return { tiles: [], truncated: false, clusterCount: 0, estimatedBytes: 0 };
  }

  const boxes = clusters.map((cluster) => {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of cluster) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    const midLat = (minLat + maxLat) / 2;
    const latPad = bufferKm / 111.32;
    const lngPad = bufferKm / (111.32 * Math.max(0.15, Math.cos((midLat * Math.PI) / 180)));
    return {
      minLat: Math.max(-85, minLat - latPad),
      maxLat: Math.min(85, maxLat + latPad),
      minLng: Math.max(-180, minLng - lngPad),
      maxLng: Math.min(180, maxLng + lngPad),
    };
  });

  const seen = new Set<string>();
  const tiles: TileCoord[] = [];
  let truncated = false;

  for (let z = minZoom; z <= maxZoom; z++) {
    for (const box of boxes) {
      const topLeft = latLngToTile(box.maxLat, box.minLng, z);
      const bottomRight = latLngToTile(box.minLat, box.maxLng, z);

      for (let x = topLeft.x; x <= bottomRight.x; x++) {
        for (let y = topLeft.y; y <= bottomRight.y; y++) {
          const key = `${z}/${x}/${y}`;
          if (seen.has(key)) continue;
          if (tiles.length >= maxTiles) {
            truncated = true;
            break;
          }
          seen.add(key);
          tiles.push({
            z,
            x,
            y,
            url: template
              .replace('{z}', String(z))
              .replace('{x}', String(x))
              .replace('{y}', String(y)),
          });
        }
        if (truncated) break;
      }
      if (truncated) break;
    }
    if (truncated) break;
  }

  return {
    tiles,
    truncated,
    clusterCount: clusters.length,
    estimatedBytes: tiles.length * AVG_OSM_TILE_BYTES,
  };
}

/**
 * Extracts all valid coordinates relevant to a trip from its linked Destinations,
 * their Spots, its Lodgings, and its Transit legs.
 */
export function collectTripGeoPoints(params: {
  destinations: Destination[];
  visits?: Visit[];
  lodgings: Lodging[];
  transits: Transit[];
}): GeoPoint[] {
  const points: GeoPoint[] = [];
  const pushIfValid = (lat: number | null | undefined, lng: number | null | undefined) => {
    if (
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      !(lat === 0 && lng === 0)
    ) {
      points.push({ lat, lng });
    }
  };

  for (const d of params.destinations) pushIfValid(d.latitude, d.longitude);
  for (const v of params.visits ?? []) pushIfValid(v.latitude, v.longitude);
  for (const l of params.lodgings) pushIfValid(l.latitude, l.longitude);
  for (const t of params.transits) {
    pushIfValid(t.origin_lat, t.origin_lng);
    pushIfValid(t.destination_lat, t.destination_lng);
  }
  return points;
}

/**
 * Merges a newer offline visit patch onto an existing pending patch for the same visit.
 */
export function coalesceVisitPatch(
  existing: OfflineVisitPatch,
  next: OfflineVisitPatch,
): OfflineVisitPatch {
  return {
    ...existing,
    ...next,
  };
}

export interface TripOutboxBaseData {
  visits: Visit[];
  visitVotes?: VisitVote[];
  journalEntries: JournalEntry[];
  tripPhotos: TripPhoto[];
  expenses: Expense[];
}

export interface MergedTripOutboxData extends TripOutboxBaseData {
  pendingIds: Set<string>;
}

/**
 * Purely overlays queued offline outbox items onto a trip's base data so pending
 * journal entries, photos, visit edits, and expenses appear immediately in the UI.
 */
export function applyOutboxToTripData(
  tripId: string,
  base: TripOutboxBaseData,
  outboxItems: OutboxItem[],
): MergedTripOutboxData {
  const relevant = outboxItems.filter((item) => item.tripId === tripId);
  if (relevant.length === 0) {
    return {
      visits: base.visits,
      journalEntries: base.journalEntries,
      tripPhotos: base.tripPhotos,
      expenses: base.expenses,
      pendingIds: new Set<string>(),
    };
  }

  const pendingIds = new Set<string>();
  const visitPatches = new Map<string, OfflineVisitPatch>();
  const appendedJournal: JournalEntry[] = [];
  const appendedPhotos: TripPhoto[] = [];
  const appendedExpenses: Expense[] = [];

  for (const item of relevant) {
    if (item.kind === 'visit.update') {
      const prev = visitPatches.get(item.visitId) ?? {};
      visitPatches.set(item.visitId, coalesceVisitPatch(prev, item.patch));
      pendingIds.add(item.visitId);
    } else if (item.kind === 'journal.create') {
      pendingIds.add(item.tempId);
      appendedJournal.push({
        id: item.tempId,
        trip: tripId,
        date: item.payload.date,
        time: item.payload.time,
        sort_order: item.payload.sort_order,
        title: item.payload.title,
        body: item.payload.body,
        author: item.payload.author,
      });
    } else if (item.kind === 'photo.upload') {
      pendingIds.add(item.tempId);
      appendedPhotos.push({
        id: item.tempId,
        collectionId: 'offline_outbox',
        collectionName: 'trip_photos',
        trip: tripId,
        visit: item.payload.visit,
        journal_entry: item.payload.journal_entry,
        file: item.payload.blobKey,
        caption: item.payload.caption,
        uploaded_by: item.payload.uploaded_by,
        latitude: item.payload.latitude ?? null,
        longitude: item.payload.longitude ?? null,
        taken_at: item.payload.taken_at ?? null,
        created: item.createdAt,
      });
    } else if (item.kind === 'expense.create') {
      pendingIds.add(item.tempId);
      appendedExpenses.push({
        id: item.tempId,
        collectionId: 'offline_outbox',
        collectionName: 'expenses',
        trip: tripId,
        category: item.payload.category,
        visit: item.payload.visit,
        lodging: item.payload.lodging,
        transit: item.payload.transit,
        title: item.payload.title,
        status: item.payload.status,
        amount: item.payload.amount,
        currency: item.payload.currency,
        home_amount: item.payload.home_amount,
        date: item.payload.date,
        receipts: item.receiptBlobs.map((r) => r.blobKey),
        notes: item.payload.notes,
      });
    }
  }

  const visits =
    visitPatches.size > 0
      ? base.visits.map((v) => {
          const patch = visitPatches.get(v.id);
          return patch ? { ...v, ...patch } : v;
        })
      : base.visits;

  const journalEntries =
    appendedJournal.length > 0
      ? [...base.journalEntries, ...appendedJournal].sort((a, b) => {
          const d = a.date.localeCompare(b.date);
          if (d !== 0) return d;
          const t = (a.time ?? '').localeCompare(b.time ?? '');
          if (t !== 0) return t;
          return a.sort_order - b.sort_order;
        })
      : base.journalEntries;

  const tripPhotos =
    appendedPhotos.length > 0 ? [...base.tripPhotos, ...appendedPhotos] : base.tripPhotos;

  const expenses =
    appendedExpenses.length > 0 ? [...base.expenses, ...appendedExpenses] : base.expenses;

  return {
    visits,
    journalEntries,
    tripPhotos,
    expenses,
    pendingIds,
  };
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}
