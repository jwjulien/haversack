---
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
id: 65893ff8-cd10-4230-a3c1-216c9b171f5d
modified_by: jared
modified_on: "2026-12-21T21:30:00-05:00"
status: completed
title: Destination
---

# Destination

## Definition

A **Destination** (displayed as a **Place** in the UI) is a persistent, flat geographic place, attraction, activity, restaurant, campground, or tip—such as `Burt Lake State Park`, `Florida Keys`, `Theater of the Sea`, `Edinburgh`, `Edinburgh Castle`, `Eat & Walk Tour`, or `Ardbeg Distillery`—that you may save ahead of time and visit once or repeatedly across multiple Trips. It is distinct from a packing **Location** (which represents physical storage inside a vehicle, trailer, or bag).

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `name` | string | Unique display name per household (e.g. `Burt Lake State Park`, `Theater of the Sea`, `Ardbeg Distillery`) |
| `category` | enum | `area`, `activity`, `restaurant`, `lodging`, `park`, `shop`, `tip`, or `other` |
| `stance` | enum | `recommended` (worth doing), `avoid` (warning / skip), or `neutral` (informational) |
| `tags` | string[] | Optional flat grouping tags (e.g. `["Scotland", "Islay"]`, `["Florida Keys"]`) |
| `recommended_by` | string | Optional attribution for who suggested or warned about it |
| `url` | string | Optional website or reference link |
| `address` | string | Optional street address or brief directions |
| `latitude` | number \| null | Optional WGS84 latitude for map pins, geo-zones, climate, and trip routes |
| `longitude` | number \| null | Optional WGS84 longitude for map pins, geo-zones, climate, and trip routes |
| `radius_m` | number \| null | Optional geo-zone radius in meters for EXIF photo auto-linking |
| `estimated_cost` | number \| null | Optional rough admission, meal, or stay cost |
| `estimated_cost_currency` | string \| null | Optional ISO 4217 currency code (defaults to `USD`) |
| `estimated_cost_unit` | enum \| null | `total`, `per_person`, or `per_night` |
| `attributes` | JSON (`Record<string, string>`) | Optional sparse key-value traits (e.g. `Hammocks: Yes`, `Kayaks: Easy launch`) |
| `notes` | string | Evergreen Markdown notes about the place (best season, favorite campsites, logistics, cautions) |

## Behavior and Invariants

- Destinations are flat (no parent/child hierarchy); optional `tags` and geographic proximity handle grouping and discovery.
- `latitude` and `longitude` must either both be set (within valid bounds: `-90..90` and `-180..180`) or both be `null`.
- Deleting a Destination is blocked while Visits reference it.

## Examples

- `Burt Lake State Park`: `category = park`, `latitude = 45.4744`, `longitude = -84.6669`, `tags = ["Michigan", "Camping"]`, `notes = "Sites 40–55 have good shade and quick beach access."`
- `Theater of the Sea`: `category = activity`, `stance = recommended`, `tags = ["Florida Keys", "Islamorada"]`, `notes = "Book dolphin swim early."`
