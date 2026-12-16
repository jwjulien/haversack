---
builds_on:
  - 2f0d06cb-e82c-4e38-99cd-5a8e2b6d6f98
  - 44191e14-6501-4672-86a7-156203e4a1d3
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: f5f06e59-9836-4cf1-a813-e1f7b488a516
modified_by: jared
modified_on: "2026-12-15T16:00:00-05:00"
status: completed
title: Item
---

# Item

## Definition

An **Item** is a single canonical entry in the Haversack catalog. An item has a `kind` of either `pack` (a physical thing to bring) or `task` (a pre-trip or post-trip punch-list chore). Deduplication during list generation is keyed by Item ID.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `name` | string | Canonical display name (e.g. `Toothbrush`, `Schedule Mail Hold`) |
| `kind` | enum | `pack` or `task` |
| `default_location` | ref(Location \| Item) \| null | Fallback storage location when no setup-specific mapping exists (`pack` items) |
| `setup_locations` | map(Setup → Location \| Item) | Optional per-setup location overrides stored in `item_locations` |
| `is_container` | boolean | Whether this item can act as a parent location for other items |
| `qty_expr` | string \| null | Quantity expression (e.g. `2`, `people`, `nights + 1`); defaults to `1` |
| `notes` | string | Optional packing or execution notes |
| `tags` | string[] | Optional freeform tags for filtering and search |
| `due_offset_days` | number \| null | For `task` items: days relative to `due_anchor` (negative = before, positive = after) |
| `due_anchor` | enum \| null | For `task` items: `departure` or `return` |
| `default_assignee` | ref(User) \| null | Optional default person responsible (supports both `pack` personal gear and `task` items) |

## Behavior and Invariants

- If multiple modules or rules include the same Item during list generation, it produces a single Trip Entry with all contributing sources recorded and the highest evaluated quantity kept.
- Location resolution checks `item_locations` for the trip's active Setup first, falling back to `default_location`.
- Task-specific scheduling fields (`due_offset_days`, `due_anchor`) apply only when `kind == "task"`. `default_assignee` applies to both `pack` and `task` items.

## Examples

- **Toothbrush** (`pack`): Trailer → `Bathroom Cabinet`, Tent → `Toiletry Tote`, Fly → `Shave Kit`, Default → `Shave Kit`.
- **Schedule Mail Hold** (`task`): `due_anchor = departure`, `due_offset_days = -7`, included when `duration_days > 4`.
- **Dump Holding Tanks** (`task`): `due_anchor = return`, `due_offset_days = 0`, included when `lodging == "trailer"`.
