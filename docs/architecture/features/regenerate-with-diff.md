---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 80282248-ce3d-4276-ba35-14092e9ba398
horizon: core
id: 204009d7-8e12-451d-bfc1-e8df3ccd0dc9
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: completed
title: Regenerate with Diff
uses_concepts:
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - da01d8f4-da35-4be1-a1d0-1920a4fe12a4
---

# Regenerate with Diff

## Overview

Allows a user to reopen a trip's Order Form (or pull in updated rules/templates), preview exactly what would be added, updated, or removed, and apply those changes safely without losing packing progress.

## User Flow

1. User edits a trip's dates, members, or order-form answers (for example, changing `dog` from `travel` to `boarding`) and clicks **Regenerate**.
2. A diff dialog lists:
   - **To add:** newly matched items and tasks.
   - **To update:** pending items whose quantity, location path, or due date changed.
   - **To remove:** currently `pending` items that no longer match any rule.
   - **Preserved:** `done`, `skipped`, and `added_late` entries that are intentionally left untouched.
3. User can check or uncheck individual additions, updates, or removals inside the diff preview, then confirms to apply the selected changes (or cancels to leave the list unchanged).

## Behavior

- Never deletes an entry whose state is `done` or `skipped`, or whose `added_late` flag is `true`.
- If a previously `skipped` or `done` item still matches, its state and notes are preserved.
- Quantity or due-date updates apply to `pending` entries only (with an informational note if a `done` item's expected quantity increased).

## Acceptance Criteria

- [ ] Changing an order-form answer and regenerating adds new entries and removes obsolete `pending` entries.
- [ ] `done`, `skipped`, and `added_late` entries are never removed by regeneration.
- [ ] The diff preview accurately matches the mutations applied upon confirmation.

## Open Questions

- Should users be able to uncheck individual removals/additions inside the diff dialog before confirming?
