---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - a81ac7f0-d580-435e-8888-c4c02b3bc455
  - cc3dd492-8bce-4fc5-b340-99071bb20c48
horizon: core
id: fb9eb961-c1f1-40ce-844e-70cd76f5dfd3
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: completed
title: Post-Trip Review and Promote to Template
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
  - d7e7094c-c498-433c-b00b-dc26b341c875
  - da01d8f4-da35-4be1-a1d0-1920a4fe12a4
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
---

# Post-Trip Review and Promote to Template

## Overview

Closes the feedback loop after returning home by surfacing everything that was **added late** (forgotten) or **skipped** during a trip, and letting the user turn those lessons into a reviewable **Change Set** that updates the catalog, modules, and rules for future trips.

## User Flow

1. After returning from a trip, the user opens the trip's **Review** tab (or clicks **Finish & Review Trip**).
2. The screen presents two focused lists:
   - **Added Late (Forgotten):** items/tasks added after generation. For each, the user chooses **Add to module…** (creating the catalog item if freeform), **Add via conditional rule…**, or **One-off (Ignore)**.
   - **Skipped:** items intentionally left behind, shown alongside their `skip_reason` and contributing modules. For each, the user chooses **Keep as-is**, **Make conditional…**, or **Remove from module**.
3. As the user makes choices, Haversack builds a `post_trip_review` Change Set.
4. User reviews the Change Set diff, clicks **Apply**, and marks the trip `done`.

## Behavior

- Promoting a freeform `added_late` item creates the canonical catalog `Item` (preserving name, kind, and optional location for the trip's Setup) and links it to the chosen Module or new Rule in one Change Set.
- Applying the review never mutates the completed trip's own historical `trip_entries`.
- Trips can be marked `done` even if the user chooses to ignore all review suggestions.

## Acceptance Criteria

- [ ] Review screen accurately lists all `added_late` and `skipped` entries for the trip.
- [ ] Promoting a freeform late addition generates a Change Set that creates the catalog item and adds it to the selected module (or creates a rule).
- [ ] Choosing to remove a skipped item from its source module generates the corresponding module update command in the Change Set.
- [ ] Applying the Change Set updates templates for future trips without modifying the reviewed trip's snapshot.

## Open Questions

- Should we also allow adding a short post-trip text summary/notes field on the Review screen right away as a lightweight precursor to the full Journal feature?
