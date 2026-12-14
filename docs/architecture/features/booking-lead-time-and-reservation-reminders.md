---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
depends_on:
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
  - 3e157d9a-786f-4fcc-86a3-35afb825ee97
  - ce250f7b-8e40-4a52-8963-1ad9b8e724cb
horizon: next
id: d8078ca7-65a8-4ca6-97f3-645d5cd44e9b
modified_by: jared
modified_on: "2026-12-13T21:59:00-05:00"
priority: medium
status: completed
title: Booking Lead-Time and Reservation Reminders
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
---

# Booking Lead-Time and Reservation Reminders

## Overview

Adds optional **reservation requirement** and **booking lead-time** metadata (supporting both exact **calendar-month** offsets like Michigan State Parks' *"6 months prior"* and integer **day** offsets, plus optional opening time) to **Spots**, **Lodging**, **Transit**, and **Visits**, surfacing reviewable **Add to Punch List / Dismiss** suggestions with calculated due dates so high-demand booking windows are never missed.

## User Flow

1. On an evergreen **Spot** (e.g., *Burt Lake State Park*, *Alcatraz Night Tour*, *CalMac Ferry*), the user optionally checks **Requires Reservation** and sets a lead time using `booking_lead_value` + `booking_lead_unit` (`days` or `months`, e.g., `6 months` or `90 days`), plus optional `booking_open_time` (e.g., `"08:00"`), `booking_url`, and `booking_notes`.
2. When that Spot is added to a dated Trip as a **Lodging** stay or **Visit** (or when a user flags any `planned` Lodging, Transit leg, or Visit directly with a lead time or explicit `book_by` date), Haversack calculates the exact booking opening date (e.g., July 24 minus `6 months` = **January 24**, not 180 days).
3. For each unlinked, non-dismissed reservation item, Haversack surfaces a reviewable suggestion banner with **[Add to Punch List]** and **[Dismiss]** buttons—keeping the user in the loop before creating a linked **Punch List** task (e.g., `Book Burt Lake State Park – Site 64W (opens 8:00 AM)`, due `2026-01-24`) with a direct link back to the Lodging/Transit/Visit and its `booking_url`.
4. When the user marks the Lodging or Transit status as `booked` (or checks off the Punch List task), the linked reminder stays in sync—completing the task automatically or prompting to update the reservation status and attach the confirmation code.

## Behavior

- **Evergreen inheritance:** `Spot` gains optional `requires_reservation` (boolean), `booking_lead_value` (number | null), `booking_lead_unit` (`days` | `months` | null), and `booking_open_time` (string | null, e.g., `"08:00"`). When a `Lodging` or `Visit` links to that Spot, it inherits those booking window hints unless overridden on the stay/visit.
- **Exact calendar-month & day due-date math:** Reservation tasks anchor to their linked entity's date (`lodging.check_in`, `transit.departure_date`, or `visit.date`, falling back to `trip.start` if unscheduled) minus the configured lead time, or an explicit `book_by` date.
  - When `booking_lead_unit = "months"`, date subtraction uses exact calendar months (e.g., `2026-07-24 - 6 months = 2026-01-24`, clamping overflow days like `Aug 31 - 6 months → Feb 28/29`) so exact-day booking drops like state parks are never off by 1–2 days.
  - When `booking_lead_unit = "days"`, date subtraction uses exact integer days.
- **User-in-the-loop suggestion banners:** Booking reminders are never silently inserted into the Punch List; instead, each eligible `planned` item displays an actionable banner with **[Add to Punch List]** and **[Dismiss]** (persisting `booking_reminder_dismissed = true` on that trip item so dismissed suggestions stay quiet).
- **Date-shift resilience:** If the Trip, Lodging, Transit, or Visit dates move while a linked booking task is still `pending`, its `due` date recalculates automatically.
- **Status sync:** Marking a linked Lodging or Transit as `booked` or `cancelled` automatically resolves (marks `done` or `skipped`) its pending booking reminder task; regenerating the trip's rule-based lists preserves itinerary-linked booking tasks just like `added_late` entries.
- **Urgency surfacing:** Overdue or upcoming (within 14 days) booking reminders surface prominently on the Trip Overview and Punch List.

## Acceptance Criteria

- [x] Users can set optional `requires_reservation`, `booking_lead_value`, `booking_lead_unit` (`days` or `months`), and `booking_open_time` on Spots, and override or set them (or an explicit `book_by` date) on Trip Lodging, Transit, and Visits.
- [x] Calendar-month lead-time math computes the exact target calendar day (e.g., `2026-07-24 - 6 months = 2026-01-24`, with month-end clamping) and is covered by unit tests.
- [x] Adding a reservation-required Spot/Lodging/Transit/Visit to a dated Trip surfaces a reviewable banner with **[Add to Punch List]** and **[Dismiss]** actions; dismissing persists and suppresses future prompts for that item.
- [x] Accepting **[Add to Punch List]** creates a linked Punch List task with the accurately calculated `due` date (and optional opening time/URL), and changing the entity's date updates the `due` date of any linked `pending` task.
- [x] Updating a linked Lodging or Transit to `booked` automatically marks its linked booking reminder `done` (and `cancelled` marks it `skipped`).
- [x] Regenerating the Trip's Order Form lists does not delete or overwrite itinerary-linked booking tasks.

## Open Questions

- None currently.
