---
builds_on:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
created_by: jared
created_on: "2026-12-09T21:12:00-05:00"
id: 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Lodging
---

# Lodging

## Definition

A **Lodging** is a first-class, trip-scoped overnight stay—such as a hotel, motel, campground, vacation rental, resort, or stay with friends/family—spanning a check-in date through a check-out date (`check_in` → `check_out`). One-off stays (like an airport hotel or roadside motel) live solely on the Trip without cluttering the evergreen **Destinations & Spots** library, while reusable favorites (like a beloved state park campsite or resort) can optionally link to a **Spot** or **Destination**.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `trip` | ref(Trip) | Owning trip |
| `spot` | ref(Spot) \| null | Optional link to a saved Spot (e.g. a favorite campground or campsite) |
| `destination` | ref(Destination) \| null | Optional link to a Destination for area grouping |
| `name` | string | Display name (e.g. `Caloosa Cove Resort`, `Burt Lake – Site 64W`, `Airport Fairfield Inn`) |
| `kind` | enum | `hotel`, `campground`, `rental`, `resort`, `hostel`, `friends_family`, or `other` |
| `status` | enum | `planned`, `booked`, `stayed`, or `cancelled` |
| `check_in` | date | ISO `YYYY-MM-DD` check-in date |
| `check_out` | date | ISO `YYYY-MM-DD` check-out date (must be on or after `check_in`) |
| `check_in_time` | string \| null | Optional local check-in time (e.g. `"15:00"`) |
| `check_out_time` | string \| null | Optional local check-out time (e.g. `"11:00"`) |
| `address` | string | Optional street address or site directions |
| `url` | string | Optional booking or property URL |
| `confirmation_number` | string | Optional reservation/confirmation code |
| `latitude` | number \| null | Optional WGS84 latitude (falls back to linked Spot or Destination) |
| `longitude` | number \| null | Optional WGS84 longitude (falls back to linked Spot or Destination) |
| `estimated_cost` | number \| null | Optional total stay cost for quick promotion to Budget |
| `currency` | string | ISO 4217 currency code (defaults to trip home currency) |
| `attributes` | JSON (`Record<string, string>`) | Optional sparse key-value traits for this stay (e.g. `Laundry: In-unit`, `Kitchen: Full`, `Pool: Yes`); inherits from linked Spot when set |
| `notes` | string | Markdown notes (check-in instructions, site details, parking, Wi-Fi) |

## Behavior and Invariants

- Non-cancelled Lodgings drive **Home-Base routing** on the Trip Route Map (no longer inferred from `Visit.end_date` or `Spot.category`).
- For dated Trips (`trip.start` → `trip.end`), the planning coverage checker verifies that every night (`trip.start` through `trip.end - 1`) is covered by at least one non-cancelled Lodging and flags uncovered or overlapping nights.
- Coordinates resolve in priority order: `lodging.latitude/longitude` → linked `spot` → linked `destination`.
- Effective `attributes` merge the linked `spot.attributes` (if any) with `lodging.attributes`, with stay-level keys overriding inherited Spot keys (case-insensitively). The UI suggests existing keys prioritized by `lodging.kind` so each stay stays sparse and relevant.
- One or more **Expenses** can link directly to a Lodging (`expense.lodging`).

## Examples

- `Caloosa Cove Resort` (`kind = resort`, `status = booked`, `check_in = 2027-02-26`, `check_out = 2027-03-06`, `confirmation_number = "CC-9821"`).
- `Burt Lake State Park – Site 64W` (`kind = campground`, `spot = Site 64W`, `check_in = 2026-07-24`, `check_out = 2026-08-02`).
