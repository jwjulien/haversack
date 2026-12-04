---
created_by: jared
created_on: "2026-12-04T16:38:00-05:00"
depends_on:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
  - dee79ef7-5190-4a78-9209-7112429da041
horizon: next
id: b63cdbb5-39c7-48d3-acde-6b9e9db5293e
modified_by: jared
modified_on: "2026-12-04T16:38:00-05:00"
priority: low
status: draft
title: Legacy Places Import
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

# Legacy Places Import

## Overview

Provides a one-time migration script/tool to import 15+ years of historical trips, rustic campsites, coordinates, journal notes, activities, and photos from the legacy `Places` SQL database (`places.exsystems.net`) into Haversack's `Destination`, `Spot`, `Trip`, `Visit`, and photo collections.

## User Flow

1. Operator runs the import script against a `Places` SQL dump (or SQLite copy) and its `data/uploads/photos/` directory in **dry-run** mode.
2. The script produces a mapping report showing how legacy `places`, `visits`, `activities`, `trips`, and `images` will map into Haversack `Destinations`, `Spots` (including extracted campsite key-value `attributes` where present), `Trips`, `Visits`, and photo attachments.
3. Operator reviews and adjusts an editable mapping file (e.g. grouping individual Au Sable campsites under one `Au Sable River` Destination rather than creating separate Destinations per site).
4. Operator runs the import in **apply** mode against PocketBase; all imported Trips are marked `done` and private to configured members.

## Behavior

- Preserves original visit dates, stay lengths (`end_date = date + length`), GPS coordinates (`latitude`/`longitude`), Markdown prose, and linked photo files.
- Parses leading `Key: Value` header blocks in legacy campsite notes (e.g. `Site: 64W`, `Hammocks: No`, `Kayaks: ...`) into `Spot.attributes` while keeping the narrative body in `Visit.notes`.
- Idempotent by legacy source ID so re-running does not create duplicate records.
- Distinct from the Markdown packing-list archive, which remains intentionally unimported.

## Acceptance Criteria

- [ ] Dry-run mode parses the legacy `Places` database and outputs a complete mapping preview without writing to PocketBase.
- [ ] Legacy `trips`, `places`, `visits`, `activities`, and `images` import cleanly into `Trips`, `Destinations`, `Spots`, `Visits`, and protected PocketBase photo attachments.
- [ ] Campsite key-value headers can be mapped into `Spot.attributes` without losing any narrative prose.
- [ ] All imported records are private behind PocketBase authentication.

## Open Questions

- None currently; exact mapping rules will be finalized when inspecting the full latest `Places` production dump.
