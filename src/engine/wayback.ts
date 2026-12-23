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
