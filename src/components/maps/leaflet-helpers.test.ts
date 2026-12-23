import { describe, expect, it } from 'vitest';
import type L from 'leaflet';
import {
  createBasemapLayerGroup,
  createUsgsHistoricalTopoLayer,
  createWaybackTileLayer,
  ESRI_WORLD_IMAGERY_URL,
  ESRI_WORLD_LABELS_URL,
  isOfflineAwareTileLayer,
  OSM_TILE_URL,
  resolveEffectiveTileStyle,
} from './leaflet-helpers';

function getTileUrlTemplate(layer: L.Layer): string {
  return (layer as unknown as { _url?: string })._url ?? '';
}

function getTileOptions(layer: L.Layer): L.TileLayerOptions {
  return (layer as unknown as { options?: L.TileLayerOptions }).options ?? {};
}

describe('resolveEffectiveTileStyle', () => {
  it('keeps themed and osm unchanged online and offline', () => {
    expect(resolveEffectiveTileStyle('themed', true)).toBe('themed');
    expect(resolveEffectiveTileStyle('themed', false)).toBe('themed');
    expect(resolveEffectiveTileStyle('osm', true)).toBe('osm');
    expect(resolveEffectiveTileStyle('osm', false)).toBe('osm');
  });

  it('keeps satellite online and falls back to themed when offline', () => {
    expect(resolveEffectiveTileStyle('satellite', true)).toBe('satellite');
    expect(resolveEffectiveTileStyle('satellite', false)).toBe('themed');
  });
});

describe('createBasemapLayerGroup', () => {
  it('returns an offline-aware OSM tile layer for themed and osm styles', () => {
    const themedGroup = createBasemapLayerGroup('themed', { isOnline: true });
    const themedLayers = themedGroup.getLayers();
    expect(themedLayers).toHaveLength(1);
    expect(isOfflineAwareTileLayer(themedLayers[0])).toBe(true);
    expect(getTileUrlTemplate(themedLayers[0])).toBe(OSM_TILE_URL);

    const osmGroup = createBasemapLayerGroup('osm', { isOnline: true });
    const osmLayers = osmGroup.getLayers();
    expect(osmLayers).toHaveLength(1);
    expect(isOfflineAwareTileLayer(osmLayers[0])).toBe(true);
    expect(getTileUrlTemplate(osmLayers[0])).toBe(OSM_TILE_URL);
    expect(getTileOptions(osmLayers[0]).className).toBe('');
  });

  it('returns online-only Esri satellite + labels layers for hybrid satellite mode', () => {
    const group = createBasemapLayerGroup('satellite', { showLabels: true, isOnline: true });
    const layers = group.getLayers();
    expect(layers).toHaveLength(2);

    expect(isOfflineAwareTileLayer(layers[0])).toBe(false);
    expect(getTileUrlTemplate(layers[0])).toBe(ESRI_WORLD_IMAGERY_URL);
    expect(getTileOptions(layers[0]).zIndex).toBe(1);
    expect(getTileOptions(layers[0]).className ?? '').not.toContain('hs-tiles-dark');

    expect(isOfflineAwareTileLayer(layers[1])).toBe(false);
    expect(getTileUrlTemplate(layers[1])).toBe(ESRI_WORLD_LABELS_URL);
    expect(getTileOptions(layers[1]).zIndex).toBe(3);
    expect(getTileOptions(layers[1]).className ?? '').not.toContain('hs-tiles-dark');
  });

  it('omits the labels overlay when showLabels is false', () => {
    const group = createBasemapLayerGroup('satellite', { showLabels: false, isOnline: true });
    const layers = group.getLayers();
    expect(layers).toHaveLength(1);
    expect(isOfflineAwareTileLayer(layers[0])).toBe(false);
    expect(getTileUrlTemplate(layers[0])).toBe(ESRI_WORLD_IMAGERY_URL);
  });

  it('falls back to offline-aware OSM tiles when satellite is requested offline', () => {
    const group = createBasemapLayerGroup('satellite', { showLabels: true, isOnline: false });
    const layers = group.getLayers();
    expect(layers).toHaveLength(1);
    expect(isOfflineAwareTileLayer(layers[0])).toBe(true);
    expect(getTileUrlTemplate(layers[0])).toBe(OSM_TILE_URL);
  });

  it('creates an online-only Wayback tile layer at zIndex 2 with clamped opacity', () => {
    const layer = createWaybackTileLayer(
      {
        releaseNum: 10,
        releaseDateLabel: '2014-02-20',
        itemTitle: 'World Imagery (Wayback 2014-02-20)',
        tileUrlTemplate: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/10/{z}/{y}/{x}',
        layerIdentifier: 'WB_2014_R01',
      },
      0.65,
    );
    expect(isOfflineAwareTileLayer(layer)).toBe(false);
    expect(getTileOptions(layer).zIndex).toBe(2);
    expect(getTileOptions(layer).opacity).toBe(0.65);
  });

  it('creates an online-only USGS HTMC layer at zIndex 2 with over-zoom and era URL generation', () => {
    const layer = createUsgsHistoricalTopoLayer('1940_1959', 0.8);
    expect(isOfflineAwareTileLayer(layer)).toBe(false);
    expect(getTileOptions(layer).zIndex).toBe(2);
    expect(getTileOptions(layer).maxNativeZoom).toBe(16);
    expect(getTileOptions(layer).maxZoom).toBe(19);
    expect(getTileOptions(layer).opacity).toBe(0.8);

    const url = layer.getTileUrl({ x: 2124, y: 2900, z: 13 } as L.Coords);
    expect(url).toContain('historical1.arcgis.com/arcgis/rest/services/USA_Historical_Topo_Maps/ImageServer/exportImage');
    expect(url).toContain('&time=');
  });
});
