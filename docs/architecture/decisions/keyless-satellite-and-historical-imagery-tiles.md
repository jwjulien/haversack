---
created_by: jared
created_on: '2026-12-23T01:48:00Z'
decision_status: accepted
id: 3d8b6f51-4a92-4e1c-8b73-5c2e9a4f618d
modified_by: jared
modified_on: '2026-12-23T14:10:00Z'
related_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
related_features:
  - 5e4c2a19-8d3b-4f7a-9c61-2b8e4d7a103f
  - 9a7f3e42-1c6d-4b8e-a512-6f3c9d8b410e
  - 9b2b4244-ac61-404e-85c1-959704b3b893
title: Keyless Satellite and Historical Imagery Tiles
---

# Keyless Satellite and Historical Imagery Tiles

## Context

Haversack uses Leaflet with keyless OpenStreetMap (OSM) raster tiles for interactive maps and bounded offline trip caching (`Leaflet and OpenStreetMap for Interactive Maps`). While OSM street/trail maps are ideal for navigation and compact offline downloads, users also want:

1. **Satellite & Hybrid imagery** across maps for visual terrain inspection, spotting ruins or landmarks, and dropping precise coordinates.
2. **Historical imagery** to compare how a location (such as ruins, old towns, or coastlines) looked in the past against today.

Consistent with Haversack's self-hosted, zero-API-key ethos, these capabilities should not require commercial map billing accounts, API keys, or heavy WebGL SDKs, and they must not bloat offline PWA storage.

## Decision

1. **Use free, keyless public ArcGIS / USGS raster tile services directly in Leaflet (`EPSG:3857`, `{z}/{y}/{x}`):**
   - **Current Satellite:** Esri World Imagery (`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`, `maxZoom: 19`).
   - **Hybrid Labels Overlay:** Esri World Boundaries and Places (`https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, `maxZoom: 19`).
   - **Historical Satellite (2014–Present):** Esri World Imagery Wayback (`https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{releaseNum}/{z}/{y}/{x}`, `maxZoom: 19`).
   - **Vintage US Topographic Maps (~1879–2006):** USGS Historical Topographic Map Collection via ArcGIS ImageServer (`https://historical1.arcgis.com/arcgis/rest/services/USA_Historical_Topo_Maps/ImageServer/exportImage`, `EPSG:3857` tile bbox with optional `time=` era filtering, `maxNativeZoom: 16`, over-zoomed to `maxZoom: 19`).

2. **Stream raster tiles directly from upstream CDNs, but proxy Wayback catalog/metadata lookups through PocketBase:**
   - Binary imagery tiles load directly in Leaflet via standard `L.TileLayer` so PocketBase is never a bandwidth bottleneck.
   - Wayback's release catalog (`waybackconfig.json`) and per-location local-change tilemap queries are proxied and TTL-cached by authenticated PocketBase endpoints (`/api/haversack/maps/wayback/releases` and `/api/haversack/maps/wayback/local-changes`) to avoid browser CORS fragility and minimize upstream requests.

3. **Enforce a strict online-only boundary for satellite and historical layers:**
   - `OfflineAwareTileLayer` and `downloadTilePlan` (`haversack-osm-tiles-v1` Cache Storage) remain exclusively scoped to OSM street/trail tiles.
   - Satellite, Hybrid labels, Wayback, and USGS HTMC layers use plain `L.TileLayer` so they never write to `Cache Storage` and never inflate offline trip packs.
   - When `navigator.onLine === false`, satellite and historical controls disable gracefully and any active imagery map automatically falls back to the cached OSM/themed layer.

4. **Bridge pre-2014 aerial film archives via coordinate deep links:**
   - High-resolution 1950s–2000s aerial photo archives (Google Earth historical imagery, HistoricAerials.com) are proprietary and lack free public tile APIs. Rather than introducing paid APIs or brittle scraping, Haversack provides a 1-click **"Open in Google Earth"** deep link (and optional US **Historic Aerials** link) pre-centered on the map's current coordinates and zoom/altitude.

## Consequences

- **Positive:** Zero API keys, zero billing, global high-resolution satellite and 2014+ historical imagery, plus ~1884–2006 US vintage topo overlays using the existing Leaflet stack.
- **Positive:** Offline trip packs remain small, fast, and focused on OSM navigation tiles.
- **Positive:** Required Esri and USGS attributions are rendered automatically by Leaflet per active layer.
- **Negative:** Free public global satellite archives only reach back to February 2014 (Esri Wayback); inspecting 1950s–2000s aerial photos requires clicking out to Google Earth or Historic Aerials.
- **Negative:** Public Esri/USGS tile endpoints require an active internet connection and rely on upstream availability and fair-use terms (acceptable for a personal/household self-hosted app).

## Alternatives Considered

- **Google Maps / Mapbox / Bing Satellite APIs:** High quality, but require API keys, billing accounts, and restrictive terms of service.
- **Caching satellite tiles for offline use:** Photographic JPEG/WebP tiles are significantly larger per tile than OSM vector-rendered PNGs and quickly exhaust mobile browser Cache Storage quotas; offline mode is primarily for navigation rather than discovery.
- **Self-hosting USGS EarthExplorer GeoTIFFs / Landsat COGs:** Covers 1950s–1990s imagery, but requires gigabytes of raster processing (`gdal2tiles`), tile server infrastructure, and manual per-region downloads disproportionate to a travel planner.
