---
created_by: jared
created_on: "2026-12-13T14:08:00-05:00"
depends_on:
  - 80282248-ce3d-4276-ba35-14092e9ba398
  - cff31c8c-fc38-4c1c-9d58-a9402fb5bad1
horizon: next
id: b9e34b0f-533e-48ba-b07e-5459484a1cc9
modified_by: jared
modified_on: "2026-12-15T16:05:00-05:00"
priority: medium
status: completed
title: Personal Packing Views and Item Assignment
uses_concepts:
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
---

# Personal Packing Views and Item Assignment

## Overview

Extends **Packing Lists** with **"My Stuff" assignee filtering** and **inline item assignment** (matching the assignee workflow already supported on **Punch Lists**), plus `default_assignee` support on catalog `pack` **Items** so personal gear automatically assigns to the right traveler during list generation.

## User Flow

1. In the **Catalog Editor**, the user can optionally set a `default_assignee` on any `pack` Item (e.g., *Jared's CPAP* → Jared, *Lani's Reading Glasses* → Lani), leaving shared gear unassigned.
2. When generating a Trip's lists, personal `pack` items automatically populate `TripEntry.assignee` from `Item.default_assignee`.
3. On the Trip's **Lists → Packing List**, users toggle any combination of three independent checkbox-style assignee buckets—**Mine**, **Unassigned**, and **Others** (all on by default)—so they can stack them freely (e.g., **Mine + Unassigned** for personal + shared gear, **Mine** alone for strictly personal items, or **Unassigned** alone to claim shared gear), and can assign or reassign any packing item inline.

## Behavior

- **Schema reuse:** Leverages the existing `TripEntry.assignee` field (already present in the schema) and extends `Item.default_assignee` from `task` items to `pack` items in the Catalog Editor and generation engine.
- **Stackable assignee buckets:** Filtering uses three independently toggleable buckets—**Mine** (`assignee == currentUser`), **Unassigned** (`assignee == null`), and **Others** (`assignee != null && assignee != currentUser`)—all enabled by default so every item is visible until narrowed. Optionally, users can also narrow **Others** to a specific trip member when needed.
- **View compatibility:** The Packing List assignee toggles compose cleanly with **Location Tree**, **Module**, and **A–Z** views, text search, and `done`/`skipped` state toggles, updating group progress counts to reflect the active filter.
- **Container clarity:** When filtering by assignee in **Location Tree** view, ancestor containers remain visible as structural headers if they contain at least one matching child item.

## Acceptance Criteria

- [x] Catalog `pack` Items support an optional `default_assignee` that populates `TripEntry.assignee` during list generation.
- [x] Packing List Views provide independently toggleable **Mine**, **Unassigned**, and **Others** assignee filters (all enabled by default, freely stackable) plus inline reassignment across **Location**, **Module**, and **A–Z** views.
- [x] Group progress counts update accurately for the active assignee filter, and ancestor containers in Location Tree view remain visible when wrapping matching items.

## Open Questions

- None currently.
