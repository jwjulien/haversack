---
created_by: jared
created_on: "2026-12-04T16:51:00-05:00"
depends_on:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
  - dee79ef7-5190-4a78-9209-7112429da041
horizon: next
id: e3376d51-0574-46c2-a89d-24dce8e08176
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: medium
status: completed
title: Trip Journal and Timeline
uses_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b1bcf719-b548-4fa5-89cc-66eb86e7e3ad
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
---

# Trip Journal and Timeline

## Overview

Renders a unified, chronological **Timeline / Story** view of a Trip—stitching together `Trip.notes`, day-by-day **Visits** (with their notes, verdicts, and photos), and lightweight **Journal Entries** (with optional times and photos) into one cohesive, readable travelogue without duplicating stop notes.

## User Flow

1. User opens a Trip's **Journal** tab.
2. At the top, `Trip.notes` displays the overall trip overview or wrap-up.
3. Scrolling down walks chronologically day by day (`Day 1 – Sep 19`, `Day 2 – Sep 20`, …), interleaving each day's **Visits** and **Journal Entries** in chronological order (`time`, then `sort_order`) with inline photo thumbnails.
4. On any day, the user can click **+ Add Note** to slot a new **Journal Entry** (date, optional time, optional headline, Markdown body, optional photos) right into the timeline, or edit any Visit's notes inline.

## Behavior

- Multi-night **Lodging** stays show as check-in cards on their arrival day and subtle "Staying at…" banners on subsequent nights they span, while **Transit** legs render inline chronologically alongside Visits and Journal Entries.
- Multiple Journal Entries on the same day stay cleanly separated and ordered by `time` / `sort_order`.
- Zero obligation to create Journal Entries on days where `Visit.notes` already tell the whole story.
- Both trip members can contribute Journal Entries, with subtle author attribution.

## Acceptance Criteria

- [ ] Trip Journal tab renders `Trip.notes` followed by a chronological day-by-day timeline interleaving Visits and Journal Entries.
- [ ] Users can create multiple Journal Entries on the same day with optional `time` and `title`, and they slot in chronological order alongside Visits.
- [ ] Photos attached to either Visits or Journal Entries render inline in the timeline with fullscreen lightbox preview.
- [ ] Editing a Visit's notes from the Journal view updates the underlying Visit directly (single source of truth).

## Open Questions

- Should the Journal view eventually offer a "Print / Export to Markdown" button for archiving a completed vacation?
