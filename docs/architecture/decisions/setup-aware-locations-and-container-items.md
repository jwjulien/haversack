---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: a13b3e82-654a-46fa-a4cb-7d70857cefa8
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_concepts:
  - 27ec196d-aedf-4866-8ab5-91fce893e9be
  - 2f0d06cb-e82c-4e38-99cd-5a8e2b6d6f98
  - 44191e14-6501-4672-86a7-156203e4a1d3
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
related_features:
  - 602c5f66-a2f8-4686-94fd-e2013996b97a
  - 80282248-ce3d-4276-ba35-14092e9ba398
  - cff31c8c-fc38-4c1c-9d58-a9402fb5bad1
title: Setup-Aware Locations and Container Items
---

# Setup-Aware Locations and Container Items

## Context

Where an item is stored depends on how you are traveling—for example, toothbrushes live in the trailer's `Bathroom Cabinet` when camping with the trailer, in a `Toiletry Tote` when tent camping, and in a `Shave Kit` inside a `Carry-on` when flying. Furthermore, bags and totes are themselves items you need to remember to pack.

## Decision

1. Introduce **Setups** (`Trailer`, `Tent`, `Fly`, `Cruise`, etc.) and store per-setup location overrides (`item_locations`) alongside each item's fallback `default_location`.
2. Model **Containers** as catalog items with `is_container = true` that can act as parent locations for other items.
3. During list generation, resolve each item's location chain for the trip's active setup and automatically inject any intermediate Container items not already on the list.

## Consequences

- **Positive:** Preserves the physical walk-through packing workflow across every travel mode without duplicating items.
- **Positive:** Automatically guarantees bags/kits (e.g. `Shave Kit`, `Dog Bag`) appear on the list whenever something inside them is packed.
- **Negative:** Requires cycle validation when assigning container/location parents.

## Alternatives Considered

- **Single fixed location per item:** Fails as soon as an item is used across multiple travel modes.
- **Separate container entity distinct from items:** Forces duplicating bags in both the location tree and the item catalog.
