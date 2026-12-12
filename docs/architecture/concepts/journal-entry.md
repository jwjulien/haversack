---
builds_on:
  - 5d40e491-1480-40c8-878a-07071727c1ab
created_by: jared
created_on: "2026-12-04T16:51:00-05:00"
id: b1bcf719-b548-4fa5-89cc-66eb86e7e3ad
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Journal Entry
---

# Journal Entry

## Definition

A **Journal Entry** is a lightweight, dated (and optionally time-stamped) Markdown note attached to a **Trip** for capturing moments, travel-day stories, or miscellaneous reflections that do not belong to a specific reusable **Spot** (such as a flat tire on a mountain pass, a scenic drive, or weather notes).

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `trip` | ref(Trip) | Owning trip |
| `date` | date | Calendar date of the entry |
| `time` | string \| null | Optional local time (e.g. `"14:15"`) so multiple entries on the same day slot accurately into the trip timeline |
| `sort_order` | number | Tie-breaking order within the same day when `time` is unset or equal |
| `title` | string \| null | Optional short headline (e.g. `"Flat tire near Fort William"`) |
| `body` | string | Markdown prose |
| `author` | ref(User) | Trip member who wrote the entry |

## Behavior and Invariants

- Multiple Journal Entries can exist on the same date so unrelated thoughts or incidents stay cleanly separated.
- Stop-specific reflections still belong on `Visit.notes`; Journal Entries fill the gaps between Stops without duplicating them.
- In the Trip Journal timeline, Journal Entries interleave chronologically with `Visit`s for the same date using `time` and `sort_order`.

## Examples

- `2024-09-25 14:15` — `"Driving through Glen Coe"`: *"Pouring rain turned into a double rainbow right over the valley; pulled off twice for photos."*
- `2024-09-25 17:40` — `"Flat tire near Fort William"`: *"Picked up a screw on the single-track road; local garage patched it in 20 minutes."*
