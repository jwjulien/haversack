---
builds_on:
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
id: 19bab819-dd2f-404f-ba42-8f473bd9e190
modified_by: jared
modified_on: "2026-12-21T21:30:00-05:00"
status: deprecated
title: Spot
---

# Spot (Merged into Destination)

> **Superseded by ADR:** *Unified Flat Places and Visit Pin Overrides*. All Spot fields (`category`, `stance`, `recommended_by`, `url`, `address`, `estimated_cost`, `attributes`, booking defaults) now live directly on **Destination** (displayed as **Place** in the UI), and visit-specific tighter pins (such as individual campsites) live as optional `latitude`/`longitude`/`radius_m` overrides on **Visit**.

## Definition

A **Spot** is a specific place, activity, business, or tip belonging to a **Destination**—such as a restaurant, campground, distillery, hike, excursion, shop, or a "should you ever visit…" recommendation or warning. Because Spots live on a Destination rather than a single Trip, they persist across repeat visits and can be captured even before a trip exists.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `destination` | ref(Destination) | Owning destination |
| `name` | string | Display name (e.g. `Ardbeg Distillery`, `Bertie's Fish & Chips`, `Avoid Royal Mile tourist shops`) |
| `category` | enum | `activity`, `restaurant`, `lodging`, `park`, `shop`, `tip`, or `other` |
| `stance` | enum | `recommended` (worth doing), `avoid` (warning / skip), or `neutral` (informational) |
| `recommended_by` | string | Optional attribution for who suggested or warned about it (e.g. `"Dave"`, `"Our 2024 trip"`) |
| `url` | string | Optional website or reference link |
| `address` | string | Optional street address or brief directions |
| `latitude` | number \| null | Optional WGS84 latitude (falls back to parent Destination coordinates on maps if unset) |
| `longitude` | number \| null | Optional WGS84 longitude |
| `estimated_cost` | number \| null | Optional rough admission, meal, or stay cost to help weigh whether to include this Spot |
| `estimated_cost_currency` | string \| null | Optional currency code for `estimated_cost` (defaults to `USD`) |
| `estimated_cost_unit` | enum \| null | `total`, `per_person`, or `per_night` |
| `attributes` | JSON (`Record<string, string>`) | Optional freeform key-value traits (e.g. `Site: 64W`, `Hammocks: Yes`, `Kayaks: Easy launch`, `Shade: Full`) |
| `notes` | string | Freeform Markdown notes (booking lead times, menu tips, parking, cautions) |

## Behavior and Invariants

- Every Spot belongs to exactly one Destination.
- `latitude` and `longitude` must either both be set (within valid WGS84 bounds) or both be `null`.
- `attributes` is stored as a sparse JSON key-value map on the Spot record so each Spot only carries traits relevant to it; the UI auto-suggests existing attribute keys used on other Spots to encourage consistent naming.
- A Spot's historical verdicts come from its associated **Visits** across Trips, so opening a Spot shows every time you went and what you thought.

## Examples

- `Site 64W – Cooke Pond` (on `Au Sable River`): `category = lodging`, `attributes = { "Site": "64W", "Access": "Walk-in", "Shade": "Low", "Kayaks": "Steep bank (rope)", "Hammocks": "No", "Private": "Yes" }`.
- `Ardbeg Distillery` (on `Islay`): `category = activity`, `stance = recommended`, `recommended_by = "Dave"`, `notes = "Book the warehouse tasting early."`
- `Sunset Catamaran Crowd Trap` (on `Key West`): `category = activity`, `stance = avoid`, `recommended_by = "Coworker Sarah"`, `notes = "Way too crowded; take the smaller schooner instead."`
