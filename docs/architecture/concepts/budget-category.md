---
builds_on:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - cf913b29-7609-46f7-8dc1-5a51e8d7142c
created_by: jared
created_on: "2026-12-04T17:44:00-05:00"
id: 9a6f5090-9e8c-462e-9e54-fa1929388e81
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Budget Category
---

# Budget Category

## Definition

A **Budget Category** is a spending bucket on a **Trip** (such as `Lodging`, `Transport`, `Fuel`, `Food & Drink`, `Activities`, `Shopping`, or `Other`) that optionally carries a target allowance—either a flat dollar amount or a simple per-day, per-night, or per-person formula—to track variable day-to-day spending alongside discrete planned costs.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `trip` | ref(Trip) | Owning trip |
| `name` | string | Category name (seeded from sensible defaults, customizable per trip) |
| `allowance_mode` | enum | `none` (sum discrete expenses only), `flat`, `per_day`, `per_night`, or `per_person_day` |
| `allowance_amount` | number \| null | Base amount in the trip's home currency (e.g. `USD`) |
| `sort_order` | number | Display order on the trip budget dashboard |

## Behavior and Invariants

- For `per_day`, `per_night`, and `per_person_day` modes, the effective target multiplies `allowance_amount` by the Trip's **Derived Variables** (`duration_days`, `nights`, `people`). When dates are unset (`idea` trips), formula allowances show as uncomputed until dates are picked.
- Category totals summarize: **Target/Estimated**, **Booked**, **Spent**, and **Remaining**.
- Categories are lightweight per-trip records seeded with standard defaults (`Lodging`, `Transport`, `Fuel`, `Food & Drink`, `Activities`, `Shopping`, `Other`) so each trip can tweak or add buckets freely.

## Examples

- `Food & Drink`: `allowance_mode = per_day`, `allowance_amount = 120` → `$840` on a 7-day trip.
- `Fuel`: `allowance_mode = flat`, `allowance_amount = 300`.
- `Lodging`: `allowance_mode = none` (driven directly by discrete hotel/campground `Expense` line items).
