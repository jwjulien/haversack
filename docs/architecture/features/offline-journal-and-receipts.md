---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 4180fc5c-5902-4942-b72f-06ea43c4cc26
  - 81997e3c-6317-4b0e-afd9-1ea29619d287
  - e3376d51-0574-46c2-a89d-24dce8e08176
horizon: future
id: 9b2b4244-ac61-404e-85c1-959704b3b893
modified_by: jared
modified_on: "2026-12-04T17:44:00-05:00"
priority: low
status: draft
title: Offline Journal and Receipts
uses_concepts:
  - 4f4bea87-4769-4f71-8fd5-ce5e76da3a55
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - b1bcf719-b548-4fa5-89cc-66eb86e7e3ad
---

# Offline Journal and Receipts

## Overview

Adds offline capture and background sync specifically for **on-the-road** workflows—writing journal entries and snapping receipt photos while at campgrounds, on cruises, or traveling internationally without reliable cellular service.

## User Flow

1. While offline on a trip, the user opens Haversack, writes a journal entry, or snaps a photo of a receipt.
2. The entry and image blob are stored locally in IndexedDB and marked **Pending Sync**.
3. Once connectivity returns, Haversack uploads queued journal entries and receipt files to PocketBase and clears the local queue.

## Behavior

- Scoped to append-mostly data (journal entries, expense/receipt uploads, and read-only cached views of the active trip) to avoid complex multi-user conflict resolution.
- Clearly displays sync status and pending upload count in the UI.
- Intentionally deferred past V1, because pre-trip planning and post-trip review happen at home with reliable connectivity.

## Acceptance Criteria

- [ ] Journal entries and receipt photos created while offline persist across app restarts in IndexedDB.
- [ ] Queued items upload automatically when connectivity is restored without duplicating records.
- [ ] Sync failures surface clearly with a manual retry button.

## Open Questions

- Whether to also cache the active trip's packing list read-only for quick reference while on the road.
