---
builds_on:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - 9a6f5090-9e8c-462e-9e54-fa1929388e81
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
created_by: jared
created_on: "2026-12-04T17:44:00-05:00"
id: 4f4bea87-4769-4f71-8fd5-ce5e76da3a55
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Expense
---

# Expense

## Definition

An **Expense** is a single planned, committed, or actual cost line item on a **Trip**—covering both big discrete bookings (flights, hotels, rental cars, campground fees, excursions) and day-to-day receipts (meals, gas, souvenirs)—with optional multi-currency tracking, a link to a **Visit**, and private receipt file attachments.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `trip` | ref(Trip) | Owning trip |
| `category` | ref(Budget Category) | Spending bucket this expense belongs to |
| `visit` | ref(Visit) \| null | Optional link to a specific Visit (e.g. a distillery tour or meal) |
| `lodging` | ref(Lodging) \| null | Optional link to a specific Lodging stay (e.g. hotel, resort, campground fee) |
| `transit` | ref(Transit) \| null | Optional link to a specific Transit leg (e.g. flight, ferry, rental car, airport parking) |
| `title` | string | Short description (e.g. `Delta Flights`, `Bertie's Fish & Chips`, `Shell Pitlochry`) |
| `status` | enum | `estimated` (planning guess), `booked` (reserved/prepaid), or `spent` (paid) |
| `amount` | number | Amount in the transaction's currency |
| `currency` | string | ISO 4217 currency code (defaults to trip home currency, e.g. `USD`) |
| `home_amount` | number \| null | Amount in home currency (`USD`); optional manual override (e.g. actual credit card charge) or computed from a trip default exchange rate |
| `date` | date \| null | Optional transaction or booking date |
| `receipts` | file[] | Optional private receipt photos or PDFs stored in PocketBase |
| `notes` | string | Optional notes (payment method, confirmation #, split notes) |

## Behavior and Invariants

- If `currency` matches the trip's home currency (`USD`), `home_amount` equals `amount` directly with no conversion step.
- For foreign-currency purchases (e.g. `GBP` in Scotland), the user can either enter `home_amount` manually (matching their credit card statement) or let Haversack estimate it from a simple per-trip default exchange rate.
- Moving a discrete planned item from `estimated` → `booked` → `spent` updates the same record in place rather than duplicating it.
- All receipt files are protected behind PocketBase authentication (never publicly accessible).

## Examples

- `CalMac Ferry (Kennacraig ↔ Islay)`: `status = booked`, `amount = 148.50`, `currency = GBP`, `home_amount = 191.20`, `receipts = [ferry_confirmation.pdf]`.
- `Bertie's Fish & Chips`: `status = spent`, `amount = 42.50`, `currency = GBP`, `home_amount = 54.80`, `visit = Bertie's`, `receipts = [2024-09-19_Berties.pdf]`.
- `Burt Lake Campground Reservation`: `status = booked`, `amount = 184.00`, `currency = USD`.
