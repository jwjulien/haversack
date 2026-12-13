---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
id: d4467334-0af4-40f9-a930-b4d4307e0ea2
modified_by: jared
modified_on: "2026-12-13T16:48:00-05:00"
status: completed
title: Household
---

# Household

## Definition

A **Household** is a private family or travel-group workspace (e.g., *Jared & Lani*, *Parents*) that owns its own private **Trips**, **Destinations & Spots** library, **Packing Catalog** (items, locations, setups, modules, questions, rules), and **Emergency Profiles**. Households keep separate families' planning data isolated on a shared Haversack instance while allowing selective sharing of individual Trips (with roles) and Destinations/Spots across households.

## Fields

| Field            | Type           | Description                                                                       |
| ---------------- | -------------- | --------------------------------------------------------------------------------- |
| `id`             | string         | Unique identifier                                                                 |
| `name`           | string         | Display name (e.g. `Jared & Lani`, `Mom & Dad`)                                   |
| `members`        | ref(User)[]    | Users belonging to this household with full access to its workspace               |
| `created_by`     | ref(User)      | User who created or owns the household                                            |
| `home_label`     | string         | Optional display label for the household's home base (e.g. `Home`, `Saginaw, MI`) |
| `home_latitude`  | number \| null | Optional WGS84 latitude for the household's home base                             |
| `home_longitude` | number \| null | Optional WGS84 longitude for the household's home base                            |

## Behavior and Invariants

- Every user belongs to at least one Household (their default active household).
- Household-owned collections (`destinations`, `spots`, `items`, `locations`, `setups`, `item_locations`, `modules`, `questions`, `rules`, `trips`, `emergency_profiles`) are scoped by `household` in PocketBase API rules so other households cannot see or mutate them unless explicitly shared.
- Trips can be shared with users outside the owning household via a trip membership record (`owner`, `editor`, `viewer`) without exposing the owning household's private catalog, lists, or unshared trips; each participating household generates and manages its own private Packing List and Punch List on a joint Trip.
- `home_latitude` and `home_longitude` must either both be set (within valid WGS84 bounds) or both be `null`. When set, they act as an **overridable default** origin/destination anchor for that household's outbound and return **Transit** legs, road-trip distance/time estimates, and default map centering—any Transit leg with explicit origin/destination coordinates always takes precedence.
- Destinations (and their Spots) can be shared live with other households or users using the same `owner` / `editor` / `viewer` role model—avoiding duplicated copies while allowing selective read-only recommendations or active collaboration.

## Examples

- `Jared & Lani` (`members = [Jared, Lani]`): owns their trailer/camping catalog, personal Destinations & Spots, and private trips.
- `Parents` (`members = [Mom, Dad]`): owns their own separate catalog and trips; can be invited as `editor` or `viewer` on a joint family vacation Trip or receive a shared Destination recommendation.
