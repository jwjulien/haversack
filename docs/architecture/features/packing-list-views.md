---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 80282248-ce3d-4276-ba35-14092e9ba398
horizon: core
id: cff31c8c-fc38-4c1c-9d58-a9402fb5bad1
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: completed
title: Packing List Views
uses_concepts:
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 27ec196d-aedf-4866-8ab5-91fce893e9be
  - 44191e14-6501-4672-86a7-156203e4a1d3
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
---

# Packing List Views

## Overview

Displays a trip's deduplicated packing list (`kind = "pack"`) in three switchable groupings—**By Location Tree**, **By Module**, and **Alphabetical (A–Z)**—along with progress counts, search, and state filters.

## User Flow

1. User opens a trip's **Lists** tab (which houses **Packing List**, **Punch List**, and **Order Form** subtabs) and switches between **Location**, **Module**, and **A–Z** view modes on the Packing List.
2. In **Location** view, items are nested into collapsible sections matching `location_path` (e.g. `Truck › Back Seat › Dog Bag`), with items lacking a location grouped under **Unassigned**.
3. In **Module** view, items are grouped by their contributing `sources` (an item from multiple modules appears under its primary module with badges showing all sources, or under each source—configurable).
4. In **A–Z** view, all packing items appear in a single flat alphabetical list with quantity and location breadcrumb metadata.
5. User filters by text search and toggles visibility of `done` and `skipped` items.

## Behavior

- Each group header displays a live completion count (e.g. `4 / 7 packed`), excluding `skipped` items from the remaining count.
- Switching views preserves search text and filter toggles.
- Mobile-first layout ensures large tap targets for checking off items while walking around the vehicle or house.

## Acceptance Criteria

- [ ] Users can switch cleanly between **Location Tree**, **Module**, and **A–Z** views.
- [ ] Nested locations and containers render as an indented, collapsible tree; unassigned items appear in an **Unassigned** section.
- [ ] Search and state filters (`pending`, `done`, `skipped`) work identically across all three views.
- [ ] Progress counts accurately reflect packed vs. remaining items.

## Open Questions

- In **Module** view, when an item comes from two modules, should it appear once under the first module (with badges for all sources) or under both modules?
