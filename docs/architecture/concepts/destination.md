---
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
id: 65893ff8-cd10-4230-a3c1-216c9b171f5d
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Destination
---

# Destination

## Definition

A **Destination** is a persistent, flat geographic place—such as a city, island, state park, or region (`Burt Lake State Park`, `Florida Keys`, `Islay`, `Pitlochry`, `Maui`)—that you may visit once or repeatedly across multiple Trips. It is distinct from a packing **Location** (which represents physical storage inside a vehicle, trailer, or bag).

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `name` | string | Unique display name (e.g. `Burt Lake State Park`, `Islay`, `Key West`) |
| `latitude` | number \| null | Optional WGS84 latitude for map pins and trip routes |
| `longitude` | number \| null | Optional WGS84 longitude for map pins and trip routes |
| `notes` | string | Evergreen Markdown notes about the place (best season, favorite campsites, logistics) |

## Behavior and Invariants

- Destinations are intentionally flat (no parent/child hierarchy) to keep authoring and UI simple; broad multi-stop vacations (such as `Scotland`) are modeled as a **Trip** linking multiple Destinations (`Edinburgh`, `Islay`, `Isle of Skye`, `Pitlochry`).
- `latitude` and `longitude` must either both be set (within valid bounds: `-90..90` and `-180..180`) or both be `null`.
- Deleting a Destination warns if Trips or Spots reference it.

## Examples

- `Burt Lake State Park`: `latitude = 45.4744`, `longitude = -84.6669`, `notes = "Sites 40–55 have good shade and quick beach access."`
- `Islay`: `latitude = 55.7558`, `longitude = -6.2872`, `notes = "Book CalMac ferry well in advance."`
