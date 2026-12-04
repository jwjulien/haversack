---
builds_on:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
created_by: jared
created_on: "2026-12-04T17:53:00-05:00"
id: 04f79dbc-30ff-4d91-99b6-1535bfb9eb5b
modified_by: jared
modified_on: "2026-12-04T17:53:00-05:00"
status: draft
title: Trip Document
---

# Trip Document

## Definition

A **Trip Document** is a private reference file or confirmation record attached to a **Trip** (and optionally linked to a specific **Visit**)—such as boarding passes, rental car confirmations, campground reservations, ferry tickets, event tickets, travel insurance policies, or park maps.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `trip` | ref(Trip) | Owning trip |
| `visit` | ref(Visit) \| null | Optional link to the relevant Visit (e.g. a hotel stay, campground, or excursion) |
| `title` | string | Human-readable label (e.g. `Delta Boarding Passes`, `Burt Lake Site 42 Confirmation`) |
| `category` | enum | `boarding_pass`, `lodging`, `transport`, `ticket`, `insurance`, `map`, or `other` |
| `confirmation_code` | string | Optional quick-copy booking or confirmation reference number |
| `file` | file \| null | Optional private PDF or image stored in PocketBase (`pb_data`) |
| `notes` | string | Optional quick-access details (check-in time, gate, door code, pickup instructions) |

## Behavior and Invariants

- All files are protected behind PocketBase authentication (signed file tokens) and scoped to `trip.members`.
- `confirmation_code` and `notes` allow recording reservation details even when no PDF file is attached.
- Distinct from `Expense.receipts` (which document payment/accounting); a Trip Document holds operational travel references needed before and during the trip.

## Examples

- `CalMac Ferry Tickets`: `category = transport`, `confirmation_code = "CM-849201"`, `file = calmac_islay.pdf`.
- `Hans Zimmer Candlelight Concert`: `category = ticket`, `visit = Candlelight Concert`, `file = 2026-06-27_HansZimmerCandlelight.pdf`.
- `Burt Lake State Park Confirmation`: `category = lodging`, `confirmation_code = "MI-55102"`, `notes = "Site 42, check-in 3:00 PM"`.
