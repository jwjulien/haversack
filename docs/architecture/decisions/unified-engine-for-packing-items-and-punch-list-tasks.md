---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: de947d40-3f06-4ee6-a035-329b46a79278
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_concepts:
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - cf913b29-7609-46f7-8dc1-5a51e8d7142c
  - da01d8f4-da35-4be1-a1d0-1920a4fe12a4
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
related_features:
  - 3e157d9a-786f-4fcc-86a3-35afb825ee97
  - 602c5f66-a2f8-4686-94fd-e2013996b97a
  - 80282248-ce3d-4276-ba35-14092e9ba398
title: Unified Engine for Packing Items and Punch-List Tasks
---

# Unified Engine for Packing Items and Punch-List Tasks

## Context

Trips require pre-departure and post-return chores (airing up truck tires, mowing grass, watering flowers, placing a mail hold on trips longer than 4 days, dumping trailer tanks) that depend on the exact same trip choices and dates as packing items.

## Decision

Model punch-list chores as `Item` records with `kind = "task"`, adding `due_anchor` (`departure` | `return`), `due_offset_days`, and `default_assignee`. Both `pack` and `task` items share the same **Modules**, **Rules**, **Derived Variables**, **Trip Entries**, and **Post-Trip Review** pipeline, while rendering in separate dedicated views (Packing List vs. chronologically sorted Punch List).

## Consequences

- **Positive:** One rules engine, one editor pattern, and one post-trip review loop cover both packing and chores.
- **Positive:** A single module (e.g. `Trailer Core` or `Dog – Boarding Kit`) can bundle both physical gear and related pre-/post-trip tasks.
- **Negative:** The `items` and `trip_entries` schemas carry a few kind-specific nullable fields.

## Alternatives Considered

- **Separate task template & rules engine:** Duplicates the entire condition evaluator, module system, and regeneration diff logic.
