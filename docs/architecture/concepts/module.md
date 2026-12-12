---
builds_on:
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: 69be84f2-4e0f-446c-b89b-9de0fcf49283
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Module
---

# Module

## Definition

A **Module** is a reusable, named collection of Items (packing items, punch-list tasks, or both) that represents a cohesive kit or scenario—such as `Personal Essentials`, `Dog – Traveling`, `Dog – Boarding Kit`, `Trailer Core`, or `Hike-in Gear`.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `name` | string | Unique display name |
| `description` | string | Optional summary of what this module covers |
| `items` | ref(Item)[] | Items belonging to this module |

## Behavior and Invariants

- An item may belong to multiple modules; list generation deduplicates by Item ID and preserves all contributing module names on the resulting Trip Entry.
- A module may contain a single item when fine-grained grouping is desired, though rules can also target individual items directly without creating a wrapper module.
- Modules are purely organizational groupings; whether a module is included on a trip is determined by Rules.

## Examples

- `Dog – Traveling`: Water Bottle, Retractable Leash, Dog Harness, Collapsible Bowls, Poo Bags, Dog Bed, Dog Life Vest.
- `Dog – Boarding Kit`: Food supply (`nights + 1`), Meds, Vet contact card, Favorite toy, Drop-off task.
- `Trailer Pre-Flight`: Air up truck tires, Check trailer lights, Fill fresh water tank.
