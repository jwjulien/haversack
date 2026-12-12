---
created_by: jared
created_on: "2026-12-06T16:29:00-05:00"
decision_status: accepted
id: c4b1e872-5f3a-4d91-9e08-3a72c5d41b69
modified_by: jared
modified_on: "2026-12-12T14:32:00-05:00"
related_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
related_features:
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
title: Leaflet and OpenStreetMap for Interactive Maps
---

# Leaflet and OpenStreetMap for Interactive Maps

## Context

Haversack stores optional WGS84 `latitude`/`longitude` coordinates on Destinations and Spots to power four interactive map experiences: an interactive pin-drop coordinate picker, a global clustered Destinations map, a per-Destination Spots map, and a Trip itinerary route map. As a self-hosted two-user PWA, Haversack should avoid proprietary map API billing, API key management, and heavy WebGL bundle overhead.

## Decision

1. Use **Leaflet** (`leaflet`) with **`leaflet.markercluster`** for interactive maps and numbered marker clustering, mounted imperatively inside SolidJS components (`onMount` / `createEffect` / `onCleanup`).
2. Render keyless **OpenStreetMap** (`tile.openstreetmap.org`) raster tiles by default, applying a subtle dark-mode CSS filter when the user's theme is dark (with a lightweight toggle to view full-color standard OSM tiles anytime).
3. Support optional, explicit-trigger **Nominatim** place-name search inside the Coordinate Picker (never per-keystroke) so users can jump near a place and fine-tune by clicking or dragging the pin.
4. Render Trip itinerary routes as numbered **point-to-point polylines** in V1 so routes work instantaneously everywhere—including ferries, flights, and island hops where road routing fails.

## Consequences

- **Positive:** Zero API keys, zero external billing, compact bundle footprint, and strong mobile touch support.
- **Positive:** Numbered clustering, custom HTML markers, and navigable popups work cleanly out of the box.
- **Negative:** Raster tiles require internet connectivity unless pre-cached; to support offline trip exploration without violating OSM tile policy, Haversack wraps `L.TileLayer` with a Cache Storage fallback that passively caches viewed tiles and supports politely throttled, bounded per-trip bounding-box downloads (zoom `10–14`, optional `15`). Point-to-point polylines do not trace highway turns.

## Alternatives Considered

- **Mapbox / Google Maps SDK:** Requires API keys, usage billing accounts, and proprietary licensing.
- **MapLibre GL:** Heavier WebGL bundle and vector style configuration than needed for pin maps, clustering, and point-to-point routes.
- **OSRM driving route queries:** Adds an external routing dependency and fails for non-driving segments (flights, ferries, trailheads).
