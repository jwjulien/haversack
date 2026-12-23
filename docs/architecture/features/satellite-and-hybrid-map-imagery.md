---
created_by: jared
created_on: '2026-12-23T01:48:00Z'
depends_on:
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
  - 4b8e2f19-7a31-4c8d-9e52-1a6d8c3f7041
horizon: next
id: 5e4c2a19-8d3b-4f7a-9c61-2b8e4d7a103f
modified_by: jared
modified_on: '2026-12-23T03:20:00Z'
priority: medium
status: completed
title: Satellite and Hybrid Map Imagery
uses_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

## Overview

Allow users to switch any interactive Leaflet map in Haversack to high-resolution **Satellite** imagery—with an optional **Labels** overlay for a **Hybrid** view—using free, keyless public tile services (**Esri World Imagery** and **Esri World Boundaries and Places**).

Satellite imagery is tailored for visual browsing, scouting terrain, spotting interesting physical features or ruins, and dropping precise coordinates (such as individual campsites or trailheads). To keep PWA storage modest and offline packs focused on navigation, satellite and label overlay tiles are strictly **online-only** and are never written to Cache Storage.

## User Flows

### 1. Switching Basemap Style on Any Map
1. Every interactive map in Haversack (**Places → Discover**, **Places → Map**, **Trip Route Map**, **Coordinate Picker**, and **Photo Map**) displays a unified, compact basemap switcher control:
   - **Themed** (dark-filtered OSM in dark mode; standard OSM in light mode)
   - **Map** (standard full-color OpenStreetMap street/trail tiles)
   - **Satellite** (Esri World Imagery up to zoom 19)
2. When **Satellite** is active, a secondary **Labels** toggle pill appears beside or inside the control (enabled by default for a Hybrid view, toggleable off for pure uncluttered imagery).
3. Switching basemaps preserves the current map center, zoom level, markers, clusters, polylines, and open popups without re-initializing the map instance.

### 2. Dropping Precise Pins Over Satellite Imagery
1. In the **Coordinate Picker** (for a Place, Visit pin override, or Lodging), the user switches to **Satellite** to visually locate a specific campsite pad, parking pullout, dock, or ruin structure.
2. Clicking or dragging the pin updates the coordinates with full precision while keeping the satellite layer active.

### 3. Graceful Offline Behavior
1. When the browser is offline (`navigator.onLine === false`):
   - The **Satellite** option in the basemap switcher is disabled with a clear tooltip/indicator (*"Online only"*).
   - If the user loses connectivity while viewing **Satellite**, the map automatically falls back to the cached **Themed** (or **Map**) OSM tile layer so navigation and saved pins remain usable.
2. Offline trip pack downloads (`downloadTilePlan`) continue to cache **only** OpenStreetMap street/trail tiles and never download satellite or label overlay tiles.

## Behavior & Technical Rules

- **Tile sources (keyless, Web Mercator `{z}/{y}/{x}`):**
  - Base imagery: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` (`maxZoom: 19`).
  - Hybrid labels overlay: `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}` (`maxZoom: 19`, rendered above the base satellite tile layer and below vector/marker overlays).
- **Strict cache isolation:**
  - `Themed` and `Map` styles continue using `OfflineAwareTileLayer` (reading from and passively caching into `haversack-osm-tiles-v1`).
  - `Satellite` and the `Labels` overlay use standard `L.TileLayer` so satellite responses never touch `Cache Storage`.
- **Attribution:** Leaflet's attribution control updates automatically when switching layers to credit Esri and its imagery contributors alongside OpenStreetMap where applicable.
- **No dark-mode inversion on imagery:** The `.hs-tiles-dark` CSS filter is applied **only** to the `Themed` OSM layer and never to `Satellite` or `Labels` tiles.
- **Responsive controls:** The unified `<MapBasemapControl>` uses theme tokens from `src/styles/tokens.css`, remains compact on mobile viewports, and does not overlap Leaflet zoom controls or floating action buttons.

## Acceptance Criteria

1. All five interactive maps (**Discover**, **Places Map**, **Trip Route Map**, **Coordinate Picker**, and **Photo Map**) expose the unified basemap switcher supporting **Themed**, **Map (OSM)**, and **Satellite**.
2. Selecting **Satellite** renders Esri World Imagery tiles without dark-mode CSS inversion and displays a **Labels** toggle that adds/removes the Esri World Boundaries & Places reference overlay.
3. Switching between basemap styles preserves map center, zoom, pins, clusters, and route overlays without resetting the viewport.
4. Satellite and label overlay tiles are never written to `haversack-osm-tiles-v1` Cache Storage and are excluded from offline trip tile downloads.
5. When offline, the **Satellite** option is disabled with an online-only indicator, and any active satellite view automatically falls back to the cached OSM/themed layer.
6. All satellite and hybrid imagery works without third-party API keys and displays proper Esri attribution.
