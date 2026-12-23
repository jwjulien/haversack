---
created_by: jared
created_on: '2026-12-23T01:48:00Z'
depends_on:
  - 4b8e2f19-7a31-4c8d-9e52-1a6d8c3f7041
  - 5e4c2a19-8d3b-4f7a-9c61-2b8e4d7a103f
horizon: next
id: 9a7f3e42-1c6d-4b8e-a512-6f3c9d8b410e
modified_by: jared
modified_on: '2026-12-23T03:35:00Z'
priority: medium
status: in-progress
title: Historical Map Imagery and Time Comparison
uses_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

## Overview

Enable users to travel back in time on Haversack's exploration maps—comparing ruins, coastlines, trails, and changing landscapes against how they looked in past years—using free, keyless public archives plus a coordinate-aware deep link for multi-decade proprietary archives.

Like current Satellite imagery, Historical Map Imagery is strictly **online-only** so offline PWA storage remains small and navigation-focused.

## Scope & Target Maps

- **Primary maps:** **Places → Discover**, **Places → Map**, and **Coordinate Picker**.
- **Optional map:** **Trip Route Map** (via the same compact Historical toggle).
- **Out of scope:** **Photo Map** and offline trip tile packs.

## User Flows

### Phase 2A — Esri World Imagery Wayback (Global Satellite, Feb 2014 – Present)
1. On a supported map, the user clicks the **History** (clock/time-travel) toggle button in the map control bar (disabled with an *"Online only"* hint when offline).
2. Activating Historical mode switches the base view to Satellite (if not already) and docks a compact **Historical Imagery Bar** inside the map container.
3. Haversack loads the Wayback release catalog and queries local changes for the current map center and zoom level:
   - By default, **"Local changes only"** is enabled so the timeline only shows historical snapshots where the imagery at the current viewport actually changed (avoiding dozens of identical releases).
   - Users can uncheck **"Local changes only"** to browse the full global release list if desired.
   - When the user pans/zooms significantly, a lightweight **"Refresh dates here"** action (or debounced update) refreshes the local-change snapshot list for the new viewport.
4. The user steps through historical snapshots using **Previous / Next** buttons, a **date dropdown/scrubber**, and sees the selected snapshot's release date (e.g., `2014-02-20` through the latest release).
5. **Then vs. Now Comparison:** An inline **Opacity** slider (default `100%` historical) lets the user smoothly fade the historical vintage over current Satellite imagery to spot demolished structures, overgrown roads, shoreline shifts, or new construction.

### Phase 2B — USGS Historical Topographic Maps (US Only, ~1884 – 2006)
1. Inside the **Historical Imagery Bar**, a mode toggle lets the user switch between **Satellite Wayback (2014+)** and **Vintage US Topo (~1884–2006)**.
2. Selecting **Vintage US Topo** overlays scanned USGS Historical Topographic Map Collection (HTMC) quad tiles (`maxZoom: 16`) over the current Satellite (or OSM) basemap.
3. Using the same **Opacity** slider, the user can blend vintage topo quads with modern satellite imagery to locate vanished towns, abandoned rail grades, historic mines, old roads, and ruins.
4. If the viewport is outside US coverage or zoomed past `16`, the UI displays a subtle hint noting US coverage / zoom limits rather than failing silently.

### Phase 2C — Pre-2014 Aerial Escape Hatch (External Deep Links)
1. Because high-resolution 1950s–2000s aerial film archives (such as Google Earth's multi-decade archive and HistoricAerials.com) are proprietary and do not expose free public XYZ tile APIs, the **Historical Imagery Bar** includes a 1-click **"Open in Google Earth ↗"** link pre-centered on the map's current `latitude`, `longitude`, and view altitude/zoom.
2. When the current map center falls within the contiguous United States, an optional secondary link to **Historic Aerials** at the same coordinates may also be offered.

## Behavior & Technical Rules

- **PocketBase metadata proxy (keyless, TTL-cached):**
  - `GET /api/haversack/maps/wayback/releases` — fetches and caches Esri's `waybackconfig.json` in memory (e.g., 24-hour TTL), returning normalized release entries sorted newest-first (`releaseNum`, `releaseDateLabel`, `itemTitle`, `tileUrlTemplate`).
  - `GET /api/haversack/maps/wayback/local-changes?lat=&lng=&zoom=` — resolves which Wayback releases contain distinct imagery tiles at the requested coordinate/zoom via Esri's tilemap/metadata endpoint (short TTL cache keyed by rounded coordinates + zoom) so the client never spams Esri endpoints or hits browser CORS issues.
- **Direct CDN tile streaming (no tile caching):**
  - Wayback tiles (`https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{releaseNum}/{z}/{y}/{x}`) and USGS HTMC tiles (`https://services.arcgisonline.com/arcgis/rest/services/USA_Historical_Topo_Maps/ImageServer/tile/{z}/{y}/{x}`) load directly in Leaflet via plain `L.TileLayer` with `opacity` controlled reactively.
  - Historical tiles and Wayback API responses are **never** stored in `haversack-osm-tiles-v1` Cache Storage or offline trip packs.
- **Offline fallback:** Going offline immediately exits Historical mode, clears any historical overlay layer, disables the History toggle, and falls back to the cached OSM/themed map.
- **Pure engine helpers:** Coordinate-to-tile math, Google Earth deep-link formatting, US bounding-box detection, and Wayback release filtering live in pure unit-tested functions (`src/engine/wayback.ts`).

## Acceptance Criteria

1. **Phase 2A (Wayback):** Supported maps (**Discover**, **Places Map**, **Coordinate Picker**, and optional **Trip Route Map**) include a **History** toggle that opens a compact Historical Imagery Bar with Wayback release navigation (`Prev` / `Next` / date selector), a **"Local changes only"** filter enabled by default, and an **Opacity** slider comparing the selected historical snapshot against current Satellite imagery.
2. **Phase 2A (Proxy):** PocketBase exposes authenticated `/api/haversack/maps/wayback/releases` and `/api/haversack/maps/wayback/local-changes` endpoints with in-memory TTL caching and no required API keys.
3. **Phase 2B (USGS HTMC):** The Historical Imagery Bar supports switching to **Vintage US Topo** (`USA_Historical_Topo_Maps`, `maxZoom: 16`) with the same opacity comparison slider over current Satellite imagery.
4. **Phase 2C (Deep Link):** The Historical Imagery Bar includes a 1-click **"Open in Google Earth"** link pre-centered on the map's live center coordinates and zoom/altitude.
5. **Online-only guarantee:** Historical tiles are never cached in `Cache Storage` or included in offline trip packs, and Historical mode disables cleanly and falls back to cached OSM tiles when offline.
6. **Attribution:** Leaflet's attribution control credits Esri World Imagery Wayback or USGS / Esri HTMC whenever those layers are active.
