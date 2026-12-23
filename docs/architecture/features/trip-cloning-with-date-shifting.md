---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
depends_on:
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
  - 3e157d9a-786f-4fcc-86a3-35afb825ee97
  - 80282248-ce3d-4276-ba35-14092e9ba398
horizon: next
id: 2eb581c2-0bb7-4623-b530-f9bae3c60e82
modified_by: jared
modified_on: "2026-12-22T18:35:00-05:00"
priority: medium
status: implemented
title: Trip Cloning with Date Shifting
uses_concepts:
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
---

# Trip Cloning with Date Shifting

## Overview

Allows users to clone an existing or completed **Trip** (such as an annual summer camping trip or recurring family beach week) to a new start date—automatically shifting all **Lodging**, **Transit**, **Visit**, and **Punch List** dates by the exact day delta while preserving places/visits, route sketch waypoints, order-form answers, and budget category allowances, and cleanly resetting statuses, packing completion states, confirmation numbers, booking-reminder dismissals, and historical logs.

## User Flow

1. From any Trip's menu (or the Trips list), the user clicks **Clone Trip**.
2. A lightweight modal prompts for:
   - **New Trip Name** (pre-filled with smart year increment if the original name starts/ends with a year, e.g. `2026 Burt Lake Camping` → `2027 Burt Lake Camping`).
   - **New Start Date** (optional—leaving it blank creates an undated `idea` clone with dates cleared; setting a date computes `deltaDays = newStart - oldStart`).
   - **What to Include** toggles (all sensible defaults checked):
     - Destinations & Visits (optionally filtering out Visits with `verdict = "skip_next_time"`).
     - Lodging stays (dates shifted, `status` reset to `planned`, `confirmation_number` cleared; disabled when creating an undated `idea` clone because Lodging stays require dates).
     - Transit legs (dates shifted or cleared when undated, `status` reset to `planned`, `reference_number` cleared).
     - Route sketch waypoints (shown when the source Trip has waypoints).
     - Order Form answers (pre-filled from the source Trip's active household config so the user can review/tweak inputs before re-running the current catalog & rules to generate fresh Packing & Punch Lists).
     - Budget Category planned target allowances (`allowance_mode` / `allowance_amount`, checked by default; actual expenses and receipts are *never* cloned).
3. User clicks **Create Clone** (or **Clone & Open Order Form** to step straight into the pre-filled **Order Form** to review answers and click **Generate Lists**) and lands in the new Trip (`status = "planning"` if dated, or `"idea"` if undated).

## Behavior

- **Pure date-shift math:** Given `deltaDays = diffDays(newStart, oldStart)`:
  - `trip.end` shifts by `deltaDays`.
  - Every cloned `Lodging` shifts `check_in`, `check_out`, and any explicit `book_by` override by `deltaDays`, resets `status = "planned"` and `booking_reminder_dismissed = false`, and clears `confirmation_number`. (When `newStart` is blank, dated Lodging stays are omitted.)
  - Every cloned `Transit` shifts `departure_date`, `arrival_date`, and `book_by` by `deltaDays` (or clears them when undated), resets `status = "planned"` and `booking_reminder_dismissed = false`, clears `reference_number`, and remaps `from_lodging` / `to_lodging` to the newly cloned Lodging IDs.
  - Every cloned `Visit` shifts `date` and `book_by` by `deltaDays` (preserving `null` for unscheduled Visits, or clearing when undated), resets `status = "planned"` and `booking_reminder_dismissed = false`, clears `verdict`, preserves optional visit coordinate overrides and booking lead config, and optionally omits Visits marked `skip_next_time` on the source Trip.
- **Clean slate for historical records:** Actual **Expenses** (and receipts), **Journal Entries**, **Photos**, **Visit Votes**, and **Trip Documents** (old boarding passes/confirmations) are intentionally **not** copied into the new Trip.
- **Lists handling (re-run current rules):** Copies `trip.answers` (and optional `setup` override) from the active household's Order Form config as pre-filled defaults and offers the user an opportunity to review/adjust Order Form inputs before running the current catalog & rules engine to generate fresh **Trip Entries**—picking up any template improvements made since the source Trip and calculating all Punch List due dates cleanly from the new Trip dates.
- **Budget targets:** When **Budget category targets** is enabled, clones each Budget Category's `name`, `allowance_mode`, `allowance_amount`, and `sort_order` while leaving actual expenses empty.
- **Source trip untouched:** Cloning never modifies the historical source Trip.

## Acceptance Criteria

- [x] Users can clone any Trip with a new name and optional new start date from the Trip menu or Trips list.
- [x] When a new start date is provided, `trip.end`, Lodging `check_in`/`check_out`, Transit `departure_date`/`arrival_date`, and scheduled Visit `date` all shift accurately by `deltaDays`.
- [x] Cloned Lodging and Transit records reset `status` to `planned`, clear old confirmation/reference numbers, and remap `from_lodging`/`to_lodging` links to the new Lodging records.
- [x] Cloned Visits reset `status` to `planned` and clear `verdict`; users can opt to automatically exclude Visits with `verdict = "skip_next_time"`.
- [x] Order Form answers are pre-filled from the source Trip for user review before generating fresh Packing & Punch Lists against the current catalog/rules (with due dates computed from the new Trip dates).
- [x] Users can opt to copy Budget Category planned amounts into the cloned Trip without copying any actual expenses or receipts.
- [x] Historical Journal Entries, Photos, Trip Documents, and actual Expenses are not copied into the cloned Trip, and the source Trip remains completely unchanged.

## Open Questions

- None currently.
