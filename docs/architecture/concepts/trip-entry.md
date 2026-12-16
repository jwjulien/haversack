---
builds_on:
  - 27ec196d-aedf-4866-8ab5-91fce893e9be
  - 44191e14-6501-4672-86a7-156203e4a1d3
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
  - da01d8f4-da35-4be1-a1d0-1920a4fe12a4
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: 1d854d3d-1da7-4b01-99f4-21e180082571
modified_by: jared
modified_on: "2026-12-15T16:00:00-05:00"
status: completed
title: Trip Entry
---

# Trip Entry

## Definition

A **Trip Entry** is a single frozen line item on a Trip's packing list or punch list. It snapshots the resolved name, quantity, location path, contributing sources, and (for tasks) due date at generation time so later template edits never rewrite historical trips.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `trip` | ref(Trip) | Owning trip |
| `item` | ref(Item) \| null | Reference to catalog item (`null` for ad-hoc freeform additions) |
| `name` | string | Snapshotted item display name |
| `kind` | enum | `pack` or `task` |
| `qty` | number | Evaluated numeric quantity |
| `location_path` | string[] | Snapshotted location path segments (e.g. `["Truck", "Back Seat", "Dog Bag"]`) |
| `sources` | string[] | Names of modules/rules that contributed this entry (or `"Added late"`) |
| `state` | enum | `pending`, `done`, or `skipped` |
| `added_late` | boolean | True when added manually after initial list generation |
| `skip_reason` | string | Optional note explaining why the item was intentionally skipped |
| `assignee` | ref(User) \| null | Assigned member (supports both personal `pack` items and punch-list `task` items) |
| `due` | date \| null | Computed due date for `task` entries |
| `updated_by` | ref(User) \| null | Last user who changed this entry's state |

## Behavior and Invariants

- Skipped entries remain visible (when filter enabled) as an explicit record that the item was considered and intentionally left behind.
- During a Regenerate operation, entries that are `done`, `skipped`, or `added_late` are never automatically deleted.
- Entries with `added_late = true` or `state = "skipped"` surface automatically in the Post-Trip Review screen.

## Examples

- `Retractable Leash`: `kind = pack`, `qty = 1`, `location_path = ["Truck", "Back Seat", "Dog Bag"]`, `sources = ["Dog – Traveling"]`, `state = done`.
- `Schedule Mail Hold`: `kind = task`, `due = 2026-07-17`, `assignee = Jared`, `state = pending`.
