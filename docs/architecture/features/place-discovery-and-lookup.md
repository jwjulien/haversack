---
created_by: jared
created_on: '2026-12-22T14:40:00Z'
depends_on:
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
horizon: next
id: 4b8e2f19-7a31-4c8d-9e52-1a6d8c3f7041
modified_by: jared
modified_on: '2026-12-22T16:35:00Z'
priority: high
status: completed
title: Place Discovery and Lookup
uses_concepts:
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

## Overview

Enable users to explore and discover new Places (`destinations`) anywhere in the world—for bucket-list inspiration, turning a suggested region into a full trip, or quickly pre-filling a Place's metadata—using free, keyless public data sources (Wikipedia, OpenStreetMap Overpass/Nominatim, and Wikivoyage).

Discovery supplements (never replaces) manual Place creation so obscure campsites, private cabins, trailheads, and personal tips remain first-class citizens.

## User Flows

### 1. Map Browsing (`Places → Discover`)
1. From the **Places** page, the user switches to the **Discover** sub-view (alongside their saved Places list/map).
2. The workspace presents a split layout: an interactive Leaflet map (~65% width on desktop, top half on mobile) paired with a scrollable results & preview panel.
3. The user either jumps to a region/town via the location search bar (geocoded via Nominatim) or pans/zooms the map directly.
4. Whenever the map viewport moves, a floating **"Search this area"** button appears over the map so queries stay intentional and responsive.
5. The user toggles discovery **lenses** to keep signal-to-noise high:
   - **Notable & Novel** (Wikipedia GeoSearch + summaries; Wikivoyage listings in Phase 2)
   - **Outdoors & Parks** (OSM parks, viewpoints, campgrounds, waterfalls, beaches, nature reserves)
   - **Food, Drink & Culture** (OSM museums, breweries, distilleries, wineries, cafes, local restaurants—prioritizing entries with a website or Wikipedia link)
   - **My Saved Places** (toggled on by default so existing library pins appear alongside discoveries)
6. Clicking any pin opens a rich **Place Preview Card** in the side panel (or mobile bottom sheet) showing name, inferred category, thumbnail (when available), 1-paragraph summary, external links, and source attribution (`Wikipedia`, `OpenStreetMap`, `Wikivoyage`).
7. From the preview card, the user can:
   - **Save to Places** (1-click, pre-filling name, category, coordinates, URL, summary notes, and region tag)
   - **Customize & Save** (opens the Add Place form pre-populated for editing)
   - **Save & Add to Trip…** (saves the Place and attaches a `planned` Visit to a chosen trip)

### 2. Supplemental Online Lookup in "Add Place"
1. Opening the **Add Place** form (on the Places page or inside a Trip) keeps all manual form fields immediately visible and editable.
2. An optional **"Look up online to pre-fill…"** search input sits at the top of the form (hidden or gracefully disabled when offline).
3. Typing a place name runs a debounced search across Nominatim + Wikipedia/OSM and displays matching candidates (with address/region, inferred category, and coordinates indicator), alongside any matching **Already in Your Places** warning to prevent duplicates.
4. Clicking a result pre-fills empty or unmodified form fields (name, category, coordinates, address, URL, notes summary, region tag) while allowing the user to tweak anything before saving.
5. If the user ignores the lookup bar or no match exists, manual entry works identically to before.

### 3. Contextual Nearby List on Place Detail
1. On any saved Place detail page that has coordinates, a collapsible **Nearby Places** section appears.
2. It displays two buckets:
   - **Your Saved Places Nearby** (instant, 100% offline, sorted by distance within a configurable radius such as 15 mi).
   - **Discover Nearby** (on-demand online fetch returning top Wikipedia/OSM highlights with distance and 1-click **Save to Places**).
3. An **"Explore on Discover Map →"** action jumps directly to `Places → Discover` centered on that Place.

### 4. Region Guide Quick-Browse (Phase 2)
1. When searching a named region, island, or town in `Places → Discover` (e.g., *"Florida Keys"*, *"Islay"*, *"Edinburgh"*), if Wikivoyage has a matching travel guide, a **Region Guide** pill appears.
2. Opening it presents curated **See, Do, Eat, Drink, Sleep** listings with coordinates and 1-click **Save to Places**.

## Behavior & Deduplication

- **Library-aware deduplication:** External candidates whose normalized name matches an existing saved Place, or whose coordinates sit within ~75 m of an existing saved Place with a similar name, are badged as **Already in Places** (displaying existing stance/verdict and visited status) instead of encouraging duplicate creation.
- **No silent overwrites:** Pre-filling in the Add Place form populates fields in draft state only; the user explicitly saves.
- **Offline resilience:** Saved Places Nearby works fully offline. Online discovery controls clearly indicate offline state and never block manual Place creation.
- **Phased rollout:**
  - **Phase 1:** Keyless PocketBase proxy (`/api/haversack/discover/nearby`, `/api/haversack/discover/search`), `Places → Discover` map browsing with lenses & preview card, supplemental online lookup on Add Place, and Place Detail Nearby section.
  - **Phase 2:** Wikivoyage Region Guide drawer and listing parser.
  - **Phase 3:** Optional AI/MCP taste-aware ranking using household Visit verdicts (`repeat` vs. `skip_next_time`).

## Acceptance Criteria

1. `Places` includes a **Discover** sub-view with an interactive map, location jump input, lens toggles (`Notable & Novel`, `Outdoors & Parks`, `Food, Drink & Culture`, `My Saved Places`), and an explicit **"Search this area"** trigger.
2. Discovered candidates render with visually distinct pins from saved Places; clicking a pin opens a side-panel/drawer preview card with summary, links, source attribution, and 1-click **Save to Places** / **Customize & Save** / **Save & Add to Trip**.
3. Candidates that match an existing saved Place are clearly badged as already saved rather than creating duplicates.
4. The **Add Place** form retains full manual entry for obscure/custom places while offering an optional **"Look up online to pre-fill…"** search input that populates name, category, coordinates, address, URL, notes, and tags when a result is selected.
5. Viewing a saved Place with coordinates shows a collapsible **Nearby Places** section containing both **Your Saved Places Nearby** (offline) and an on-demand **Discover Nearby** list, plus a link to open `Places → Discover` centered on that Place.
6. All Phase 1 discovery features work without any third-party API keys.
