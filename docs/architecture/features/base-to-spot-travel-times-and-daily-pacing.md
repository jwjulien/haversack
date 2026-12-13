---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
depends_on:
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
horizon: future
id: b711338b-875a-45e6-ac62-4bbf9a267893
modified_by: jared
modified_on: "2026-12-13T14:00:00-05:00"
priority: low
status: draft
title: Base-to-Spot Travel Times and Daily Pacing
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
  - d4467334-0af4-40f9-a930-b4d4307e0ea2
---

# Base-to-Spot Travel Times and Daily Pacing

## Overview

Enhances the Trip **Itinerary** and **Route Map** with real road-network routing (via a self-hosted **Valhalla** Docker sidecar over OpenStreetMap data, with offline Haversine fallback), estimated travel distances and drive times between the active **Lodging** base, scheduled **Visits**, and candidate **Spots**, optional **activity durations** on Spots/Visits for time budgeting, and configurable **Daily Pacing** warnings that flag overly packed travel days lacking realistic family buffers.

## User Flow

1. On an evergreen **Spot** (or overridden on a specific **Visit**), the user can optionally set `estimated_duration_mins` (e.g., `90` min for a distillery tour or `180` min for a hike) to budget activity time alongside travel time.
2. When viewing unscheduled candidate **Visits** on a Trip that has mapped **Lodging** stays, each candidate displays its road distance and drive time from the selected/active Base (e.g., `22 min · 14 mi from Burt Lake Base`).
3. In the day-by-day **Itinerary** (**By Day** or **By Home Base**) and on the **Trip Route Map**, each day plots actual road-following polylines between stops and displays total estimated driving time, total budgeted activity time, and leg count for that day's loop (`Base → Stop 1 → Stop 2 → Base`, or `Home → First Base` / `Last Base → Home` on departure and return days using the owning **Household's** home coordinates when set), alongside per-leg connectors between consecutive stops.
4. If a day exceeds the user's **Pacing Thresholds** (global defaults such as `8 hrs` max driving / day, `5` stops / day, or total drive + activity time exceeding a daily budget—with optional **per-Trip overrides** for cannonball road trips like a 24-hour Bay City → Islamorada drive), a subtle **Packed Day** advisory pill appears with a breakdown so the user can move a Visit to a lighter day or adjust the trip's pacing override.

## Behavior

- **Self-hosted Valhalla road routing + offline fallback:**
  - Integrates with a self-hosted **Valhalla** Docker container deployed alongside Haversack, configured via a list of Geofabrik OSM extracts—starting with the **US** and supporting on-demand regional add-ons (e.g., Great Britain when planning a UK trip) without caching the entire globe.
  - Uses Valhalla `/route` and `/sources_to_targets` strictly for **pre-planning** (not live turn-by-turn navigation, which delegates to external map apps) to fetch real road driving distances, durations, and route polylines (decoded from Valhalla polyline6 and rendered directly on Leaflet's OpenStreetMap map).
  - **Zoom-aware polyline rendering:** Renders cached road-following polylines at regional/local zoom levels and automatically simplifies to straight lines when zoomed out past a zoom threshold (and for non-road legs like flights/ferries) to keep multi-state overviews clean.
  - **Costing profiles:** V1 uses `auto` (with optional `pedestrian` for local city stops); Valhalla's dynamic **Trailer/RV dimension-aware costing** (height/length/weight restrictions) is a documented future follow-on rather than a V1 requirement.
  - Caches computed route legs (distance, duration, simplified geometry) in PocketBase and IndexedDB Offline Trip Packs so repeat views and offline trips render real routes without re-querying.
  - When offline with an uncached leg (or if Valhalla is unavailable/outside the loaded map extract), seamlessly falls back to a zero-dependency Haversine straight-line distance and conservative road-factor heuristic (`~1.3×` road distance) clearly labeled as an estimate (`~`).
- **Spot & Visit activity durations:** Adds optional `estimated_duration_mins` to `Spot` (evergreen) and `Visit` (per-trip override, inheriting from its `Spot` when unset) so daily pacing budgets both travel time and on-site activity time.
- **Global defaults with per-Trip pacing overrides:** Stores default pacing thresholds (e.g., max daily drive hours defaulting to `8`, max stops/day, max combined drive + activity hours) at the Household/User level, with optional per-Trip overrides (and optional single-day transfer/haul overrides) so intentionally aggressive drives never produce nagging false warnings.
- **Pacing heuristics (advisory, never blocking):** Flags days that cross active thresholds or have tight/overlapping explicit `Visit.time` / `Transit` windows as non-blocking hints, consistent with existing coverage checks.
- **Origin/destination resolution on travel days:** On departure and return days, travel-time math resolves the starting/ending anchor in priority order: (1) explicit `origin`/`destination` coordinates on the viewer's applicable **Transit** leg (which may be household-scoped on multi-household trips), falling back to (2) the viewing user's **Household** home coordinates when set—so overriding the starting/ending location (e.g., departing from work, an airport, or a prior stop) or traveling separately from another household works seamlessly.
- **Unmapped stops handled gracefully:** Visits lacking coordinates are skipped in distance math and noted with a subtle "distance unavailable" indicator rather than breaking daily totals.

## Acceptance Criteria

- [ ] Users can set optional `estimated_duration_mins` on evergreen Spots and override it per Visit.
- [ ] Mapped candidate Visits display road distance and drive time from the Trip's active/selected Lodging base via the self-hosted Valhalla service (falling back cleanly to offline Haversine estimates when uncached or outside the loaded extract).
- [ ] Trip Route Map plots cached road-following polylines between stops on Leaflet/OSM and automatically simplifies to straight lines when zoomed out past the overview threshold (as well as when offline/uncached or for non-road transit like flights/ferries).
- [ ] Scheduled itinerary days compute and display per-leg and total daily loop travel distance/time plus budgeted activity time (`Base → Visits → Base`, plus `Home → First Base` and `Last Base → Home` when applicable).
- [ ] Household/global pacing defaults (e.g. `8h` max daily driving) can be overridden per Trip, and days exceeding active thresholds trigger a non-blocking **Packed Day** advisory explaining which threshold was exceeded.
- [ ] Cached route geometry and travel times persist in Offline Trip Packs, and unmapped Visits degrade gracefully.

## Open Questions

- None currently. (Future follow-on: optional per-Trip or per-Setup **Trailer/RV costing** with height/length/weight limits once V1 `auto` routing is in place.)
