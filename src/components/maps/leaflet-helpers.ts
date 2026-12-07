import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import type { SpotStance } from '@/engine';

export type MapTileStyle = 'themed' | 'osm';

export function isLightColorScheme(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: light)').matches
  );
}

export function createTileLayer(style: MapTileStyle): L.TileLayer {
  const useDarkFilter = style === 'themed' && !isLightColorScheme();
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    className: useDarkFilter ? 'hs-tiles-dark' : '',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function createDestinationPinIcon(isVisited: boolean): L.DivIcon {
  const cls = isVisited ? 'hs-pin hs-pin-visited' : 'hs-pin hs-pin-wishlist';
  return L.divIcon({
    className: 'hs-pin-wrapper',
    html: `<span class="${cls}"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -12],
  });
}

export function createSpotPinIcon(stance: SpotStance): L.DivIcon {
  const cls =
    stance === 'avoid'
      ? 'hs-pin hs-pin-avoid'
      : stance === 'neutral'
        ? 'hs-pin hs-pin-neutral'
        : 'hs-pin hs-pin-visited';
  return L.divIcon({
    className: 'hs-pin-wrapper',
    html: `<span class="${cls}"></span>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    popupAnchor: [0, -11],
  });
}

export function createRouteStopIcon(
  stopNumber: number,
  isVisited: boolean,
  color?: string,
): L.DivIcon {
  const cls = isVisited ? 'hs-stop-pin hs-stop-visited' : 'hs-stop-pin hs-stop-planned';
  const styleAttr = color ? ` style="background:${color}"` : '';
  return L.divIcon({
    className: 'hs-pin-wrapper',
    html: `<span class="${cls}"${styleAttr}>${stopNumber}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

export function createBasePinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'hs-pin-wrapper',
    html: '<span class="hs-base-pin" title="Home Base">⌂</span>',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -15],
  });
}

export function createPickerPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'hs-pin-wrapper',
    html: '<span class="hs-pin hs-pin-picker"></span>',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

export interface GeocodingResult {
  latitude: number;
  longitude: number;
  displayName: string;
}

/**
 * Explicit-trigger Nominatim place lookup (never called per-keystroke).
 */
export async function searchPlaceNominatim(query: string): Promise<GeocodingResult | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Place search failed (${res.status}).`);
  }
  const data = (await res.json()) as Array<{ lat?: string; lon?: string; display_name?: string }>;
  if (!Array.isArray(data) || data.length === 0) return null;

  const first = data[0];
  const latitude = Number(first.lat);
  const longitude = Number(first.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  return {
    latitude: Number(latitude.toFixed(5)),
    longitude: Number(longitude.toFixed(5)),
    displayName: first.display_name ?? trimmed,
  };
}
