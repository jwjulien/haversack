import { describe, expect, it } from 'vitest';
import {
  buildGoogleEarthUrl,
  buildHistoricAerialsUrl,
  buildUsgsHistoricalTopoTileUrl,
  dedupeWaybackTileSizes,
  filterWaybackReleases,
  isWithinUsCoverage,
  latLngToTileCoords,
  parseWaybackConfig,
  stepWaybackRelease,
  tileCoordsToWebMercatorBbox,
  USGS_HISTORICAL_TOPO_IMAGE_SERVER_URL,
  type WaybackRelease,
} from './wayback';

describe('latLngToTileCoords', () => {
  it('computes Web Mercator slippy-tile indices accurately', () => {
    // Null Island at zoom 14 is exact midpoint (2^13 = 8192)
    expect(latLngToTileCoords(0, 0, 14)).toEqual({ z: 14, x: 8192, y: 8192 });
    // Munising / Upper Peninsula MI area at zoom 14
    const tile = latLngToTileCoords(46.411, -86.647, 14);
    expect(tile).toEqual({ z: 14, x: 4248, y: 5801 });
  });

  it('clamps extreme latitudes and zoom bounds', () => {
    const north = latLngToTileCoords(90, 180, 25);
    expect(north.z).toBe(20);
    expect(north.y).toBe(0);
    expect(north.x).toBe(Math.pow(2, 20) - 1);
  });
});

describe('parseWaybackConfig', () => {
  it('parses keyed config entries, normalizes tile templates, and sorts newest-first', () => {
    const parsed = parseWaybackConfig({
      '10': {
        itemTitle: 'World Imagery (Wayback 2014-02-20)',
        itemURL:
          'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/10/{level}/{row}/{col}',
        layerIdentifier: 'WB_2014_R01',
      },
      '12718': {
        itemTitle: 'World Imagery (Wayback 2026-12-17)',
        itemURL:
          'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/12718/{level}/{row}/{col}',
        layerIdentifier: 'WB_2026_R12',
      },
      invalid: null,
    });

    expect(parsed).toHaveLength(2);
    expect(parsed[0].releaseNum).toBe(12718);
    expect(parsed[0].releaseDateLabel).toBe('2026-12-17');
    expect(parsed[0].tileUrlTemplate).toContain('/tile/12718/{z}/{y}/{x}');
    expect(parsed[1].releaseNum).toBe(10);
    expect(parsed[1].releaseDateLabel).toBe('2014-02-20');
  });
});

describe('dedupeWaybackTileSizes', () => {
  it('collapses consecutive identical-size runs and keeps the earliest release of each run', () => {
    const deduped = dedupeWaybackTileSizes([
      { releaseNum: 63116, size: 13052 },
      { releaseNum: 10842, size: 13052 },
      { releaseNum: 64001, size: 13052 },
      { releaseNum: 52304, size: 13664 },
      { releaseNum: 25285, size: 13664 },
      { releaseNum: 13968, size: 15647 },
    ]);

    expect(deduped).toEqual([64001, 25285, 13968]);
  });
});

describe('filterWaybackReleases & stepWaybackRelease', () => {
  const sample: WaybackRelease[] = [
    {
      releaseNum: 300,
      releaseDateLabel: '2025-09-01',
      itemTitle: 'Wayback 2025-09-01',
      tileUrlTemplate: 'https://example.test/300/{z}/{y}/{x}',
      layerIdentifier: 'R3',
    },
    {
      releaseNum: 200,
      releaseDateLabel: '2021-06-15',
      itemTitle: 'Wayback 2021-06-15',
      tileUrlTemplate: 'https://example.test/200/{z}/{y}/{x}',
      layerIdentifier: 'R2',
    },
    {
      releaseNum: 100,
      releaseDateLabel: '2014-02-20',
      itemTitle: 'Wayback 2014-02-20',
      tileUrlTemplate: 'https://example.test/100/{z}/{y}/{x}',
      layerIdentifier: 'R1',
    },
  ];

  it('filters to local release numbers when localOnly is true', () => {
    expect(filterWaybackReleases(sample, [300, 100], true).map((r) => r.releaseNum)).toEqual([
      300, 100,
    ]);
    expect(filterWaybackReleases(sample, [300, 100], false)).toHaveLength(3);
  });

  it('steps older and newer along newest-first releases', () => {
    expect(stepWaybackRelease(sample, 300, 'older')?.releaseNum).toBe(200);
    expect(stepWaybackRelease(sample, 200, 'newer')?.releaseNum).toBe(300);
    expect(stepWaybackRelease(sample, 100, 'older')).toBeNull();
    expect(stepWaybackRelease(sample, 300, 'newer')).toBeNull();
  });
});

describe('USGS Historical Topographic Maps helpers', () => {
  it('converts slippy tile coords to Web Mercator EPSG:3857 bbox', () => {
    const [minX, minY, maxX, maxY] = tileCoordsToWebMercatorBbox(1, 0, 0);
    expect(minX).toBeCloseTo(-20037508.34, 1);
    expect(maxX).toBeCloseTo(0, 1);
    expect(minY).toBeCloseTo(0, 1);
    expect(maxY).toBeCloseTo(20037508.34, 1);
  });

  it('builds exportImage tile URLs with and without era time filtering', () => {
    const allUrl = buildUsgsHistoricalTopoTileUrl(13, 2124, 2900, 'all');
    expect(allUrl.startsWith(USGS_HISTORICAL_TOPO_IMAGE_SERVER_URL)).toBe(true);
    expect(allUrl).toContain('bboxSR=3857&imageSR=3857&size=256,256&format=jpgpng');
    expect(allUrl).not.toContain('&time=');

    const midCenturyUrl = buildUsgsHistoricalTopoTileUrl(13, 2124, 2900, '1940_1959');
    expect(midCenturyUrl).toContain(`&time=${Date.UTC(1940, 0, 1)},`);
  });

  it('detects US HTMC coverage for CONUS, Alaska, Hawaii, and Puerto Rico', () => {
    expect(isWithinUsCoverage(46.41, -86.65)).toBe(true); // Michigan UP
    expect(isWithinUsCoverage(24.92, -80.63)).toBe(true); // Islamorada, FL
    expect(isWithinUsCoverage(61.22, -149.9)).toBe(true); // Anchorage, AK
    expect(isWithinUsCoverage(21.31, -157.86)).toBe(true); // Honolulu, HI
    expect(isWithinUsCoverage(18.47, -66.11)).toBe(true); // San Juan, PR
    expect(isWithinUsCoverage(55.95, -3.19)).toBe(false); // Edinburgh, Scotland
    expect(isWithinUsCoverage(35.68, 139.77)).toBe(false); // Tokyo, Japan
  });
});

describe('Pre-2014 aerial deep-link builders', () => {
  it('builds a Google Earth Web URL with scaled camera distance', () => {
    const tight = buildGoogleEarthUrl(46.411234, -86.647891, 16);
    expect(tight).toMatch(
      /^https:\/\/earth\.google\.com\/web\/@46\.411234,-86\.647891,0a,\d+d,35y,0h,0t,0r$/,
    );
    const wide = buildGoogleEarthUrl(46.411234, -86.647891, 6);
    const tightDist = Number(tight.match(/,(\d+)d,/)?.[1] ?? 0);
    const wideDist = Number(wide.match(/,(\d+)d,/)?.[1] ?? 0);
    expect(tightDist).toBeGreaterThanOrEqual(250);
    expect(wideDist).toBeGreaterThan(tightDist);
  });

  it('builds a Historic Aerials URL with clamped zoom', () => {
    expect(buildHistoricAerialsUrl(46.411234, -86.647891, 15)).toBe(
      'https://www.historicaerials.com/location/46.41123/-86.64789/1955/15',
    );
    expect(buildHistoricAerialsUrl(46.411234, -86.647891, 5)).toBe(
      'https://www.historicaerials.com/location/46.41123/-86.64789/1955/10',
    );
    expect(buildHistoricAerialsUrl(46.411234, -86.647891, 20)).toBe(
      'https://www.historicaerials.com/location/46.41123/-86.64789/1955/18',
    );
  });
});
