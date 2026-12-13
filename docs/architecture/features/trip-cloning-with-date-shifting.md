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
modified_on: "2026-12-13T14:18:00-05:00"
priority: medium
status: draft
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

Allows users to clone an existing or completed **Trip** (such as an annual summer camping trip or recurring family beach week) to a new start date—automatically shifting all **Lodging**, **Transit**, **Visit**, and **Punch List** dates by the exact day delta while preserving destinations, candidate spots, order-form answers, and budget structure, and cleanly resetting statuses, packing completion states, confirmation numbers, and historical logs.

## User Flow

1. From any Trip's menu (or the Trips list), the user clicks **Clone Trip**.
2. A lightweight modal prompts for:
   - **New Trip Name** (pre-filled with smart year increment if the original name starts/ends with a year, e.g. `2026 Burt Lake Camping` → `2027 Burt Lake Camping`).
   - **New Start Date** (optional—leaving it blank creates an undated `idea` clone with dates cleared; setting a date computes `deltaDays = newStart - oldStart`).
   - **What to Include** toggles (all sensible defaults checked):
     - Destinations & Visits (optionally filtering out Visits with `verdict = "skip_next_time"`).
     - Lodging stays (dates shifted, `status` reset to `planned`, `confirmation_number` cleared).
     - Transit legs (dates shifted, `status` reset to `planned`, `reference_number` cleared).
     - Order Form answers (pre-filled from the source Trip so the user can review/tweak inputs before re-running the current catalog & rules to generate fresh Packing & Punch Lists).
     - Budget Category planned target amounts (checked by default; actual expenses and receipts are *never* cloned).
3. User clicks **Create Clone** (optionally stepping straight into the pre-filled **Order Form** to review answers and click **Generate Lists**) and lands in the new Trip (`status = "planning"` if dated, or `"idea"` if undated).

## Behavior

- **Pure date-shift math:** Given `deltaDays = diffDays(newStart, oldStart)`:
  - `trip.end` shifts by `deltaDays`.
  - Every cloned `Lodging` shifts `check_in` and `check_out` by `deltaDays`, resets `status = "planned"`, and clears `confirmation_number`.
  - Every cloned `Transit` shifts `departure_date` and `arrival_date` by `deltaDays`, resets `status = "planned"`, clears `reference_number`, and remaps `from_lodging` / `to_lodging` to the newly cloned Lodging IDs.
  - Every cloned `Visit` shifts `date` by `deltaDays` (preserving `null` for unscheduled Visits), resets `status = "planned"`, clears `verdict`, and optionally omits Visits marked `skip_next_time` on the source Trip.
- **Clean slate for historical records:** Actual **Expenses** (and receipts), **Journal Entries**, **Photos**, and **Trip Documents** (old boarding passes/confirmations) are intentionally **not** copied into the new Trip.
- **Lists handling (re-run current rules):** Copies `trip.answers` (and optional `setup` override) as pre-filled defaults and offers the user an opportunity to review/adjust Order Form inputs before running the current catalog & rules engine to generate fresh **Trip Entries**—picking up any template improvements made since the source Trip and calculating all Punch List due dates cleanly from the new Trip dates.
- **Budget targets:** When **Copy Budget Targets** is enabled, clones the Trip's Budget Category planned amounts (`planned_amount`) while leaving actual expenses empty.
- **Source trip untouched:** Cloning never modifies the historical source Trip.

## Acceptance Criteria

- [ ] Users can clone any Trip with a new name and optional new start date from the Trip menu.
- [ ] When a new start date is provided, `trip.end`, Lodging `check_in`/`check_out`, Transit `departure_date`/`arrival_date`, and scheduled Visit `date` all shift accurately by `deltaDays`.
- [ ] Cloned Lodging and Transit records reset `status` to `planned`, clear old confirmation/reference numbers, and remap `from_lodging`/`to_lodging` links to the new Lodging records.
- [ ] Cloned Visits reset `status` to `planned` and clear `verdict`; users can opt to automatically exclude Visits with `verdict = "skip_next_time"`.
- [ ] Order Form answers are pre-filled from the source Trip for user review before generating fresh Packing & Punch Lists against the current catalog/rules (with due dates computed from the new Trip dates).
- [ ] Users can opt to copy Budget Category planned amounts into the cloned Trip without copying any actual expenses or receipts.
- [ ] Historical Journal Entries, Photos, Trip Documents, and actual Expenses are not copied into the cloned Trip, and the source Trip remains completely unchanged.

## Open Questions

- None currently.
