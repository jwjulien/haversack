---
builds_on:
  - 5d40e491-1480-40c8-878a-07071727c1ab
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: cf913b29-7609-46f7-8dc1-5a51e8d7142c
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Derived Variable
---

# Derived Variable

## Definition

A **Derived Variable** is a read-only value computed automatically from a Trip's metadata (dates and members) rather than asked on the order form. Rules and quantity expressions can reference derived variables alongside question answers.

## Fields

| Variable | Type | Computation |
|---|---|---|
| `duration_days` | number \| null | Inclusive day count from `start` to `end` (`(end - start) + 1`), or `null` if dates are unset |
| `nights` | number \| null | Number of nights (`end - start`, minimum `0`), or `null` if dates are unset |
| `people` | number | Count of `trip.members` (or overridden by a `people` question if configured) |
| `month` | number \| null | Departure month (`1`–`12`), or `null` if `start` is unset |
| `departure_weekday` | number \| null | Day of week of `start` (`0` = Sunday … `6` = Saturday), or `null` if `start` is unset |

## Behavior and Invariants

- Derived variables are deterministic pure functions of the Trip record; they are never stored independently.
- Condition evaluators expose derived variables under a dedicated `var` namespace so they never collide with user-defined Question `key` values.
- When a trip is in `idea` status without `start`/`end` dates, date-derived variables evaluate to `null` and numeric/date comparisons against them evaluate safely to `false`.

## Examples

- Include `Schedule Mail Hold` when `var.duration_days > 4`.
- Scale `Socks` quantity using `nights + 1`.
- Include `Winter Coat` when `var.month` is in `[11, 12, 1, 2, 3]`.
