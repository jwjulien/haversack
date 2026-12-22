---
builds_on:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
id: b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
modified_by: jared
modified_on: "2026-12-21T21:30:00-05:00"
status: completed
title: Visit
---

# Visit

## Definition

A **Visit** connects a **Trip** directly to a **Destination** (Place), representing either a planned stop on an upcoming itinerary or a logged experience from an actual trip—complete with optional scheduling (`date`, `time`, `sort_order`), optional overriding pin coordinates (`latitude`, `longitude`, `radius_m`) for tighter spots like a specific campsite or trailhead, a reflection `verdict`, and Markdown notes.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `trip` | ref(Trip) | Owning trip |
| `destination` | ref(Destination) | Place planned or visited |
| `status` | enum | `planned`, `visited`, or `skipped` |
| `date` | date \| null | Optional scheduled or actual date of the visit |
| `time` | string \| null | Optional local time label (e.g. `"10:30"` or `"Evening"`) |
| `sort_order` | number | Ordering index within a trip or within a given day (drives itinerary & route order) |
| `verdict` | enum \| null | Reflection after visiting: `repeat` (loved it / do again), `once` (glad we did it), or `skip_next_time` (wouldn't repeat) |
| `latitude` | number \| null | Optional visit-specific WGS84 latitude override (falls back to `destination.latitude` when unset) |
| `longitude` | number \| null | Optional visit-specific WGS84 longitude override (falls back to `destination.longitude` when unset) |
| `radius_m` | number \| null | Optional visit-specific geo-zone radius in meters (falls back to `destination.radius_m` when unset) |
| `notes` | string | Markdown notes specific to this visit (what you did, ordered, campsite details, or learned) |

## Behavior and Invariants

- The same Place can have multiple Visits across different Trips (and even more than once on the same Trip, e.g. returning to a favorite restaurant twice).
- Visits are single-day stops; multi-night overnight stays are modeled as first-class **Lodging** records on the Trip.
- When `latitude`/`longitude` are set on a Visit, maps, routes, climate, and EXIF photo auto-linking use the Visit's tighter pin; otherwise they inherit the parent `Destination`'s coordinates.
- While a Trip is in `idea` or early `planning`, Visits typically have `date = null` (an unscheduled candidate pool); as plans lock down, assigning `date` and `sort_order` turns those Visits directly into the Trip's day-by-day itinerary and map route.
- Historical Visits on a Place automatically surface when planning future Trips.

## Examples

- On `2024 Scotland` → `Ardbeg Distillery`: `status = visited`, `date = 2024-09-23`, `verdict = repeat`, `notes = "Fantastic tour; picked up a distillery-only bottling."`
- On `2026 Burt Lake Camping` → `Burt Lake State Park`: `status = planned`, `latitude = 45.4751`, `longitude = -84.6682`, `notes = "Site 64W — great shade."`
