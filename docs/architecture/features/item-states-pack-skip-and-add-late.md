---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - cff31c8c-fc38-4c1c-9d58-a9402fb5bad1
horizon: core
id: a81ac7f0-d580-435e-8888-c4c02b3bc455
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: completed
title: Item States Pack Skip and Add Late
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
---

# Item States Pack Skip and Add Late

## Overview

Gives users full lifecycle control over each `Trip Entry`: checking items off as packed/done, explicitly marking items as **skipped** (with an optional reason so you remember you intentionally left it behind), and adding forgotten items mid-packing or mid-trip so they can later be fed back into templates.

## User Flow

1. **Pack / Done:** Tap an item's checkbox to toggle between `pending` and `done`.
2. **Skip:** Open an item's action menu (or long-press/swipe on mobile) and choose **Skip**, optionally entering a short reason (e.g. `"Forecast is dry"`, `"Renting kayaks there"`).
3. **Unskip:** Tap **Restore** on a skipped item to return it to `pending`.
4. **Add Late:** Tap **+ Add Item**, pick an existing catalog item or type a new freeform name, optionally set quantity and location, and save. The entry is flagged `added_late = true` and `sources = ["Added late"]`.

## Behavior

- Every state transition records `updated_by` with the current user's ID.
- Skipped entries display with a distinct muted/strikethrough style and their `skip_reason` badge when shown.
- Adding a forgotten item during a trip can optionally prompt *"Also add to a template module?"* or defer that decision to the Post-Trip Review screen.

## Acceptance Criteria

- [ ] Tapping an entry toggles `pending` ↔ `done` and updates `updated_by`.
- [ ] Marking an entry `skipped` stores an optional `skip_reason` and keeps the entry inspectable in the trip record.
- [ ] Adding an item after generation sets `added_late = true`, supports both catalog items and ad-hoc names, and appears immediately in all packing views.

## Open Questions

- Should quantity adjustments on an individual trip entry (e.g. packing 3 instead of 2) be editable inline from the list?
