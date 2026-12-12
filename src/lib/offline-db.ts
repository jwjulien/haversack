import type { OfflineTripPack, OutboxItem } from '@/engine';

const DB_NAME = 'haversack-offline';
const DB_VERSION = 1;

export interface StoredMediaBlob {
  key: string;
  tripId: string;
  kind: 'photo_thumb' | 'outbox_photo' | 'outbox_receipt' | 'document';
  blob: Blob;
  mimeType: string;
  bytes: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error('IndexedDB is not available in this browser.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('trip_packs')) {
        db.createObjectStore('trip_packs', { keyPath: 'tripId' });
      }
      if (!db.objectStoreNames.contains('media_blobs')) {
        const blobs = db.createObjectStore('media_blobs', { keyPath: 'key' });
        blobs.createIndex('tripId', 'tripId', { unique: false });
      }
      if (!db.objectStoreNames.contains('outbox')) {
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('tripId', 'tripId', { unique: false });
        outbox.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open offline database.'));
    };
  });

  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Best-effort only
  }
  return false;
}

// ── Trip Packs ───────────────────────────────────────────────────────────────

export async function dbGetTripPack(tripId: string): Promise<OfflineTripPack | null> {
  if (!isIndexedDbAvailable()) return null;
  const db = await openDb();
  const tx = db.transaction('trip_packs', 'readonly');
  const res = await reqToPromise(tx.objectStore('trip_packs').get(tripId));
  return (res as OfflineTripPack | undefined) ?? null;
}

export async function dbListTripPacks(): Promise<OfflineTripPack[]> {
  if (!isIndexedDbAvailable()) return [];
  const db = await openDb();
  const tx = db.transaction('trip_packs', 'readonly');
  const res = await reqToPromise(tx.objectStore('trip_packs').getAll());
  return (res as OfflineTripPack[]) ?? [];
}

export async function dbPutTripPack(pack: OfflineTripPack): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('trip_packs', 'readwrite');
  tx.objectStore('trip_packs').put(pack);
  await txDone(tx);
}

export async function dbDeleteTripPack(tripId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('trip_packs', 'readwrite');
  tx.objectStore('trip_packs').delete(tripId);
  await txDone(tx);
}

// ── Media Blobs ──────────────────────────────────────────────────────────────

export async function dbPutMediaBlob(entry: StoredMediaBlob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('media_blobs', 'readwrite');
  tx.objectStore('media_blobs').put(entry);
  await txDone(tx);
}

export async function dbGetMediaBlob(key: string): Promise<StoredMediaBlob | null> {
  if (!isIndexedDbAvailable()) return null;
  const db = await openDb();
  const tx = db.transaction('media_blobs', 'readonly');
  const res = await reqToPromise(tx.objectStore('media_blobs').get(key));
  return (res as StoredMediaBlob | undefined) ?? null;
}

export async function dbDeleteMediaBlob(key: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  const tx = db.transaction('media_blobs', 'readwrite');
  tx.objectStore('media_blobs').delete(key);
  await txDone(tx);
}

export async function dbDeleteTripPackBlobs(tripId: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  const tx = db.transaction('media_blobs', 'readwrite');
  const store = tx.objectStore('media_blobs');
  const index = store.index('tripId');
  const all = (await reqToPromise(index.getAll(tripId))) as StoredMediaBlob[];
  for (const item of all) {
    // Never delete blobs still referenced by unsynced outbox items
    if (item.kind === 'photo_thumb' || item.kind === 'document') {
      store.delete(item.key);
    }
  }
  await txDone(tx);
}

// ── Outbox ───────────────────────────────────────────────────────────────────

export async function dbListOutbox(): Promise<OutboxItem[]> {
  if (!isIndexedDbAvailable()) return [];
  const db = await openDb();
  const tx = db.transaction('outbox', 'readonly');
  const res = (await reqToPromise(tx.objectStore('outbox').getAll())) as OutboxItem[];
  return res.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function dbPutOutboxItem(item: OutboxItem): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('outbox', 'readwrite');
  tx.objectStore('outbox').put(item);
  await txDone(tx);
}

export async function dbDeleteOutboxItem(id: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  const tx = db.transaction('outbox', 'readwrite');
  tx.objectStore('outbox').delete(id);
  await txDone(tx);
}
