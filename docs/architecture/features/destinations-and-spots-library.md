---
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
depends_on:
  - e75c5103-14d6-47cb-b913-65e0583c67a6
horizon: core
id: 12a5c232-0115-4c5c-a5ae-8f2631421724
modified_by: jared
modified_on: "2026-12-04T16:38:00-05:00"
priority: high
status: draft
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

1. User opens **Destinations** and searches or creates a flat Destination (e.g. `Islay`, `Burt Lake State Park`, `Key West`), optionally adding evergreen Markdown notes and `latitude`/`longitude` coordinates.
2. Inside a Destination, the user adds **Spots**—restaurants, excursions, campgrounds, parks, or general tips—selecting a `category`, `stance` (`recommended` | `avoid` | `neutral`), optional `recommended_by` attribution, URL, coordinates, and Markdown notes.
3. Opening any Destination displays its evergreen notes, all Spots grouped by stance/category, and a chronological list of all past and upcoming Trips linked to that Destination.

## Behavior

- Destinations and Spots are shared across authenticated users (same sharing model as the packing catalog).
- Optional coordinate input accepts either separate `latitude`/`longitude` fields or a pasted `"lat, lng"` string for convenience.
- Adding key-value `attributes` on a Spot auto-suggests existing keys from other Spots (prioritizing keys used in the same `category`) to encourage reuse without requiring a rigid schema.
- Users can filter Spots by attribute key/value (e.g. `Hammocks = Yes`) in addition to category and stance.
- Spots marked `avoid` are clearly visually distinguished as warnings so they stand out during future planning.

## Acceptance Criteria

- [ ] Users can create, search, edit, and delete flat Destinations with optional Markdown notes and validated `latitude`/`longitude` coordinates.
- [ ] Users can add, edit, filter, and delete Spots under a Destination with `category`, `stance`, `recommended_by`, optional coordinates, URL, key-value `attributes`, and Markdown notes.
- [ ] The attribute editor suggests existing keys from other Spots when adding a new key-value pair.
- [ ] Capturing a Spot works independently without requiring an existing Trip.
- [ ] Opening a Destination lists all linked Trips in chronological order alongside its Spots.

## Open Questions

- Should we add a quick-capture button on the home screen specifically for jotting down a friend's tip (pick/create Destination → Spot name, stance, `recommended_by`, notes) in under 15 seconds?
