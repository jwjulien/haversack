---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: 44191e14-6501-4672-86a7-156203e4a1d3
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Location
---

# Location

## Definition

A **Location** is a named physical place, compartment, or storage area organized in a tree hierarchy (for example, `Truck › Back Seat › Dog Bag` or `Trailer › Basement › Driver's Side`). Locations allow packing lists to be walked physically while loading.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `name` | string | Display name of this location node |
| `parent` | ref(Location) \| null | Optional parent location forming a tree |
| `sort_order` | number | Display order among siblings |

## Behavior and Invariants

- Locations form a forest (one or more trees); cycles in `parent` references are forbidden.
- A location's full path is computed by walking `parent` links to the root (e.g. `Truck › Back Seat`).
- Items without a resolved location for a trip's setup appear under an **Unassigned** group in the location tree view.

## Examples

- `Truck` → `Front`, `Back Seat`, `Bed`
- `Trailer` → `Basement` → `Driver's Side`, `Passenger Side`
- `Trailer` → `Bathroom Cabinet`
