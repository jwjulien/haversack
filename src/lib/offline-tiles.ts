import type { OfflineTripPack } from '@/engine';

export const OSM_TILE_CACHE_NAME = 'haversack-osm-tiles-v1';

function isCacheStorageAvailable(): boolean {
  return typeof caches !== 'undefined';
}

export async function getCachedTileBlob(url: string): Promise<Blob | null> {
  if (!isCacheStorageAvailable()) return null;
  try {
    const cache = await caches.open(OSM_TILE_CACHE_NAME);
    const match = await cache.match(url);
    if (!match) return null;
    return await match.blob();
  } catch {
    return null;
  }
}

export async function cacheTileResponse(url: string, response: Response): Promise<void> {
  if (!isCacheStorageAvailable()) return;
  try {
    const cache = await caches.open(OSM_TILE_CACHE_NAME);
    await cache.put(url, response.clone());
  } catch {
    // Quota exceeded or private mode — ignore gracefully
  }
}

export interface TileDownloadProgress {
  completed: number;
  total: number;
  downloaded: number;
  alreadyCached: number;
  failed: number;
}

export interface TileDownloadResult {
  downloaded: number;
  alreadyCached: number;
  failed: number;
  bytes: number;
  cachedUrls: string[];
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Politely downloads a bounded list of OSM tile URLs into Cache Storage,
 * skipping any tiles already cached and throttling requests to respect OSM usage policy.
 */
export async function downloadTilePlan(
  urls: string[],
  options: {
    delayMs?: number;
    signal?: AbortSignal;
    onProgress?: (p: TileDownloadProgress) => void;
  } = {},
): Promise<TileDownloadResult> {
  const delayMs = options.delayMs ?? 200;
  const signal = options.signal;
  const cachedUrls: string[] = [];

  if (!isCacheStorageAvailable() || urls.length === 0) {
    return { downloaded: 0, alreadyCached: 0, failed: 0, bytes: 0, cachedUrls };
  }

  const cache = await caches.open(OSM_TILE_CACHE_NAME);
  let downloaded = 0;
  let alreadyCached = 0;
  let failed = 0;
  let bytes = 0;

  for (let i = 0; i < urls.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const url = urls[i];
    const existing = await cache.match(url);
    if (existing) {
      alreadyCached++;
      cachedUrls.push(url);
      try {
        const b = await existing.blob();
        bytes += b.size;
      } catch {
        bytes += 20 * 1024;
      }
    } else {
      try {
        const res = await fetch(url, { mode: 'cors', signal });
        if (res.ok) {
          const clone = res.clone();
          await cache.put(url, res);
          const blob = await clone.blob();
          bytes += blob.size;
          downloaded++;
          cachedUrls.push(url);
        } else {
          failed++;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        failed++;
      }
      if (i + 1 < urls.length) {
        await sleep(delayMs, signal);
      }
    }

    options.onProgress?.({
      completed: i + 1,
      total: urls.length,
      downloaded,
      alreadyCached,
      failed,
    });
  }

  return { downloaded, alreadyCached, failed, bytes, cachedUrls };
}

/**
 * Deletes map tiles belonging to a removed trip pack that are not referenced
 * by any other still-pinned offline trip pack.
 */
export async function pruneUnusedTiles(
  removedTileUrls: string[],
  remainingPacks: OfflineTripPack[],
): Promise<void> {
  if (!isCacheStorageAvailable() || removedTileUrls.length === 0) return;
  const stillNeeded = new Set<string>();
  for (const pack of remainingPacks) {
    for (const url of pack.tileUrls) {
      stillNeeded.add(url);
    }
  }
  try {
    const cache = await caches.open(OSM_TILE_CACHE_NAME);
    for (const url of removedTileUrls) {
      if (!stillNeeded.has(url)) {
        await cache.delete(url);
      }
    }
  } catch {
    // Ignore cache cleanup errors
  }
}
