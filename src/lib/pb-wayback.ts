import type { WaybackRelease } from '@/engine';
import { pb } from './pocketbase';

interface WaybackReleasesResponse {
  releases?: WaybackRelease[];
  fetchedAt?: string;
}

interface WaybackLocalChangesResponse {
  releaseNums?: number[];
  tile?: { z: number; x: number; y: number };
}

let cachedSessionReleases: WaybackRelease[] | null = null;
let inflightReleasesPromise: Promise<WaybackRelease[]> | null = null;

/**
 * Fetches the global Esri World Imagery Wayback catalog from the PocketBase proxy
 * and memoizes it for the current browser session.
 */
export async function fetchWaybackReleases(): Promise<WaybackRelease[]> {
  if (cachedSessionReleases && cachedSessionReleases.length > 0) {
    return cachedSessionReleases;
  }
  if (inflightReleasesPromise) {
    return inflightReleasesPromise;
  }

  inflightReleasesPromise = pb
    .send<WaybackReleasesResponse>('/api/haversack/maps/wayback/releases', {
      method: 'GET',
    })
    .then((res) => {
      const list = Array.isArray(res?.releases) ? res.releases : [];
      if (list.length > 0) {
        cachedSessionReleases = list;
      }
      return list;
    })
    .finally(() => {
      inflightReleasesPromise = null;
    });

  return inflightReleasesPromise;
}

/**
 * Fetches the Wayback release numbers that introduced distinct imagery updates
 * at the given coordinate and zoom level.
 */
export async function fetchWaybackLocalChanges(
  lat: number,
  lng: number,
  zoom: number,
): Promise<number[]> {
  const query = new URLSearchParams({
    lat: lat.toFixed(5),
    lng: lng.toFixed(5),
    zoom: String(Math.round(zoom)),
  });
  const res = await pb.send<WaybackLocalChangesResponse>(
    `/api/haversack/maps/wayback/local-changes?${query.toString()}`,
    { method: 'GET' },
  );
  return Array.isArray(res?.releaseNums) ? res.releaseNums : [];
}
