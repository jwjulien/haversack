import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import {
  buildUsgsHistoricalTopoTileUrl,
  type PlaceStance,
  type UsgsTopoEraId,
  type WaybackRelease,
} from '@/engine';
import { cacheTileResponse, getCachedTileBlob } from '@/lib/offline-tiles';

export type MapTileStyle = 'themed' | 'osm' | 'satellite';

export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const ESRI_WORLD_IMAGERY_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const ESRI_WORLD_LABELS_URL =
  'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const ESRI_IMAGERY_ATTRIBUTION =
  'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community';
const ESRI_LABELS_ATTRIBUTION = 'Labels &copy; Esri';
const ESRI_WAYBACK_ATTRIBUTION =
  'Historical Imagery &copy; <a href="https://livingatlas.arcgis.com/wayback/">Esri World Imagery Wayback</a>';
const USGS_HTMC_ATTRIBUTION =
  'Historical Topos &copy; <a href="https://www.usgs.gov/">USGS</a> / Esri HTMC';

export interface BasemapLayerOptions {
  showLabels?: boolean;
  isOnline?: boolean;
}

export function resolveEffectiveTileStyle(
  style: MapTileStyle,
  isOnline: boolean,
): MapTileStyle {
  if (style === 'satellite' && !isOnline) {
    return 'themed';
  }
  return style;
}

const OFFLINE_EMPTY_TILE_DATA_URL =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">' +
      '<rect width="256" height="256" fill="#18201c"/>' +
      '<path d="M0 0h256v256" fill="none" stroke="#26322b" stroke-width="1"/>' +
      '</svg>',
  );

class OfflineAwareTileLayer extends L.TileLayer {
  override createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('role', 'presentation');
    const url = this.getTileUrl(coords);

    const renderBlob = (blob: Blob) => {
      const objectUrl = URL.createObjectURL(blob);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        done(undefined, img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        done(new Error('Failed to decode cached map tile'), img);
      };
      img.src = objectUrl;
    };

    void (async () => {
      try {
        const cached = await getCachedTileBlob(url);
        if (cached) {
          renderBlob(cached);
          return;
        }
      } catch {
        // Fall through to network
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        img.onload = () => done(undefined, img);
        img.src = OFFLINE_EMPTY_TILE_DATA_URL;
        return;
      }

      try {
        const res = await fetch(url, { mode: 'cors' });
        if (res.ok) {
          void cacheTileResponse(url, res);
          const blob = await res.blob();
          renderBlob(blob);
          return;
        }
      } catch {
        // Fall back to direct image load if fetch/CORS fails
      }

      img.onload = () => done(undefined, img);
      img.onerror = () => done(new Error('Tile load failed'), img);
      img.src = url;
    })();

    return img;
  }
}

export function isLightColorScheme(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: light)').matches
  );
}

export function isOfflineAwareTileLayer(layer: L.Layer): boolean {
  return layer instanceof OfflineAwareTileLayer;
}

export function createTileLayer(style: MapTileStyle): L.TileLayer {
  if (style === 'satellite') {
    return L.tileLayer(ESRI_WORLD_IMAGERY_URL, {
      maxZoom: 19,
      zIndex: 1,
      attribution: ESRI_IMAGERY_ATTRIBUTION,
    });
  }
  const useDarkFilter = style === 'themed' && !isLightColorScheme();
  return new OfflineAwareTileLayer(OSM_TILE_URL, {
    maxZoom: 19,
    className: useDarkFilter ? 'hs-tiles-dark' : '',
    attribution: OSM_ATTRIBUTION,
  });
}

/**
 * Builds the active basemap layer group.
 * - 'themed' and 'osm' use OfflineAwareTileLayer (backed by OSM Cache Storage).
 * - 'satellite' uses plain online-only L.TileLayer (never cached in Cache Storage),
 *   with an optional Esri World Boundaries & Places labels overlay rendered above
 *   imagery (zIndex 2) and strictly below vector/marker panes.
 * - Automatically falls back to 'themed' OSM when offline.
 */
export function createBasemapLayerGroup(
  style: MapTileStyle,
  options: BasemapLayerOptions = {},
): L.LayerGroup {
  const isOnline = options.isOnline ?? (typeof navigator === 'undefined' ? true : navigator.onLine);
  const effectiveStyle = resolveEffectiveTileStyle(style, isOnline);

  if (effectiveStyle === 'satellite') {
    const layers: L.TileLayer[] = [
      L.tileLayer(ESRI_WORLD_IMAGERY_URL, {
        maxZoom: 19,
        zIndex: 1,
        attribution: ESRI_IMAGERY_ATTRIBUTION,
      }),
    ];
    if (options.showLabels !== false) {
      layers.push(
        L.tileLayer(ESRI_WORLD_LABELS_URL, {
          maxZoom: 19,
          zIndex: 3,
          attribution: ESRI_LABELS_ATTRIBUTION,
        }),
      );
    }
    return L.layerGroup(layers);
  }

  return L.layerGroup([createTileLayer(effectiveStyle)]);
}

/**
 * Creates a plain online-only Esri World Imagery Wayback overlay tile layer (never cached
 * in offline Cache Storage). Renders at zIndex 2 — above current Satellite (1) and below
 * Hybrid Labels (3) and Leaflet vector/marker panes.
 */
export function createWaybackTileLayer(release: WaybackRelease, opacity = 1): L.TileLayer {
  return L.tileLayer(release.tileUrlTemplate, {
    maxZoom: 19,
    zIndex: 2,
    opacity: Math.max(0, Math.min(1, opacity)),
    attribution: ESRI_WAYBACK_ATTRIBUTION,
  });
}

class UsgsHistoricalTopoLayer extends L.TileLayer {
  private readonly eraId: UsgsTopoEraId;

  constructor(eraId: UsgsTopoEraId, options: L.TileLayerOptions) {
    super('', options);
    this.eraId = eraId;
  }

  override getTileUrl(coords: L.Coords): string {
    return buildUsgsHistoricalTopoTileUrl(coords.z, coords.x, coords.y, this.eraId);
  }
}

/**
 * Creates a plain online-only USGS Historical Topographic Map Collection (HTMC) tile layer
 * (never cached in offline Cache Storage). Uses maxNativeZoom 16 with maxZoom 19 so zooming
 * closely on a ruin stretches the crisp zoom-16 quad cleanly instead of showing blank tiles.
 */
export function createUsgsHistoricalTopoLayer(
  eraId: UsgsTopoEraId = 'all',
  opacity = 1,
): L.TileLayer {
  return new UsgsHistoricalTopoLayer(eraId, {
    minZoom: 5,
    maxNativeZoom: 16,
    maxZoom: 19,
    zIndex: 2,
    opacity: Math.max(0, Math.min(1, opacity)),
    attribution: USGS_HTMC_ATTRIBUTION,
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

export function createSpotPinIcon(stance: PlaceStance): L.DivIcon {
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

export function createDiscoverPinIcon(
  lens: 'notable' | 'outdoors' | 'culture',
  selected = false,
): L.DivIcon {
  const cls = `hs-discover-pin hs-discover-pin-${lens}${selected ? ' is-selected' : ''}`;
  const size = selected ? 26 : 20;
  return L.divIcon({
    className: 'hs-pin-wrapper',
    html: `<span class="${cls}"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2 + 2)],
  });
}

export function createWaypointPinIcon(index: number): L.DivIcon {
  return L.divIcon({
    className: 'hs-pin-wrapper',
    html: `<span class="hs-waypoint-pin">W${index}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -15],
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
