---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
depends_on:
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
  - 55655aa1-83b7-494b-b15b-ae5e3bb29b92
  - 80282248-ce3d-4276-ba35-14092e9ba398
horizon: next
id: 24c0bdd3-169d-4722-ab20-651259317f29
modified_by: jared
modified_on: "2026-12-13T15:31:00-05:00"
priority: medium
status: draft
title: Historical Climate and Weather Suggestions
uses_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - efd47bfb-3cf4-4722-a5f9-3de283cd73e9
---

# Historical Climate and Weather Suggestions

## Overview

Queries the keyless **Open-Meteo Historical Weather API** using a Trip's **Lodging** (or **Destination**) coordinates and calendar dates across the past 3–5 years to estimate typical daytime highs, overnight lows, and precipitation likelihood weeks or months ahead of 10-day forecast windows—surfacing a glanceable **Expected Climate** summary on the Trip and feeding provenance-backed weather suggestions into the **Order Form**.

## User Flow

1. User opens a dated Trip that has at least one mapped **Lodging** stay or linked **Destination** with coordinates.
2. On the Trip **Overview** (and in the **Lists → Order Form** subtab), a **Typical Weather** card performs a one-time historical climate fetch and caches the result for that Trip—displaying 3–5 year climate bands for each Base/Destination during those dates (e.g., *"Islay, Sep 19–24 (5-yr avg): Highs 56–62°F, Lows 46–51°F, Rain on ~60% of days"*), with a switchable `°F` / `°C` preference and a manual **Refresh** button.
3. If the Trip's dates or Base coordinates later change, the cached summary refreshes automatically; otherwise repeat visits make zero external weather requests.
4. In the **Order Form**, climate bands feed into the existing **Itinerary Auto-Suggestions** mechanism (`suggest_from`), proposing relevant answers (e.g., `weather = "cool"`, `rain_gear = true`, `swimwear = false`) with provenance (`"Based on 5-yr historical lows of 46°F at Burt Lake"`) for one-click **Apply**.

## Behavior

- **Keyless, one-time fetch & caching:** Uses Open-Meteo's free, keyless Historical Weather (ERA5) API—no API keys or paid accounts required. Fetches automatically once per dated Trip (storing the cached summary keyed by `(rounded lat/lng, month-day window)` in PocketBase so all trip members share a single fetch and repeat views make zero external calls), automatically refreshing if trip dates or Base coordinates change, or when the user clicks **Refresh**.
- **Focused on historical climate:** Scoped strictly to multi-year historical averages for advance packing and planning; short-range live forecasts (2–3 days) live in **On-Trip Today Mode** instead.
- **Multi-Base trips:** For trips spanning multiple Lodgings/Destinations with distinct climates (e.g., desert + mountain, or mainland + island), computes a per-base summary plus an overall trip min/max envelope (`min_expected_low`, `max_expected_high`, `rain_day_pct`) so packing covers the full range.
- **Order Form integration:** Extends `suggest_from` (or adds weather-threshold conditions such as `expected_low_f < 50`, `expected_high_f >= 80`, `rain_chance_pct >= 40`) so users can wire climate signals directly to their own Order Form questions without hardcoding module names.
- **Offline graceful degradation:** Cached climate summaries persist on the Trip record (or IndexedDB Offline Trip Pack) so they remain readable offline; when offline with no cached climate, the card displays a subtle offline notice without blocking trip views.

## Acceptance Criteria

- [ ] Dated Trips with mapped Lodging or Destination coordinates fetch and display a 3–5 year historical climate summary (typical high/low temperature range and precipitation likelihood) via Open-Meteo.
- [ ] Multi-base Trips aggregate per-base climate summaries and compute overall trip temperature/precipitation bounds.
- [ ] Climate lookups run automatically once per dated Trip, persist cached summaries so repeat views make zero external requests, and refresh automatically when Trip dates or Base coordinates change (or via a manual **Refresh** button).
- [ ] Users can configure Order Form `suggest_from` rules against historical climate thresholds and apply suggestions with one click without overwriting manual overrides.
- [ ] Temperature units respect a user preference (`°F` / `°C`) and fail gracefully when offline or when coordinates are missing.

## Open Questions

- None currently.
