export interface WaybackRelease {
  releaseNum: number;
  releaseDateLabel: string;
  itemTitle: string;
  tileUrlTemplate: string;
  layerIdentifier: string;
}

export interface TileCoords {
  z: number;
  x: number;
  y: number;
}

/**
 * Converts WGS84 latitude/longitude into Web Mercator slippy-map tile indices (z, x, y).
 */
export function latLngToTileCoords(lat: number, lng: number, zoom: number): TileCoords {
  const z = Math.max(0, Math.min(20, Math.round(zoom)));
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const n = Math.pow(2, z);
  const x = Math.max(0, Math.min(n - 1, Math.floor(((lng + 180) / 360) * n)));
  const latRad = (clampedLat * Math.PI) / 180;
  const y = Math.max(
    0,
    Math.min(
      n - 1,
      Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n),
    ),
  );
  return { z, x, y };
}

/**
 * Parses Esri's keyed `waybackconfig.json` object into a newest-first array of releases.
 */
export function parseWaybackConfig(raw: Record<string, unknown>): WaybackRelease[] {
  const releases: WaybackRelease[] = [];

  for (const [key, value] of Object.entries(raw)) {
    const releaseNum = Number(key);
    if (!Number.isFinite(releaseNum) || !value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>;
    const itemTitle = String(item.itemTitle ?? '');
    const dateMatch = itemTitle.match(/(\d{4}-\d{2}-\d{2})/);
    const releaseDateLabel = dateMatch ? dateMatch[1] : '';
    const rawUrl = String(item.itemURL ?? '');
    const tileUrlTemplate = rawUrl
      ? rawUrl.replace('{level}', '{z}').replace('{row}', '{y}').replace('{col}', '{x}')
      : `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${releaseNum}/{z}/{y}/{x}`;

    releases.push({
      releaseNum,
      releaseDateLabel,
      itemTitle: itemTitle || `Wayback ${releaseNum}`,
      tileUrlTemplate,
      layerIdentifier: String(item.layerIdentifier ?? ''),
    });
  }

  releases.sort((a, b) => {
    if (a.releaseDateLabel !== b.releaseDateLabel) {
      return a.releaseDateLabel < b.releaseDateLabel ? 1 : -1;
    }
    return b.releaseNum - a.releaseNum;
  });

  return releases;
}

/**
 * Collapses consecutive identical-size tile runs (in newest-first order),
 * keeping the earliest release where each distinct tile size appeared.
 */
export function dedupeWaybackTileSizes(
  entries: ReadonlyArray<{ releaseNum: number; size: number }>,
): number[] {
  const result: number[] = [];
  for (let i = 0; i < entries.length; i++) {
    const cur = entries[i];
    const next = i + 1 < entries.length ? entries[i + 1] : null;
    if (next && cur.size > 0 && cur.size === next.size) {
      continue;
    }
    if (!result.includes(cur.releaseNum)) {
      result.push(cur.releaseNum);
    }
  }
  return result;
}

/**
 * Filters the global Wayback catalog down to local-change releases when `localOnly` is active.
 */
export function filterWaybackReleases(
  all: readonly WaybackRelease[],
  localReleaseNums: readonly number[] | null,
  localOnly: boolean,
): WaybackRelease[] {
  if (!localOnly || !localReleaseNums || localReleaseNums.length === 0) {
    return [...all];
  }
  const allowed = new Set(localReleaseNums);
  return all.filter((r) => allowed.has(r.releaseNum));
}

/**
 * Steps to the adjacent older or newer release in a newest-first release list.
 * Index 0 is newest; index length - 1 is oldest.
 */
export function stepWaybackRelease(
  releases: readonly WaybackRelease[],
  currentReleaseNum: number | null,
  direction: 'older' | 'newer',
): WaybackRelease | null {
  if (releases.length === 0) return null;
  const currentIdx =
    currentReleaseNum === null
      ? -1
      : releases.findIndex((r) => r.releaseNum === currentReleaseNum);

  if (currentIdx === -1) {
    return direction === 'older' ? releases[releases.length - 1] : releases[0];
  }

  const nextIdx = direction === 'older' ? currentIdx + 1 : currentIdx - 1;
  if (nextIdx < 0 || nextIdx >= releases.length) return null;
  return releases[nextIdx];
}

export type HistoricalSourceMode = 'wayback' | 'usgs_topo';

export type UsgsTopoEraId = 'all' | '1879_1939' | '1940_1959' | '1960_1979' | '1980_2006';

export interface UsgsTopoEra {
  id: UsgsTopoEraId;
  label: string;
  startMs: number | null;
  endMs: number | null;
}

export const USGS_HISTORICAL_TOPO_IMAGE_SERVER_URL =
  'https://historical1.arcgis.com/arcgis/rest/services/USA_Historical_Topo_Maps/ImageServer/exportImage';

export const USGS_TOPO_ERAS: readonly UsgsTopoEra[] = [
  { id: 'all', label: 'All Vintage (1879–2006)', startMs: null, endMs: null },
  {
    id: '1879_1939',
    label: '1879–1939 (Early)',
    startMs: Date.UTC(1879, 0, 1),
    endMs: Date.UTC(1939, 11, 31, 23, 59, 59),
  },
  {
    id: '1940_1959',
    label: '1940–1959 (Mid-Century)',
    startMs: Date.UTC(1940, 0, 1),
    endMs: Date.UTC(1959, 11, 31, 23, 59, 59),
  },
  {
    id: '1960_1979',
    label: '1960–1979 (60s–70s)',
    startMs: Date.UTC(1960, 0, 1),
    endMs: Date.UTC(1979, 11, 31, 23, 59, 59),
  },
  {
    id: '1980_2006',
    label: '1980–2006 (Late 20th C.)',
    startMs: Date.UTC(1980, 0, 1),
    endMs: Date.UTC(2006, 11, 31, 23, 59, 59),
  },
];

const WEB_MERCATOR_ORIGIN_SHIFT = 20037508.342789244;

/**
 * Converts Web Mercator slippy-map tile indices (z, x, y) into an EPSG:3857 bounding box
 * in meters: [minX, minY, maxX, maxY].
 */
export function tileCoordsToWebMercatorBbox(
  z: number,
  x: number,
  y: number,
): [number, number, number, number] {
  const n = Math.pow(2, z);
  const tileSpan = (2 * WEB_MERCATOR_ORIGIN_SHIFT) / n;
  const minX = -WEB_MERCATOR_ORIGIN_SHIFT + x * tileSpan;
  const maxX = -WEB_MERCATOR_ORIGIN_SHIFT + (x + 1) * tileSpan;
  const maxY = WEB_MERCATOR_ORIGIN_SHIFT - y * tileSpan;
  const minY = WEB_MERCATOR_ORIGIN_SHIFT - (y + 1) * tileSpan;
  return [minX, minY, maxX, maxY];
}

/**
 * Builds an ArcGIS ImageServer exportImage tile URL for the USGS Historical Topographic
 * Map Collection (HTMC), with optional era time filtering.
 */
export function buildUsgsHistoricalTopoTileUrl(
  z: number,
  x: number,
  y: number,
  eraId: UsgsTopoEraId = 'all',
): string {
  const [minX, minY, maxX, maxY] = tileCoordsToWebMercatorBbox(z, x, y);
  const bbox = `${minX.toFixed(3)},${minY.toFixed(3)},${maxX.toFixed(3)},${maxY.toFixed(3)}`;
  const era = USGS_TOPO_ERAS.find((e) => e.id === eraId);
  const timePart =
    era && era.startMs !== null && era.endMs !== null ? `&time=${era.startMs},${era.endMs}` : '';
  return `${USGS_HISTORICAL_TOPO_IMAGE_SERVER_URL}?f=image&bbox=${bbox}&bboxSR=3857&imageSR=3857&size=256,256&format=jpgpng${timePart}`;
}

/**
 * Lightweight bounding-box check for US USGS HTMC coverage
 * (contiguous US, Alaska, Hawaii, and Puerto Rico / USVI).
 */
export function isWithinUsCoverage(lat: number, lng: number): boolean {
  // Contiguous US (generous box)
  if (lat >= 24.0 && lat <= 49.6 && lng >= -125.5 && lng <= -66.5) return true;
  // Alaska (including Aleutians crossing dateline)
  if (lat >= 51.0 && lat <= 71.8 && (lng <= -129.5 || lng >= 172.0)) return true;
  // Hawaii
  if (lat >= 18.5 && lat <= 22.6 && lng >= -161.0 && lng <= -154.5) return true;
  // Puerto Rico & USVI
  if (lat >= 17.5 && lat <= 18.7 && lng >= -67.6 && lng <= -64.4) return true;
  return false;
}

/**
 * Builds a Google Earth Web deep link centered on the given WGS84 coordinates and
 * approximate camera distance derived from a Leaflet zoom level.
 */
export function buildGoogleEarthUrl(lat: number, lng: number, zoom: number): string {
  const clampedZoom = Math.max(1, Math.min(20, Number.isFinite(zoom) ? zoom : 14));
  const cosLat = Math.max(0.25, Math.cos((lat * Math.PI) / 180));
  const rawDistanceM = (35_000_000 / Math.pow(2, clampedZoom)) * cosLat;
  const distanceM = Math.max(250, Math.min(12_000_000, Math.round(rawDistanceM)));
  return `https://earth.google.com/web/@${lat.toFixed(6)},${lng.toFixed(6)},0a,${distanceM}d,35y,0h,0t,0r`;
}

/**
 * Builds a Historic Aerials (NETRonline, US coverage) deep link centered on the given
 * coordinates and zoom level for inspecting pre-2014 aerial film archives.
 */
export function buildHistoricAerialsUrl(lat: number, lng: number, zoom: number): string {
  const clampedZoom = Math.max(10, Math.min(18, Number.isFinite(zoom) ? Math.round(zoom) : 15));
  return `https://www.historicaerials.com/location/${lat.toFixed(5)}/${lng.toFixed(5)}/1955/${clampedZoom}`;
}
