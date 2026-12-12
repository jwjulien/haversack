---
builds_on:
  - 44191e14-6501-4672-86a7-156203e4a1d3
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: 27ec196d-aedf-4866-8ab5-91fce893e9be
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Container
---

# Container

## Definition

A **Container** is a packable Item (`is_container = true`) that can itself serve as a storage location for other items (such as `Shave Kit`, `Dog Bag`, `Toiletry Tote`, or `Carry-on`). Treating containers as items allows nested location trees like `Carry-on › Shave Kit › Toothbrush`.

## Fields

Containers are stored in the `items` collection with `is_container = true` and participate in `item_locations` / `default_location` both as children (having their own location) and as parents (holding other items).

## Behavior and Invariants

- **Automatic container injection:** During list generation, if an item's resolved location path includes a container item that was not directly included by any rule, the generator automatically adds that container to the trip list (recording `"Auto-included container"` as its source) and resolves its own parent location recursively.
- **Cycle prevention:** A container cannot be placed inside itself or any of its descendants for any setup.
- **Check-off semantics:** Packing a container does not silently mark its children as packed; each item remains independently trackable.

## Examples

- In the `Fly` setup: `Toothbrush` → `Shave Kit` → `Carry-on`. Including `Toothbrush` automatically ensures both `Shave Kit` and `Carry-on` appear on the packing list.
- In the `Trailer` setup: `Poo Bags` → `Dog Bag` → `Truck › Back Seat`.
