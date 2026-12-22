---
created_by: jared
created_on: "2026-12-04T15:46:00-05:00"
depends_on:
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
  - 80282248-ce3d-4276-ba35-14092e9ba398
horizon: core
id: 0baba242-3211-43e9-a99f-1bb79b0f89e2
modified_by: jared
modified_on: "2026-12-21T20:56:00-05:00"
priority: high
status: completed
title: Trip Notes and Visit History
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

# Trip Notes and Visit History

## Overview

Gives every Trip a rich Markdown **Notes** workspace across all lifecycle stages (`idea` → `planning` → `active` → `done`), links Trips to persistent **Destinations**, and surfaces past trips, saved **Spots**, and **Visit** reflections so repeat visits benefit from everything you learned on previous trips.

## User Flow

1. User creates an undated `idea` Trip (e.g. `Hawaii`) or a dated `planning` Trip (e.g. `2026 Burt Lake Camping`) and attaches one or more **Destinations**.
2. On the trip's **Overview / Notes** tab, the user writes and previews Markdown prose at any stage.
3. On the trip's **Places & Visits** tab, Haversack follows a streamlined, one-click trip-planning flow:
   - **Unified Quick-Add Bar:** search across all saved **Spots** and **Destinations** in a single input (or type a new Destination name to create and link it). Clicking any Spot immediately creates a `planned` **Visit** and automatically links its parent Destination to the Trip if not already linked; clicking any Destination immediately links it to the Trip.
   - **Linked Destinations Strip:** compact row of linked Destination chips (clicking any chip opens its full details and complete trip history under **Places**).
   - **Visits & Saved Spots Shelf:** manage the Trip's planned and logged Visits (vote, reorder, set dates/times, mark `visited`/`skipped`, record `verdict`, add notes and photos), plus a collapsible **Saved spots from your destinations** shelf grouped by *Favorites (`repeat`)*, *Untried*, *Done Once*, and *Warnings (`avoid`)* with one-click **+ Add** buttons and no separate edit mode to enter or exit.
   - **Itinerary & Route Map:** collapsible route visualization for mapped Visits.
4. During or after the trip, the user marks each Visit as `visited` or `skipped`, picks a `verdict` (`repeat` | `once` | `skip_next_time`), and logs Visit notes.

## Behavior

- Changing a Trip from `idea` to `planning` prompts for `start` and `end` dates (if not already set) and unlocks full date-derived rule evaluation and punch-list due dates.
- Marking a Visit's `verdict` updates how that Spot is categorized on future Trips without overwriting earlier Visits' own notes or verdicts.
- Both `Trip.notes` and `Visit.notes` render safe, sanitized Markdown (headings, lists, links, checklists).
- Spot titles and Destination badges/tags shown while browsing a Trip (in **Places & Visits**, **Journal**, and **Budget**) link directly to their corresponding Destination (`/destinations/:id`) or deep-linked Spot (`/destinations/:id?spot=<spotId>`) under **Places** for quick access to full details.
- Trip and Visit dates displayed across the app (Trip cards, Trip header, Places & Visits, Journal days, Past Trips, and Destination trip/visit history) include a relative time-ago badge (e.g., `2 years ago`, `Today`, `Ongoing`, `in 3 weeks`) alongside the calendar date.

## Acceptance Criteria

- [ ] Users can create undated `idea` Trips, edit Markdown `Trip.notes` in any status, and later promote an `idea` Trip to `planning` by adding dates.
- [ ] Linking a Destination to a Trip lets the user open that Destination's full details/trip history in one click and browse its saved Spots (with prior Visit verdicts and notes) via the Add Spots picker.
- [ ] Users can add Spots to a Trip as `planned` Visits, then mark them `visited` or `skipped` with a `verdict` and Markdown notes.
- [ ] Multiple Trips visiting the same Destination preserve independent Visit notes per trip while displaying combined visit history on the Spot.
- [ ] Spot titles and Destination badges in the Trip view navigate directly to the corresponding Destination or highlighted Spot under Places.
- [ ] Dated Trips and Visits display a relative time-ago badge alongside their calendar dates.

## Open Questions

- None currently.
