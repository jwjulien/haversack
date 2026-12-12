---
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
depends_on:
  - e75c5103-14d6-47cb-b913-65e0583c67a6
horizon: core
id: 12a5c232-0115-4c5c-a5ae-8f2631421724
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: completed
title: Destinations and Spots Library
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
---

# Destinations and Spots Library

## Overview

Provides a persistent, browseable library of **Destinations** and **Spots** so users can quickly capture *"should you ever visit…"* recommendations, warnings, and evergreen notes at any time—even long before a specific Trip is planned.

## User Flow

1. User opens **Places** (`/destinations`) and switches between **List** and **Map** views, or searches/creates a flat Destination (e.g. `Islay`, `Burt Lake State Park`, `Key West`), optionally adding evergreen Markdown notes and setting coordinates via an interactive pin-drop map widget (with optional place search) or pasted `"lat, lng"`.
2. In the **Map** view, all Destinations with coordinates appear on a zoomable map with numbered clustering; single-destination popups display linked trip(s)/dates, spot count, and a clickable link to open the Destination.
3. Inside a Destination, the user adds **Spots**—selecting a `category`, `stance` (`recommended` | `avoid` | `neutral`), optional `recommended_by` attribution, URL, coordinates (via the interactive picker pre-centered on the parent Destination), attributes, and notes.
4. Opening any Destination displays its evergreen notes, a **Destination Spots Map** for Spots with distinct coordinates (with clickable popups to jump straight to each Spot), all Spots with filters, and a chronological list of linked Trips.

## Behavior

- Destinations and Spots are shared across authenticated users (same sharing model as the packing catalog).
- Optional coordinate input provides an interactive pin-drop map widget (click/drag pin + explicit place-name search) kept in sync with a `"lat, lng"` text field; for Spots, the map pre-centers on the parent Destination's coordinates when available.
- Global Destinations Map uses numbered marker clustering (`leaflet.markercluster`) and distinguishes visited Destinations from wishlist/unvisited ones.
- Destinations List displays a **Last visited** time-ago badge (derived from the most recent `visited` Visit or `done`/`active` Trip) on each Destination, or **Not visited** for unvisited Destinations, and supports sorting alphabetically (`A–Z`), by **Last Visited** (most recent first), and by **First Visited** (chronological order visited).
- Deep links (`/destinations/:id` and `/destinations/:id?spot=<spotId>`) open the dedicated Destination detail page with full browser Back/Forward history and automatically scroll to/highlight the target Spot.
- Adding key-value `attributes` on a Spot auto-suggests existing keys from other Spots (prioritizing keys used in the same `category`) to encourage reuse without requiring a rigid schema.
- Users can filter Spots by attribute key/value (e.g. `Hammocks = Yes`) in addition to category and stance.
- Spots marked `avoid` are clearly visually distinguished as warnings so they stand out during future planning.

## Acceptance Criteria

- [ ] Users can create, search, edit, and delete flat Destinations with optional Markdown notes and validated `latitude`/`longitude` coordinates.
- [ ] Users can add, edit, filter, and delete Spots under a Destination with `category`, `stance`, `recommended_by`, optional coordinates, URL, key-value `attributes`, and Markdown notes.
- [ ] The attribute editor suggests existing keys from other Spots when adding a new key-value pair.
- [ ] Capturing a Spot works independently without requiring an existing Trip.
- [ ] Users can set Destination and Spot coordinates via either an interactive pin-drop map widget (with optional place search) or a pasted `"lat, lng"` string.
- [ ] Global Destinations Map clusters nearby pins into numbered groups and opens rich popups with trip history and a clickable link to each Destination.
- [ ] Destination detail view plots Spots with distinct coordinates on an interactive map with clickable links that highlight/scroll to each Spot.
- [ ] Opening a Destination lists all linked Trips in chronological order alongside its Spots.
- [ ] The Destinations list displays a "Last visited" time-ago badge on visited Destinations and "Not visited" on Destinations without visits.
- [ ] Users can sort the Destinations list alphabetically, by last visit date (most recent first), and by first visit date (chronological order visited).

## Open Questions

- Should we add a quick-capture button on the home screen specifically for jotting down a friend's tip (pick/create Destination → Spot name, stance, `recommended_by`, notes) in under 15 seconds?
