---
created_by: jared
created_on: '2026-12-22T14:40:00Z'
depends_on:
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
  - 4b8e2f19-7a31-4c8d-9e52-1a6d8c3f7041
  - dee79ef7-5190-4a78-9209-7112429da041
horizon: next
id: 7d3a9c54-2e18-4f6b-b814-9e2c5a1d8073
modified_by: jared
modified_on: '2026-12-22T17:22:00Z'
priority: high
status: completed
title: Trip Nearby and Route Discovery
uses_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
---

## Overview

Bring location-aware place discovery directly into a Trip's planning and post-trip review workflows—serving two closely related intents through one trip-anchored interface:

1. **Pre-Trip & On-Trip Planning (`idea`, `planning`, `active`):** Help fill out an itinerary by surfacing saved and newly discovered places near your Lodging base(s), near existing Visits, or along the route between stops—with an emphasis on *"show me something I haven't done yet."*
2. **Post-Trip Retro & Curiosity (`done`):** When revisiting a completed trip, let the user investigate *"what was behind that sign?"* near their stays, route, or geotagged photos and bookmark discoveries to their Places library for a future return trip or to recommend to friends—without cluttering the completed trip's itinerary.

## User Flows

### 1. Trip → Places & Visits → Nearby Suggestions
1. Inside a Trip's **Places & Visits** tab, a collapsible **Discover Nearby** panel (plus an **"Open Discover Map"** view) automatically anchors to the trip's mapped **Lodging base(s)**, mapped **Visits**, and lightweight **Route Sketch Waypoints** (`trip.waypoints`) so early-stage trips can discover along a sketched corridor before booking Lodging.
2. The user can switch anchors (a specific Lodging stay, a specific Visit, or **Along the Route** in Phase 2) and adjust the search radius (e.g., `5 mi`, `15 mi`, `30 mi`).
3. Results are organized into two clear buckets:
   - **Your Saved Places Nearby** (instant, 100% offline): Existing library Places within the radius that are not yet on this trip.
   - **Discover New Nearby** (online, keyless Wikipedia + OSM Overpass): External candidates around the anchor, filtered by lens (`Notable & Novel`, `Outdoors & Parks`, `Food, Drink & Culture`) and de-duped against the household library.
4. A **"Haven't visited yet"** toggle (enabled by default in planning mode) hides Places with prior `visited` Visits or `avoid` / `skip_next_time` verdicts so repeat-trip planners focus on fresh options.

### 2. Status-Aware Actions (Planning vs. Post-Trip)
- **Active Planning (`idea` / `planning` / `active`):**
  - Primary CTA: **+ Add to Trip** (saves the Place if new, and creates a `planned` Visit on this trip—ready for collaborative voting or day scheduling).
  - Secondary CTA: **Bookmark to Places** (saves to library without adding to this trip).
- **Completed Trip (`done`):**
  - Primary CTA: **Bookmark for Later** (saves to the Places library with `stance: recommended`, region tag, and optional quick note such as *"Saw sign driving past on Day 3"*, leaving the completed trip's Visits untouched).
  - Secondary CTA: **Add Retroactive Visit** (in case the user actually stopped there and wants to log it).

### 3. Post-Trip *"What Was Behind That Sign?"* Inspection
1. **Drop-a-Pin Inspect:** On the Trip Discover map (especially useful on completed trips), clicking **"Inspect a spot"** and tapping anywhere along the trip area drops a temporary pin and runs a tight-radius (1–5 mi) Wikipedia + OSM lookup right around that point.
2. **Photo-Anchored Inspect:** From any geotagged photo in the Trip Gallery / Lightbox, a **"What's near this photo?"** action opens Trip Discovery anchored to the photo's EXIF/pin coordinates so the user can identify and bookmark a landmark or roadside attraction they photographed or passed nearby.

### 4. Along-the-Route Corridor Discovery (Phase 2)
1. When a trip has multiple mapped Lodging bases or sequential dated Visits/Transits, the user can select **Along the Route** as the anchor.
2. The engine samples waypoints along the corridor between consecutive stops (using a buffered segment polyline, with optional keyless OSRM road geometry) and aggregates unique nearby candidates ranked by proximity to the route.

## Behavior & Edge Cases

- **No mapped anchors yet:** If a trip has no Lodging, Visit, or Route Sketch Waypoint coordinates yet, the panel prompts the user to sketch a route in **Itinerary → Overview**, add coordinates to a Lodging stay or Visit, or jump to `Places → Discover` to explore freely.
- **Respecting trip permissions:** View-only shared trip guests can browse Saved Nearby and Discover Nearby, and can save bookmarks to their own household's Places library, while **+ Add to Trip** requires edit permission on the trip.
- **Phased rollout:**
  - **Phase 1:** Trip → Places & Visits **Discover Nearby** panel & map anchored to Lodging base(s) and Visits, Saved Places Nearby (offline) + External Nearby (Wikipedia/OSM), *"Haven't visited yet"* filter, status-aware CTAs (`+ Add to Trip` vs. `Bookmark for Later`), and Drop-a-Pin / Photo-Anchored Inspect.
  - **Phase 2:** Along-the-Route corridor discovery between consecutive stays/stops.
  - **Phase 3:** Optional AI/MCP taste-ranked suggestions tailored to the trip's dates, season/climate, and past Visit verdicts.

## Acceptance Criteria

1. Trip → **Places & Visits** displays a **Discover Nearby** section anchored to the trip's mapped Lodging base(s) (or mapped Visits) with selectable anchor and radius (`5`, `15`, `30` mi).
2. **Your Saved Places Nearby** renders immediately and works offline, excluding Places already on the trip and supporting a **"Haven't visited yet"** toggle that filters out previously visited or `avoid`/`skip_next_time` Places.
3. **Discover New Nearby** fetches keyless Wikipedia + OSM candidates around the selected anchor, de-duplicates against saved Places, and supports lens toggles and full map browsing.
4. On `idea`/`planning`/`active` trips, the primary action adds the Place directly to the trip as a `planned` Visit; on `done` trips, the primary action bookmarks the Place to the library without modifying the completed trip's itinerary.
5. Geotagged photos in the Gallery Lightbox and the Trip Discover map provide a tight-radius **"Inspect nearby"** flow for post-trip *"what was behind that sign?"* discovery.
6. All Phase 1 trip discovery features work without third-party API keys.
