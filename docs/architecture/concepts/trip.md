---
builds_on:
  - 2f0d06cb-e82c-4e38-99cd-5a8e2b6d6f98
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - efd47bfb-3cf4-4722-a5f9-3de283cd73e9
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: 5d40e491-1480-40c8-878a-07071727c1ab
modified_by: jared
modified_on: "2026-12-22T12:22:00-05:00"
status: completed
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
| `start` | date \| null | Departure date (optional while in `idea` status) |
| `end` | date \| null | Return date (optional while in `idea` status) |
| `destinations` | ref(Destination)[] | One or more persistent Destinations associated with this trip |
| `members` | ref(User)[] | Users who can view and edit this trip |
| `answers` | JSON | Map of `question.key` → selected answer |
| `setup` | ref(Setup) \| null | Resolved travel setup used for location lookup |
| `status` | enum | `idea`, `planning`, `active`, or `done` |
| `home_currency` | string | Optional ISO 4217 home currency code for the trip budget (defaults to `USD`) |
| `exchange_rates` | JSON (`Record<string, number>`) | Optional per-trip fallback exchange rates (`1 foreign unit = X home currency`, e.g. `{ "GBP": 1.28 }`) |
| `notes` | string | Freeform Markdown prose editable at any stage (brainstorming, logistics, recap) |
| `waypoints` | JSON (`TripWaypoint[]`) | Optional ordered list of trip-scoped rough route waypoints (`id`, `label`, `latitude`, `longitude`, `approx_nights`, `notes`) used to sketch an itinerary before booking Lodging or saving Places |

## Behavior and Invariants

- When both `start` and `end` are set, `end` must be on or after `start`.
- **`idea`** trips represent someday/backlog destinations without committed dates, useful for capturing notes, recommendations, and candidate excursions.
- **`planning`** trips have committed dates (`start` and `end` set) and are actively being prepared (order form, packing list, punch list, itinerary).
- Only users listed in `members` can read or modify the trip and its entries.
- A trip's `answers` are preserved so the order form can be reopened and regenerated with a diff if plans change.
- Trip `waypoints` are strictly trip-scoped rough anchors (never written to the global `destinations` library) that drive the Trip Route Map's dashed sketch overlay, Nearby/Along-the-Route Discovery, and fallback Annual Climate Guide targets, and can graduate to Lodging stays in one click.

## Examples

- `2026-07-24 Burt Lake Camping`: `status = planning`, `members = [Jared, Lani]`, `answers = { lodging: "trailer", dog: "travel", people: 2 }`, `setup = Trailer`.
- `Banff National Park`: `status = idea`, `start = null`, `end = null`, `notes = "Coworker recommended Moraine Lake shuttle early morning and avoiding mid-July crowds."`.
