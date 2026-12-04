---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: fc6161f7-0e04-47ad-b3ca-50c8281f53e5
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_concepts:
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 5d40e491-1480-40c8-878a-07071727c1ab
related_features:
  - 204009d7-8e12-451d-bfc1-e8df3ccd0dc9
  - 80282248-ce3d-4276-ba35-14092e9ba398
  - fb9eb961-c1f1-40ce-844e-70cd76f5dfd3
title: Frozen Trip Snapshots for Historical Integrity
---

# Frozen Trip Snapshots for Historical Integrity

## Context

Over time, items are renamed, locations are reorganized, and modules or rules are added and removed. If past trips dynamically rendered from live template definitions, historical records of what was actually packed, skipped, or added late on an earlier vacation would silently change or break.

## Decision

When a trip's lists are generated, snapshot every resulting **Trip Entry** (name, kind, quantity, location path, contributing sources, due date) into `trip_entries`. Subsequent template edits never mutate existing trips unless the user explicitly runs **Regenerate with Diff** on an active trip, which still preserves `done`, `skipped`, and `added_late` entries.

## Consequences

- **Positive:** Past trips remain an accurate historical record and reliable source for post-trip review and future analytics.
- **Positive:** Template refactors cannot accidentally break an in-progress packing list.
- **Negative:** Fixing a typo in a catalog item does not automatically update an already-generated trip unless regenerated.

## Alternatives Considered

- **Live computed trip lists:** Breaks historical accuracy whenever templates evolve.
