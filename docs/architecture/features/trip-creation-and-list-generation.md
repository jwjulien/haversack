---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 55655aa1-83b7-494b-b15b-ae5e3bb29b92
  - e75c5103-14d6-47cb-b913-65e0583c67a6
horizon: core
id: 80282248-ce3d-4276-ba35-14092e9ba398
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: completed
title: Trip Creation and List Generation
uses_concepts:
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 27ec196d-aedf-4866-8ab5-91fce893e9be
  - 2f0d06cb-e82c-4e38-99cd-5a8e2b6d6f98
  - 44191e14-6501-4672-86a7-156203e4a1d3
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
  - cf913b29-7609-46f7-8dc1-5a51e8d7142c
  - da01d8f4-da35-4be1-a1d0-1920a4fe12a4
  - efd47bfb-3cf4-4722-a5f9-3de283cd73e9
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
---

# Trip Creation and List Generation

## Overview

Decouples **Trip creation** from **list generation**: users can create a Trip with just a name (and optional dates, members, status, and notes) at any time—even before catalog rules or order-form questions are configured—and run or re-run the dynamic **Order Form** generator later to produce or reconcile a frozen, deduplicated set of **Trip Entries** (packing items and punch-list tasks) with resolved quantities, setup-aware location paths, auto-injected containers, and task due dates.

## User Flow

1. User clicks **New Trip**, enters a name (plus optional dates, status, members, and notes), and clicks **Create Trip** to open the trip workspace immediately.
2. Whenever ready, the user opens the trip's **Lists → Order Form** subtab and answers the dynamic Order Form; conditional follow-up questions appear/disappear immediately as answers change, and any matching **Itinerary Suggestions** (derived from active Lodgings, linked/visited Spots, and active Transits) appear with provenance and one-click **Apply** / **Apply All** controls while preserving manual per-trip overrides.
3. A live preview badge shows the active Setup and the count of packing items and punch-list tasks that will be generated.
4. User clicks **Generate Lists** (on first generation) or **Preview & Reconcile Diff** (when entries already exist) to snapshot or merge results into `trip_entries`.

## Behavior

1. Compute Derived Variables (`duration_days`, `nights`, `people`, `month`, `departure_weekday`) from trip dates and members.
2. Evaluate all enabled Rules against answers + derived variables.
3. Determine the active Setup (from matching `set_setup` rules or explicit override).
4. Collect items from all matching modules and direct item rules; deduplicate by `item.id`, merging all contributing `sources` and keeping the maximum evaluated quantity.
5. For `pack` items, resolve the location chain for the active Setup (falling back to `default_location`), automatically injecting any intermediate Container items not already in the list.
6. For `task` items, compute `due` from `due_anchor` (`start` or `end`) + `due_offset_days` and populate `assignee` from `default_assignee`.
7. Persist all resulting `trip_entries` as a frozen snapshot.

## Acceptance Criteria

- [ ] Pure TypeScript generation engine runs deterministically and is covered by unit tests for conditions, dedupe, quantity expressions, setup location fallback, container injection, and due-date math.
- [ ] Conditional questions hidden by `show_when` do not trigger rules.
- [ ] An item included by two modules appears once with both module names in `sources` and the higher quantity.
- [ ] Packing an item stored inside a Container automatically injects that Container into the generated list.
- [ ] Editing a template item or module later does not mutate already-generated `trip_entries`.
- [ ] When a trip's active Lodgings, Visits, or Transits match a question's `suggest_from` rules, the Order Form surfaces provenance-backed suggestions for one-click apply without overwriting manual overrides.

## Open Questions

- Should the user be able to manually override the active Setup on the order form even if a rule sets it?
