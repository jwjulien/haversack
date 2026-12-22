import type { DiscoveredPlace, DiscoveryLens, RegionGuide } from '@/engine';
import { pb } from './pocketbase';

export interface DiscoverNearbyResponse {
  items: DiscoveredPlace[];
  warnings: string[];
}

export interface DiscoverSearchResponse {
  items: DiscoveredPlace[];
  warning?: string;
}

export interface DiscoverRegionResponse {
  guide: RegionGuide | null;
}

/**
 * Fetches nearby discoverable places from the keyless PocketBase proxy
 * (Wikipedia GeoSearch + OpenStreetMap Overpass).
 */
export async function fetchDiscoverNearby(params: {
  lat: number;
  lng: number;
  radiusM: number;
  lens: DiscoveryLens | 'all';
}): Promise<DiscoverNearbyResponse> {
  const qs = new URLSearchParams({
    lat: String(params.lat),
    lng: String(params.lng),
    radius_m: String(Math.round(params.radiusM)),
    lens: params.lens,
  });
  const res = await pb.send<DiscoverNearbyResponse>(`/api/haversack/discover/nearby?${qs.toString()}`, {
    method: 'GET',
    requestKey: null,
  });
  return {
    items: Array.isArray(res?.items) ? res.items : [],
    warnings: Array.isArray(res?.warnings) ? res.warnings : [],
  };
}

/**
 * Searches for named places/regions via the keyless PocketBase Nominatim proxy.
 */
export async function fetchDiscoverSearch(params: {
  query: string;
  lat?: number | null;
  lng?: number | null;
}): Promise<DiscoverSearchResponse> {
  const q = params.query.trim();
  if (q.length < 2) return { items: [] };
  const qs = new URLSearchParams({ q });
  if (typeof params.lat === 'number' && typeof params.lng === 'number') {
    qs.set('lat', String(params.lat));
    qs.set('lng', String(params.lng));
  }
  const res = await pb.send<DiscoverSearchResponse>(`/api/haversack/discover/search?${qs.toString()}`, {
    method: 'GET',
    requestKey: null,
  });
  return {
    items: Array.isArray(res?.items) ? res.items : [],
    warning: res?.warning,
  };
}

/**
 * Fetches a curated Wikivoyage Region Guide (See / Do / Eat / Drink / Sleep / Buy)
 * for a named region, island, or town.
 */
export async function fetchDiscoverRegion(query: string): Promise<DiscoverRegionResponse> {
  const q = query.trim();
  if (q.length < 2) return { guide: null };
  const qs = new URLSearchParams({ q });
  const res = await pb.send<DiscoverRegionResponse>(
    `/api/haversack/discover/region?${qs.toString()}`,
    {
      method: 'GET',
      requestKey: null,
    },
  );
  return {
    guide: res?.guide ?? null,
  };
}
