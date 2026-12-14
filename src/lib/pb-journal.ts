import type { RecordModel } from 'pocketbase';
import { validateCoordinates, type JournalEntry, type TripPhoto } from '@/engine';
import { extractPhotoExif } from './exif';
import { pb } from './pocketbase';

let cachedFileToken: { token: string; fetchedAt: number } | null = null;
const FILE_TOKEN_TTL_MS = 90_000;

/**
 * Retrieves (and briefly caches) a PocketBase file access token for protected files.
 */
export async function getProtectedFileToken(): Promise<string> {
  const now = Date.now();
  if (cachedFileToken && now - cachedFileToken.fetchedAt < FILE_TOKEN_TTL_MS) {
    return cachedFileToken.token;
  }
  const token = await pb.files.getToken();
  cachedFileToken = { token, fetchedAt: now };
  return token;
}

export function getPhotoUrl(
  photo: TripPhoto,
  token: string,
  thumb?: '300x300' | '1200x0',
): string {
  return pb.files.getURL(
    {
      id: photo.id,
      collectionId: photo.collectionId,
      collectionName: photo.collectionName,
    },
    photo.file,
    {
      token,
      ...(thumb ? { thumb } : {}),
    },
  );
}

/**
 * Re-orients an image according to EXIF orientation (`imageOrientation: 'from-image'`)
 * and downscales to at most `maxEdge` px on the longest side as a universal JPEG,
 * ensuring photos are always right-side-up and compact for NAS backups.
 * Falls back to the original file for GIFs or formats the current browser cannot decode natively.
 */
export async function preparePhotoForUpload(file: File, maxEdge = 2048): Promise<File> {
  if (file.type === 'image/gif') return file;
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = bitmap;
    if (width <= 0 || height <= 0) return file;

    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85),
    );
    if (!blob) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
  } catch {
    // Graceful fallback (e.g. HEIC on a browser without native HEIF decode)
    return file;
  } finally {
    bitmap?.close();
  }
}

function mapJournalEntry(rec: RecordModel): JournalEntry {
  return {
    id: rec.id,
    trip: String(rec.trip ?? ''),
    date: String(rec.date ?? ''),
    time: typeof rec.time === 'string' && rec.time ? rec.time : null,
    sort_order: typeof rec.sort_order === 'number' ? rec.sort_order : 0,
    title: typeof rec.title === 'string' ? rec.title : '',
    body: String(rec.body ?? ''),
    author: typeof rec.author === 'string' && rec.author ? rec.author : null,
  };
}

function mapTripPhoto(rec: RecordModel): TripPhoto {
  const rawLat = typeof rec.latitude === 'number' && Number.isFinite(rec.latitude) ? rec.latitude : null;
  const rawLng = typeof rec.longitude === 'number' && Number.isFinite(rec.longitude) ? rec.longitude : null;
  const hasCoords = rawLat !== null && rawLng !== null && !(rawLat === 0 && rawLng === 0);

  return {
    id: rec.id,
    collectionId: rec.collectionId,
    collectionName: rec.collectionName,
    trip: String(rec.trip ?? ''),
    visit: typeof rec.visit === 'string' && rec.visit ? rec.visit : null,
    journal_entry:
      typeof rec.journal_entry === 'string' && rec.journal_entry ? rec.journal_entry : null,
    file: String(rec.file ?? ''),
    caption: typeof rec.caption === 'string' ? rec.caption : '',
    uploaded_by: typeof rec.uploaded_by === 'string' && rec.uploaded_by ? rec.uploaded_by : null,
    latitude: hasCoords ? rawLat : null,
    longitude: hasCoords ? rawLng : null,
    taken_at: typeof rec.taken_at === 'string' && rec.taken_at.trim() ? rec.taken_at.trim() : null,
    created: String(rec.created ?? ''),
  };
}

export async function listJournalEntries(tripId: string): Promise<JournalEntry[]> {
  const recs = await pb.collection('journal_entries').getFullList({
    filter: `trip = "${tripId}"`,
    sort: 'date,time,sort_order,created',
  });
  return recs.map(mapJournalEntry);
}

export async function createJournalEntry(
  payload: Omit<JournalEntry, 'id' | 'author'>,
): Promise<JournalEntry> {
  if (!payload.date) throw new Error('Date is required for a journal entry.');
  if (!payload.body.trim()) throw new Error('Journal entry body cannot be empty.');
  const rec = await pb.collection('journal_entries').create({
    trip: payload.trip,
    date: payload.date,
    time: payload.time ?? '',
    sort_order: payload.sort_order,
    title: payload.title.trim(),
    body: payload.body.trim(),
  });
  return mapJournalEntry(rec);
}

export async function updateJournalEntry(
  id: string,
  patch: Partial<Omit<JournalEntry, 'id' | 'trip' | 'author'>>,
): Promise<JournalEntry> {
  const body: Record<string, unknown> = {};
  if (patch.date !== undefined) body.date = patch.date;
  if (patch.time !== undefined) body.time = patch.time ?? '';
  if (patch.sort_order !== undefined) body.sort_order = patch.sort_order;
  if (patch.title !== undefined) body.title = patch.title.trim();
  if (patch.body !== undefined) body.body = patch.body.trim();

  const rec = await pb.collection('journal_entries').update(id, body);
  return mapJournalEntry(rec);
}

export async function deleteJournalEntry(id: string): Promise<void> {
  await pb.collection('journal_entries').delete(id);
}

export async function listTripPhotos(tripId?: string): Promise<TripPhoto[]> {
  const recs = await pb.collection('trip_photos').getFullList({
    ...(tripId ? { filter: `trip = "${tripId}"` } : {}),
    sort: 'created',
  });
  return recs.map(mapTripPhoto);
}

export async function uploadTripPhoto(payload: {
  trip: string;
  visit?: string | null;
  journal_entry?: string | null;
  file: File;
  caption?: string;
  latitude?: number | null;
  longitude?: number | null;
  taken_at?: string | null;
}): Promise<TripPhoto> {
  // Extract EXIF BEFORE preparePhotoForUpload strips metadata via canvas resize
  const needExif =
    payload.latitude === undefined ||
    payload.longitude === undefined ||
    payload.taken_at === undefined;
  const extracted = needExif ? await extractPhotoExif(payload.file) : null;

  const latitude = payload.latitude !== undefined ? payload.latitude : (extracted?.latitude ?? null);
  const longitude =
    payload.longitude !== undefined ? payload.longitude : (extracted?.longitude ?? null);
  const takenAt = payload.taken_at !== undefined ? payload.taken_at : (extracted?.takenAt ?? null);

  const prepared = await preparePhotoForUpload(payload.file);
  const form = new FormData();
  form.append('trip', payload.trip);
  if (payload.visit) form.append('visit', payload.visit);
  if (payload.journal_entry) form.append('journal_entry', payload.journal_entry);
  form.append('file', prepared);
  form.append('caption', payload.caption?.trim() ?? '');
  if (
    latitude !== null &&
    longitude !== null &&
    validateCoordinates(latitude, longitude) === null &&
    !(latitude === 0 && longitude === 0)
  ) {
    form.append('latitude', String(latitude));
    form.append('longitude', String(longitude));
  }
  if (takenAt) {
    form.append('taken_at', takenAt);
  }

  const rec = await pb.collection('trip_photos').create(form, { requestKey: null });
  return mapTripPhoto(rec);
}

export async function updatePhotoLocation(
  id: string,
  coords: { latitude: number | null; longitude: number | null },
): Promise<TripPhoto> {
  const err = validateCoordinates(coords.latitude, coords.longitude);
  if (err) throw new Error(err);
  const hasCoords =
    coords.latitude !== null &&
    coords.longitude !== null &&
    !(coords.latitude === 0 && coords.longitude === 0);
  const rec = await pb.collection('trip_photos').update(id, {
    latitude: hasCoords ? coords.latitude : 0,
    longitude: hasCoords ? coords.longitude : 0,
  });
  return mapTripPhoto(rec);
}

export async function updatePhotoCaption(id: string, caption: string): Promise<TripPhoto> {
  const rec = await pb.collection('trip_photos').update(id, { caption: caption.trim() });
  return mapTripPhoto(rec);
}

export async function deleteTripPhoto(id: string): Promise<void> {
  await pb.collection('trip_photos').delete(id);
}
