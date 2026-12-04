---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - e75c5103-14d6-47cb-b913-65e0583c67a6
horizon: core
id: 602c5f66-a2f8-4686-94fd-e2013996b97a
modified_by: jared
modified_on: "2026-12-04T15:15:00-05:00"
priority: high
status: draft
title: Catalog Editor
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - 27ec196d-aedf-4866-8ab5-91fce893e9be
  - 2f0d06cb-e82c-4e38-99cd-5a8e2b6d6f98
  - 44191e14-6501-4672-86a7-156203e4a1d3
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
---

# Catalog Editor

## Overview

Allows users to create, search, and maintain the canonical library of **Items** (both packing items and punch-list tasks), **Setups** (`Trailer`, `Tent`, `Fly`, `Cruise`), and the hierarchical **Location** tree, including per-setup location mappings and container designations.

## User Flow

1. User opens the **Catalog** section and switches between tabs for **Items**, **Locations**, and **Setups**.
2. To add or edit an Item, the user picks `pack` or `task`, sets name, quantity expression, tags, and notes.
3. For `pack` items, the user marks whether it is a Container (`is_container`), picks a default location (either a Location node or another Container item), and optionally overrides locations per Setup.
4. For `task` items, the user sets `due_anchor` (`departure` or `return`), `due_offset_days`, and an optional `default_assignee`.
5. In the **Locations** tab, the user manages the location tree (add child, rename, reorder, reparent).

## Behavior

- All mutations dispatch typed Commands (`item.create`, `item.update`, `location.move`, `setup.create`, etc.).
- Reparenting a Location or Container validates against cycles before saving.
- Deleting an Item, Location, or Setup warns if it is referenced by modules, rules, or child locations and prevents dangling references.
- Quick search filters items by name, kind, tag, or container status.

## Acceptance Criteria

- [ ] Users can create, edit, search, and delete `pack` and `task` items.
- [ ] An item can define distinct locations for different setups (e.g. `Trailer → Bathroom Cabinet`, `Tent → Toiletry Tote`, `Fly → Shave Kit`) plus a fallback default location.
- [ ] Marking an item as `is_container` makes it selectable as a location for other items.
- [ ] Attempting to create a cycle in Location or Container nesting is rejected with a clear validation message.

## Open Questions

- Should quantity expressions show a live sample preview (e.g. "for 2 people, 4 nights → 5") right inside the item editor?
