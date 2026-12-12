---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
  - 80282248-ce3d-4276-ba35-14092e9ba398
horizon: next
id: 81997e3c-6317-4b0e-afd9-1ea29619d287
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: medium
status: completed
title: Budget and Expense Tracking
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 4f4bea87-4769-4f71-8fd5-ce5e76da3a55
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - 9a6f5090-9e8c-462e-9e54-fa1929388e81
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - cf913b29-7609-46f7-8dc1-5a51e8d7142c
---

# Budget and Expense Tracking

## Overview

Replaces ad-hoc vacation spreadsheets with a lightweight, trip-centric budget and expense tracker combining **Category Allowances** (flat or per-day/night/person) for variable spending with unified **Expense** line items (`estimated` → `booked` → `spent`), optional multi-currency conversion, private receipt attachments, Spot cost previews, and historical spend benchmarks from repeat trips to the same Destinations.

## User Flow

1. User opens a Trip's **Budget** tab. Default categories (`Lodging`, `Transport`, `Fuel`, `Food & Drink`, `Activities`, `Shopping`, `Other`) are ready to use.
2. If previous completed Trips visited any of the same Destinations, a collapsible **Past Spend Reference** card displays actual spend by category from those trips with a one-click **Seed Budget from Past Trip** action.
3. User sets optional allowances on variable categories (e.g. `Food & Drink: $120/day`, `Fuel: $300`) and adds discrete `estimated` Expenses for flights, lodging, rental cars, or excursions (or promotes a Spot's `estimated_cost` into the budget when adding it as a Visit).
4. As bookings are confirmed, the user updates an Expense from `estimated` to `booked` with the exact price and attaches the confirmation/receipt PDF.
5. During and after the trip, the user logs `spent` Expenses (in `USD` or a foreign currency like `GBP` with either a manual `USD` card amount or the trip's default exchange rate) and uploads receipt photos/PDFs.

## Behavior

- **Summary header** displays: *Projected Total*, *Booked + Spent*, *Remaining to Pay*, and—when `trip.start` is in the future—an optional monthly savings pace (*Remaining ÷ months until departure*).
- **Category breakdown** shows budgeted target vs. booked vs. spent with a clean progress bar and over-budget highlight.
- **Multi-currency:** Users can log expenses directly in `USD` without conversion, or in a foreign currency (`GBP`, `EUR`, `CAD`, etc.) with an optional manual `home_amount` override or a simple per-trip fallback exchange rate.
- **Spot integration:** Adding a `Visit` whose `Spot` has an `estimated_cost` offers a quick *"Add to Budget"* action (scaling `per_person` by `people` or `per_night` by Visit nights when available).
- **CSV export:** Users can export a Trip's expense ledger (including currency, exchange rate / resolved home amount, status, and linked visit) to CSV for personal accounting review.
- All receipt files are stored privately in PocketBase and protected behind authentication.

## Acceptance Criteria

- [x] Users can configure per-trip Budget Categories with flat or derived (`per_day`, `per_night`, `per_person_day`) allowances.
- [x] Users can create Expenses and transition them through `estimated` → `booked` → `spent` without duplicating records.
- [x] Expenses support both direct home-currency entry (`USD`) and foreign-currency entry with manual `home_amount` override or per-trip default exchange rate.
- [x] Users can attach and view private receipt photos/PDFs on any Expense.
- [x] Planning a Trip to a previously visited Destination displays historical category spend and supports seeding allowances from a past trip.
- [x] Spots with `estimated_cost` can be promoted into a linked `estimated` Expense with one click.

## Open Questions

- *(Resolved)* CSV export of a Trip's expense ledger is supported directly from the Budget tab toolbar.
