---
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
decision_status: superseded
id: aca14074-7f6b-41b5-a161-e628ebb0895c
modified_by: jared
modified_on: "2026-12-21T21:30:00-05:00"
related_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
related_features:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
title: Destinations Spots and Visits with Optional Coordinates
---

# Destinations Spots and Visits with Optional Coordinates

## Context

Trip planning involves two recurring needs that isolated per-trip checklists cannot solve:
1. Capturing *"should you ever visit…"* recommendations and warnings from friends before a specific trip even exists.
2. Returning to the same places repeatedly (such as Burt Lake, the Florida Keys, or Scotland) and wanting past visit reflections—what worked, what to repeat, and what to skip—to surface automatically on future trips.

In addition, as trips move from vague ideas to concrete itineraries, visualizing stops on a map (both as an all-time visited-places pin map and as an ordered trip route) is valuable for planning and reminiscing.

## Decision

1. Separate persistent geographic places (**Destinations**) and specific points of interest or tips (**Spots**) from individual time-bounded **Trips**.
2. Keep **Destinations** as a simple flat list (no parent/child hierarchy or required tags); multi-stop vacations (e.g. `Scotland`) are modeled as a **Trip** linking multiple Destinations (`Edinburgh`, `Islay`, `Pitlochry`).
3. Use a **Visit** join entity linking a Trip and a Spot with `status` (`planned` | `visited` | `skipped`), optional `date`/`time`/`sort_order`, reflection `verdict` (`repeat` | `once` | `skip_next_time`), and Markdown notes—so the same model powers both multi-visit reflection and future day-by-day itineraries.
4. Store optional `latitude`/`longitude` coordinates on both Destinations and Spots from the start, enabling visited-places maps and ordered itinerary route visualization in a follow-on feature without schema rework.

## Consequences

- **Positive:** Recommendations can be captured in seconds without creating placeholder trips, and repeat visits automatically accumulate institutional memory.
- **Positive:** Flat Destinations avoid tree-management UI complexity while remaining expressive via multi-destination Trips.
- **Positive:** Unifying Visits and Itinerary avoids maintaining two overlapping scheduling/reflection data models.
- **Negative:** Users must pick or create a Destination before attaching a Spot (mitigated by inline Destination creation in the quick-capture flow).

## Alternatives Considered

- **Hierarchical Destinations (`Country → Region → City`):** Adds cycle prevention, rollup queries, and UI complexity without enough payoff when multi-destination Trips already group stops.
- **Storing points of interest directly on Trips:** Forces copy-pasting favorites across repeat trips and cannot store tips before a trip exists.
