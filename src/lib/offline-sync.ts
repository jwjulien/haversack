import { createSignal } from 'solid-js';
import {
  coalesceVisitPatch,
  type ExpenseStatus,
  type OfflineVisitPatch,
  type OutboxExpenseCreate,
  type OutboxItem,
  type OutboxJournalCreate,
  type OutboxPhotoUpload,
  type OutboxReceiptRef,
  type OutboxVisitUpdate,
} from '@/engine';
import { extractPhotoExif } from './exif';
import {
  dbDeleteMediaBlob,
  dbDeleteOutboxItem,
  dbGetMediaBlob,
  dbListOutbox,
  dbPutMediaBlob,
  dbPutOutboxItem,
} from './offline-db';
import { refreshOfflinePackIndex, revokeCachedBlobUrl } from './offline-packs';
import { createExpense, uploadExpenseReceipts } from './pb-budget';
import { createJournalEntry, preparePhotoForUpload, uploadTripPhoto } from './pb-journal';
import { updateVisit } from './pb-places';
import { currentUser, isAuthenticated } from './pocketbase';

const [items, setItems] = createSignal<OutboxItem[]>([]);
const [syncing, setSyncing] = createSignal(false);
const [lastError, setLastError] = createSignal<string | null>(null);
const [version, setVersion] = createSignal(0);

let runtimeInitialized = false;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ob_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function outboxItems(): OutboxItem[] {
  return items();
}

export function pendingOutboxCount(): number {
  return items().length;
}

export function failedOutboxCount(): number {
  return items().filter((i) => i.status === 'failed').length;
}

export function syncingOutbox(): boolean {
  return syncing();
}

export function lastSyncError(): string | null {
  return lastError();
}

export function syncVersion(): number {
  return version();
}

export async function refreshOutboxIndex(): Promise<OutboxItem[]> {
  try {
    const all = await dbListOutbox();
    setItems(all);
    return all;
  } catch {
    return [];
  }
}

export async function enqueueJournalEntry(
  tripId: string,
  payload: {
    date: string;
    time: string | null;
    sort_order: number;
    title: string;
    body: string;
  },
): Promise<OutboxJournalCreate> {
  if (!payload.date) throw new Error('Date is required for a journal entry.');
  if (!payload.body.trim()) throw new Error('Journal entry body cannot be empty.');

  const id = generateId();
  const item: OutboxJournalCreate = {
    id,
    tripId,
    kind: 'journal.create',
    createdAt: new Date().toISOString(),
    status: 'pending',
    tempId: `local:journal:${id}`,
    payload: {
      date: payload.date,
      time: payload.time,
      sort_order: payload.sort_order,
      title: payload.title.trim(),
      body: payload.body.trim(),
      author: currentUser()?.id ?? null,
    },
  };
  await dbPutOutboxItem(item);
  await refreshOutboxIndex();
  setVersion((v) => v + 1);
  return item;
}

export async function enqueueTripPhoto(payload: {
  trip: string;
  visit?: string | null;
  journal_entry?: string | null;
  file: File;
  caption?: string;
  latitude?: number | null;
  longitude?: number | null;
  taken_at?: string | null;
}): Promise<OutboxPhotoUpload> {
  // Extract EXIF BEFORE preparePhotoForUpload strips metadata
  const needExif =
    payload.latitude === undefined ||
    payload.longitude === undefined ||
    payload.taken_at === undefined;
  const extracted = needExif ? await extractPhotoExif(payload.file) : null;
  const latitude = payload.latitude !== undefined ? payload.latitude : (extracted?.latitude ?? null);
  const longitude =
    payload.longitude !== undefined ? payload.longitude : (extracted?.longitude ?? null);
  const taken_at = payload.taken_at !== undefined ? payload.taken_at : (extracted?.takenAt ?? null);

  const prepared = await preparePhotoForUpload(payload.file);
  const id = generateId();
  const blobKey = `outbox_photo:${id}`;

  await dbPutMediaBlob({
    key: blobKey,
    tripId: payload.trip,
    kind: 'outbox_photo',
    blob: prepared,
    mimeType: prepared.type || 'image/jpeg',
    bytes: prepared.size,
  });

  const item: OutboxPhotoUpload = {
    id,
    tripId: payload.trip,
    kind: 'photo.upload',
    createdAt: new Date().toISOString(),
    status: 'pending',
    tempId: `local:photo:${id}`,
    payload: {
      visit: payload.visit ?? null,
      journal_entry: payload.journal_entry ?? null,
      caption: payload.caption?.trim() ?? '',
      blobKey,
      fileName: prepared.name || 'photo.jpg',
      mimeType: prepared.type || 'image/jpeg',
      uploaded_by: currentUser()?.id ?? null,
      latitude,
      longitude,
      taken_at,
    },
  };
  await dbPutOutboxItem(item);
  await refreshOutboxIndex();
  setVersion((v) => v + 1);
  return item;
}

export async function enqueueVisitUpdate(
  tripId: string,
  visitId: string,
  patch: OfflineVisitPatch,
): Promise<OutboxVisitUpdate> {
  const existing = items().find(
    (i): i is OutboxVisitUpdate => i.kind === 'visit.update' && i.visitId === visitId,
  );
  const item: OutboxVisitUpdate = existing
    ? {
        ...existing,
        status: 'pending',
        error: null,
        patch: coalesceVisitPatch(existing.patch, patch),
      }
    : {
        id: generateId(),
        tripId,
        kind: 'visit.update',
        createdAt: new Date().toISOString(),
        status: 'pending',
        visitId,
        patch,
      };
  await dbPutOutboxItem(item);
  await refreshOutboxIndex();
  setVersion((v) => v + 1);
  return item;
}

export async function enqueueExpense(
  tripId: string,
  payload: {
    category: string;
    visit: string | null;
    lodging?: string | null;
    transit?: string | null;
    title: string;
    status: ExpenseStatus;
    amount: number;
    currency: string;
    home_amount: number | null;
    date: string | null;
    notes: string;
  },
  receiptFiles: File[] = [],
): Promise<OutboxExpenseCreate> {
  const title = payload.title.trim();
  if (!title) throw new Error('Expense title is required.');
  if (!payload.category) throw new Error('Budget category is required.');

  const id = generateId();
  const receiptBlobs: OutboxReceiptRef[] = [];

  for (let i = 0; i < receiptFiles.length; i++) {
    const raw = receiptFiles[i];
    const prepared =
      raw.type === 'application/pdf' || raw.name.toLowerCase().endsWith('.pdf')
        ? raw
        : await preparePhotoForUpload(raw, 2048);
    const blobKey = `outbox_receipt:${id}:${i}`;
    await dbPutMediaBlob({
      key: blobKey,
      tripId,
      kind: 'outbox_receipt',
      blob: prepared,
      mimeType: prepared.type || 'image/jpeg',
      bytes: prepared.size,
    });
    receiptBlobs.push({
      blobKey,
      fileName: prepared.name || `receipt_${i + 1}.jpg`,
      mimeType: prepared.type || 'image/jpeg',
    });
  }

  const item: OutboxExpenseCreate = {
    id,
    tripId,
    kind: 'expense.create',
    createdAt: new Date().toISOString(),
    status: 'pending',
    tempId: `local:expense:${id}`,
    payload: {
      category: payload.category,
      visit: payload.visit,
      lodging: payload.lodging ?? null,
      transit: payload.transit ?? null,
      title,
      status: payload.status,
      amount: payload.amount,
      currency: payload.currency,
      home_amount: payload.home_amount,
      date: payload.date,
      notes: payload.notes.trim(),
    },
    receiptBlobs,
  };

  await dbPutOutboxItem(item);
  await refreshOutboxIndex();
  setVersion((v) => v + 1);
  return item;
}

export async function discardOutboxItem(id: string): Promise<void> {
  const target = items().find((i) => i.id === id);
  if (target) {
    if (target.kind === 'photo.upload') {
      await dbDeleteMediaBlob(target.payload.blobKey);
      revokeCachedBlobUrl(target.payload.blobKey);
    } else if (target.kind === 'expense.create') {
      for (const r of target.receiptBlobs) {
        await dbDeleteMediaBlob(r.blobKey);
        revokeCachedBlobUrl(r.blobKey);
      }
    }
  }
  await dbDeleteOutboxItem(id);
  await refreshOutboxIndex();
  setVersion((v) => v + 1);
}

/**
 * Drains queued offline mutations sequentially to PocketBase.
 * Resolves temporary `local:journal:*` IDs for any queued photos attached to offline journal entries.
 */
export async function syncOutbox(): Promise<{ synced: number; failed: number }> {
  if (syncing()) return { synced: 0, failed: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }
  if (!isAuthenticated()) {
    setLastError('Sign in to sync pending offline changes.');
    return { synced: 0, failed: 0 };
  }

  const queue = await refreshOutboxIndex();
  if (queue.length === 0) {
    setLastError(null);
    return { synced: 0, failed: 0 };
  }

  setSyncing(true);
  setLastError(null);
  let synced = 0;
  let failed = 0;
  const journalIdMap = new Map<string, string>();

  try {
    for (const item of queue) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;

      await dbPutOutboxItem({ ...item, status: 'syncing', error: null });
      await refreshOutboxIndex();

      try {
        if (item.kind === 'journal.create') {
          const created = await createJournalEntry({
            trip: item.tripId,
            date: item.payload.date,
            time: item.payload.time,
            sort_order: item.payload.sort_order,
            title: item.payload.title,
            body: item.payload.body,
          });
          journalIdMap.set(item.tempId, created.id);
          await dbDeleteOutboxItem(item.id);
          synced++;
        } else if (item.kind === 'photo.upload') {
          const resolvedJournalId = item.payload.journal_entry
            ? (journalIdMap.get(item.payload.journal_entry) ??
              (item.payload.journal_entry.startsWith('local:')
                ? null
                : item.payload.journal_entry))
            : null;
          const media = await dbGetMediaBlob(item.payload.blobKey);
          if (!media) {
            throw new Error('Cached photo blob is missing from local storage.');
          }
          const file = new File([media.blob], item.payload.fileName, {
            type: item.payload.mimeType || media.mimeType || 'image/jpeg',
          });
          await uploadTripPhoto({
            trip: item.tripId,
            visit: item.payload.visit,
            journal_entry: resolvedJournalId,
            file,
            caption: item.payload.caption,
            latitude: item.payload.latitude ?? null,
            longitude: item.payload.longitude ?? null,
            taken_at: item.payload.taken_at ?? null,
          });
          await dbDeleteMediaBlob(item.payload.blobKey);
          revokeCachedBlobUrl(item.payload.blobKey);
          await dbDeleteOutboxItem(item.id);
          synced++;
        } else if (item.kind === 'visit.update') {
          await updateVisit(item.visitId, item.patch);
          await dbDeleteOutboxItem(item.id);
          synced++;
        } else if (item.kind === 'expense.create') {
          const created = await createExpense({
            trip: item.tripId,
            ...item.payload,
          });
          if (item.receiptBlobs.length > 0) {
            const files: File[] = [];
            for (const ref of item.receiptBlobs) {
              const media = await dbGetMediaBlob(ref.blobKey);
              if (media) {
                files.push(
                  new File([media.blob], ref.fileName, {
                    type: ref.mimeType || media.mimeType || 'image/jpeg',
                  }),
                );
              }
            }
            if (files.length > 0) {
              await uploadExpenseReceipts(created.id, files);
            }
            for (const ref of item.receiptBlobs) {
              await dbDeleteMediaBlob(ref.blobKey);
              revokeCachedBlobUrl(ref.blobKey);
            }
          }
          await dbDeleteOutboxItem(item.id);
          synced++;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed.';
        await dbPutOutboxItem({ ...item, status: 'failed', error: msg });
        setLastError(msg);
        failed++;
      }

      await refreshOutboxIndex();
    }
  } finally {
    setSyncing(false);
    if (synced > 0) {
      setVersion((v) => v + 1);
    }
  }

  return { synced, failed };
}

/**
 * Initializes offline indexes and wires automatic sync on reconnect.
 * Safe to call multiple times (idempotent).
 */
export function initOfflineRuntime(): void {
  if (runtimeInitialized || typeof window === 'undefined') return;
  runtimeInitialized = true;

  void Promise.all([refreshOfflinePackIndex(), refreshOutboxIndex()]).then(() => {
    if (navigator.onLine && isAuthenticated() && pendingOutboxCount() > 0) {
      void syncOutbox();
    }
  });

  window.addEventListener('online', () => {
    if (isAuthenticated() && pendingOutboxCount() > 0) {
      void syncOutbox();
    }
  });
}
