---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 4180fc5c-5902-4942-b72f-06ea43c4cc26
  - 81997e3c-6317-4b0e-afd9-1ea29619d287
  - e3376d51-0574-46c2-a89d-24dce8e08176
horizon: now
id: 9b2b4244-ac61-404e-85c1-959704b3b893
modified_by: jared
modified_on: "2026-12-12T14:32:00-05:00"
priority: high
status: in_progress
title: Offline Journal and Receipts
uses_concepts:
  - 4f4bea87-4769-4f71-8fd5-ce5e76da3a55
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - b1bcf719-b548-4fa5-89cc-66eb86e7e3ad
---

# Offline Journal and Receipts

## Overview

Adds opt-in, per-trip **Offline Mode**—allowing travelers to download selected trips (including transport/lodging details, itinerary, linked destinations & spots, photo thumbnails, and surrounding map tiles) into IndexedDB and Cache Storage before going off-grid, and to capture **on-the-road** updates (journal entries, photos, visit notes/status, and expenses/receipts) for deferred sync when connectivity returns.

## User Flow

1. Before leaving, the user opens a Trip and toggles **Save Offline** (choosing whether to include photo thumbnails and bounded offline map tiles at zoom `10–14` or `10–15`).
2. Haversack downloads a self-contained **Offline Trip Pack** into IndexedDB (Trip, Lodging, Transit, Visits, Journal, Budget/Expenses, read-only Packing/Punch Lists, linked Destinations & all their Spots, and photo thumbnails) plus politely throttled OSM map tiles around the trip's coordinates into Cache Storage.
3. While offline (at campgrounds, on cruises, in transit, or traveling internationally), the user browses cached trips, lodging/transit details, destinations/spots, and offline maps; writes journal entries; snaps and attaches photos; updates visit status/verdict/notes; or logs expenses with receipt photos.
4. Captured entries and resized image blobs are stored locally in IndexedDB's **Outbox** and appear immediately in the trip UI with a **Pending Sync** badge.
5. Once connectivity returns (or when the user taps **Sync Now**), Haversack uploads queued items sequentially to PocketBase, clears the local outbox, and refreshes the cached trip snapshot.

## Behavior

- **Per-trip opt-in storage:** Only explicitly selected trips are downloaded, minimizing device storage. Each offline trip displays its approximate cached size with **Refresh** and **Remove offline copy** controls.
- **Scoped offline writes (append-only + visit notes):** Offline capture supports creating Journal Entries, uploading Photos (pre-resized via `preparePhotoForUpload`), updating Visit status/verdict/notes (coalesced per visit), and creating Expenses with receipt photos. Packing and punch list checkoffs, catalog/rule edits, and trip structure edits remain online-only to avoid multi-user conflict resolution.
- **Offline maps:** Bounded multi-cluster bounding boxes around trip pins (zoom `10–14`, optional zoom `15`, capped and politely throttled) plus passive caching of tiles viewed online, served transparently through an offline-aware Leaflet tile layer.
- **Offline-safe auth:** If the PocketBase JWT expires while off-grid, cached offline trips remain readable and capturable; on reconnect, the sync banner prompts the user to sign back in before draining the outbox.
- **Trip Documents offline:** Trip Document PDFs and images (boarding passes, reservations, park maps) are cached in `media_blobs` (`kind: 'document'`) alongside the Offline Trip Pack so they open without cell service.
- Clearly displays offline status, pending upload count, and sync failures with manual retry in the global status banner.

## Acceptance Criteria

- [ ] Users can save selected trips for offline use (with progress, cancel, approximate storage size, refresh, and remove controls) without caching unselected trips.
- [ ] While offline, saved trips—including Lodging, Transit, Visits, Journal, Budget, read-only Lists, linked Destinations & Spots, and cached photo thumbnails—open cleanly across app restarts.
- [ ] Bounded OSM map tiles around trip pins download politely and render offline on Trip and Destination maps, alongside passively cached online tiles.
- [ ] Journal entries, photos, visit note/status updates, and expenses/receipts created while offline persist across app restarts in IndexedDB and display a **Pending Sync** badge.
- [ ] Queued items upload automatically when connectivity is restored (or via manual **Sync Now**) without duplicating records, linking offline photos to newly created offline journal entries.
- [ ] Sync failures surface clearly with a manual retry button.

## Open Questions

- When `Trip Documents and Reservations` is implemented, include PDF/image document blobs automatically in the Offline Trip Pack.
