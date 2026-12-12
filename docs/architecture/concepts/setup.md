---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: 2f0d06cb-e82c-4e38-99cd-5a8e2b6d6f98
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Setup
---

# Setup

## Definition

A **Setup** represents a named mode or configuration of travel (such as `Trailer`, `Tent`, `Fly`, or `Cruise`) that determines where items are packed and stored for a given trip.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier in PocketBase |
| `name` | string | Unique display name (e.g. `Trailer`, `Tent`, `Fly`, `Cruise`) |
| `description` | string | Optional notes explaining when this setup applies |

## Behavior and Invariants

- Each trip has at most one active setup, either selected directly or assigned by a rule during list generation.
- Setup names are unique across the workspace.
- Changing an item's location mapping for a setup affects future list generations only; existing trip snapshots are unchanged.

## Examples

- **Trailer**: Travel trailer + truck compartments (`Truck › Back Seat`, `Basement › Driver's Side`, `Bathroom Cabinet`).
- **Tent**: Car or hike-in tenting (`Toiletry Tote`, `Camp Kitchen Bin`, `Backpack`).
- **Fly**: Airline travel (`Carry-on`, `Checked Bag`, `Personal Item`).
