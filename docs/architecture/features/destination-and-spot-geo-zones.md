---
created_by: jared
created_on: "2026-12-13T15:00:00-05:00"
depends_on:
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
horizon: next
id: 0864ca7c-5e46-47f1-b37e-2dbc3ae22f62
modified_by: jared
modified_on: "2026-12-13T20:54:00-05:00"
priority: medium
status: completed
title: Destination and Spot Geo-Zones
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
---

# Destination and Spot Geo-Zones

## Overview

Extends **Destinations** and **Spots** with an optional geographic **zone radius** (`radius_m`) alongside their `latitude` and `longitude`, visualized as an adjustable circle on the interactive pin-drop map picker—giving large areas (like state parks, campgrounds, or islands) and tight urban stops (like restaurants or shops) accurate geographic footprints for photo auto-linking and spatial matching.

## User Flow

1. When creating or editing a **Destination** or **Spot** with coordinates, the interactive pin-drop map widget includes a lightweight **Zone Radius** slider/input (e.g., `100 m`, `500 m`, `2 km`, `15 km`) that renders a translucent circle around the pin in real time.
2. Leaving `radius_m` unset falls back to sensible category-based defaults (e.g., `150 m` for restaurants/shops, `1,000 m` for parks/campgrounds, `10,000 m` for Destinations) without requiring manual tuning on every entry.
3. On Destination detail maps, users can optionally toggle zone overlays to verify coverage of large parks or multi-site campgrounds.

## Behavior

- **Schema:** Adds optional `radius_m` (`number | null`, strictly positive meters when set; requires `latitude` and `longitude` to be set) to both `destinations` and `spots`.
- **Unit display:** Displays human-friendly metric or imperial units (`m`/`km` or `ft`/`mi` matching user preference) while storing canonical meters (`radius_m`).
- **Spatial matching helper:** Exposes a pure client-side helper (`matchPointToGeoZones(lat, lng, candidates)`) that checks Haversine containment within each candidate's `radius_m` (or category default) and ranks overlapping zones by specificity (narrowest matching Spot zone wins over a broad Destination zone, breaking ties by closest center).

## Acceptance Criteria

- [ ] Users can set, adjust, and clear an optional `radius_m` on any mapped Destination or Spot via the interactive pin-drop map widget, with a live Leaflet circle preview.
- [ ] Unset `radius_m` values fall back cleanly to category-appropriate defaults.
- [ ] `radius_m` validation rejects non-positive values and clears automatically when coordinates are cleared.
- [ ] Pure spatial matching utility accurately resolves containment and prioritizes specific Spot zones over broader parent Destination zones (covered by unit tests).

## Open Questions

- None currently.
