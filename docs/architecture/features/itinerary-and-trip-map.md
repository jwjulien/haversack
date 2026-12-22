---
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
depends_on:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
horizon: next
id: 385e4a78-3a76-49c6-84ef-b9f216ce681a
modified_by: jared
modified_on: "2026-12-22T15:28:00-05:00"
priority: medium
status: completed
title: Itinerary and Trip Map
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
---

# Itinerary and Trip Map

## Overview

Turns a Trip's **Visits** into a day-by-day **Itinerary** as plans solidify and visualizes both individual trip routes and an all-time **"Places We've Been"** pin map using the optional `latitude`/`longitude` coordinates stored on Destinations and Spots.

## User Flow

1. Inside a dated Trip's **Itinerary** tab, the user sees columns/sections for **Unscheduled Visits** plus one section per day from `trip.start` through `trip.end`.
2. User assigns unscheduled Visits to specific days, sets optional times, and drags/reorders Visits within a day (`sort_order`).
3. Switching to (or splitting with) the **Trip Map** view plots each scheduled Visit in chronological order—using the Spot's coordinates or falling back to its Destination's coordinates—connected by a numbered route line so the user can verify pacing and avoid backtracking.
4. From the top-level **Map** view, the user can browse a world/regional pin map of all visited Destinations (and optionally wishlist/idea Destinations in a distinct pin color).

## Behavior

- Uses Leaflet with keyless OpenStreetMap tiles (plus dark-mode filter toggle and offline Cache Storage fallback for tiles pre-downloaded via a Trip's Offline Pack or passively viewed online) and per-day color-coded **home-base loops** anchored to explicit **Lodging** stays (respecting check-in time when set, defaulting to check-in first when unset) alongside a Day Filter bar (`All Days`, `Bases Only`, `Day 1..N`), plus distinct transfer legs for **Transit** records with resolvable coordinates.
- Consolidates **Overview**, **Places & Visits**, **Lodging**, **Transit**, and **Journal** as 5 subtabs under a single top-level **Itinerary** tab (keeping the Trip workspace to 6 top-level tabs).
- **Overview** renders the collapsible **Itinerary & Route Map** card (including an inline **Add Waypoint** search bar and direct map pin-drop toggle) alongside a chronological itinerary toggleable between **By Home Base** (default when stays or sketched waypoints exist, rendering committed Lodging chapters alongside dashed **Route Sketch Waypoint** chapters that auto-group nearby unscheduled Visits, offer 1-click waypoint-anchored Discovery and Lodging promotion, and surface *"Covered by Lodging · Dismiss"* hints) and **By Day** (day-by-day schedule), surfacing inline gaps (uncovered/overlapping nights, missing inter-stay or arrival/return transit) with one-click actions that jump to the **Lodging** or **Transit** subtab prefilled.
- Visits are single-day stops; multi-night overnight stays live on **Lodging** (which also supports sparse key-value `attributes`, inheriting from any linked Spot with kind-scoped key auto-suggestions).
- Visits without coordinates on either the Spot or its Destination are listed in a small "Not mapped" notice rather than failing silently.
- Updating Visit dates or order updates the Trip Map immediately.

## Acceptance Criteria

- [ ] Users can assign `Visit`s to trip days, set optional times, and reorder them within each day.
- [ ] Trip Map plots mapped Visits in itinerary order with numbered markers and a connecting route polyline.
- [ ] Global Map plots all Destinations with coordinates, visually distinguishing visited Destinations from `idea`/unvisited ones.
- [ ] Spots without their own coordinates fall back cleanly to their parent Destination's coordinates when mapped.
- [ ] Explicit Lodging stays anchor home-base loops on the Trip Map and trigger planning warnings for uncovered or overlapping nights.
- [ ] Multi-leg Transit journeys (including flights, ferries, drives, rental cars, and parking) check inter-stay and arrival/return continuity and link directly to Budget expenses.
- [ ] Users can sketch lightweight trip-scoped Route Waypoints (via search or map click, with optional `~N nights` pacing), see them as a dashed route overlay on the Trip Route Map, and graduate any waypoint into a prefilled Lodging stay without polluting the global Places library.

## Open Questions

- None currently (point-to-point polylines chosen for V1; optional driving routes deferred).
