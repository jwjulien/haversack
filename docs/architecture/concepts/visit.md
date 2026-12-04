---
builds_on:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
id: b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
modified_by: jared
modified_on: "2026-12-04T16:38:00-05:00"
status: draft
title: Visit
---

# Visit

## Definition

A **Visit** connects a **Trip** to a **Spot**, representing either a planned stop on an upcoming itinerary or a logged experience from an actual trip—complete with optional scheduling (`date`, `time`, `sort_order`), a reflection `verdict`, and Markdown notes.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `trip` | ref(Trip) | Owning trip |
| `spot` | ref(Spot) | Spot planned or visited |
| `status` | enum | `planned`, `visited`, or `skipped` |
| `date` | date \| null | Optional scheduled or actual start date of the visit |
| `end_date` | date \| null | Optional end date for multi-night stays (hotels, campsites, resorts) |
| `time` | string \| null | Optional local time label (e.g. `"10:30"` or `"Evening"`) |
| `sort_order` | number | Ordering index within a trip or within a given day (drives itinerary & route order) |
| `verdict` | enum \| null | Reflection after visiting: `repeat` (loved it / do again), `once` (glad we did it), or `skip_next_time` (wouldn't repeat) |
| `notes` | string | Markdown notes specific to this visit (what you did, ordered, or learned) |

## Behavior and Invariants

- The same Spot can have multiple Visits across different Trips (and even more than once on the same Trip, e.g. returning to a favorite restaurant twice).
- When both `date` and `end_date` are set, `end_date` must be on or after `date`. Multi-night stays render across their spanned days on the itinerary.
- While a Trip is in `idea` or early `planning`, Visits typically have `date = null` (an unscheduled candidate pool); as plans lock down, assigning `date` and `sort_order` turns those Visits directly into the Trip's day-by-day itinerary and map route.
- Historical Visits on a Spot automatically surface when planning future Trips to the same Destination.

## Examples

- On `2024 Scotland` → `Ardbeg Distillery`: `status = visited`, `date = 2024-09-23`, `verdict = repeat`, `notes = "Fantastic tour; picked up a distillery-only bottling."`
- On `2028 Scotland` → `Ardbeg Distillery`: `status = planned`, `date = null` (pulled in from `repeat` favorites).
