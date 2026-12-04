---
builds_on:
  - 2f0d06cb-e82c-4e38-99cd-5a8e2b6d6f98
  - efd47bfb-3cf4-4722-a5f9-3de283cd73e9
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: 5d40e491-1480-40c8-878a-07071727c1ab
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
status: draft
title: Trip
---

# Trip

## Definition

A **Trip** is the central planning and historical record for a single vacation, outing, or event. It holds dates, participating members, order-form answers, the resolved setup, and owns the frozen set of generated Trip Entries. Future phases (budget, itinerary, journal, receipts) attach directly to a Trip.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `name` | string | Trip title (e.g. `2026 Burt Lake Camping`) |
| `start` | date | Departure date |
| `end` | date | Return date |
| `members` | ref(User)[] | Users who can view and edit this trip |
| `answers` | JSON | Map of `question.key` → selected answer |
| `setup` | ref(Setup) \| null | Resolved travel setup used for location lookup |
| `status` | enum | `planning`, `active`, or `done` |

## Behavior and Invariants

- `end` must be on or after `start`.
- Only users listed in `members` can read or modify the trip and its entries.
- A trip's `answers` are preserved so the order form can be reopened and regenerated with a diff if plans change.

## Examples

- `2026-07-24 Burt Lake Camping`: `members = [Jared, Lani]`, `answers = { lodging: "trailer", dog: "travel", people: 2 }`, `setup = Trailer`.
