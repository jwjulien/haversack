---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
depends_on:
  - 0864ca7c-5e46-47f1-b37e-2dbc3ae22f62
  - 9b2b4244-ac61-404e-85c1-959704b3b893
  - dee79ef7-5190-4a78-9209-7112429da041
horizon: next
id: 47655ce9-0b53-45cc-9852-68fc1de9e94b
modified_by: jared
modified_on: "2026-12-13T21:27:00-05:00"
priority: medium
status: completed
title: EXIF Photo Auto-Linking and Location Picker
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

# EXIF Photo Auto-Linking and Location Picker

## Overview

Parses photo **EXIF GPS coordinates and timestamps** entirely client-side (via `exifr`) before upload resizing—even offline—stores exact `latitude`, `longitude`, and `taken_at` on Photo records, matches geotagged photos against **Destination & Spot Geo-Zones** (`radius_m`) to suggest Visit/Spot/Lodging links (or one-tap impromptu Spot creation), and provides an interactive **Photo Location Picker** so users can always verify or override a photo's exact pin on the **Photo Map**.

## User Flow

1. User selects one or more photos to upload on a Trip (from **Today Mode**, **Daily Recap**, **Journal**, **Visit**, or **Gallery**).
2. Before client-side image resizing strips EXIF metadata, Haversack reads each photo's `DateTimeOriginal` (`taken_at`) and GPS `(latitude, longitude)` in the browser (works 100% offline).
3. For each geotagged photo, Haversack checks containment against the Trip's mapped **Visits**, **Lodging** stays, and linked Destination **Spots** using their **Geo-Zone** `radius_m` (or category default).
4. Matching photos show a pre-selected suggestion chip (e.g., `Matched: Ardbeg Distillery · Sep 23, 2:14 PM`) that the user can accept in one tap or override.
5. If a geotagged photo falls outside every existing Spot zone on the Trip, Haversack offers a one-tap **+ Create Impromptu Spot Here** action prefilled with the photo's GPS coordinates and date/time.
6. On any uploaded or pending photo, the user can open the **Photo Location Picker** (interactive pin-drop map, defaulting to EXIF GPS → attached Spot → parent Destination) to set or refine the photo's exact coordinates.

## Behavior

- **Persist exact photo metadata:** Adds optional `latitude`, `longitude`, and `taken_at` fields to the `photos` collection in PocketBase (and the offline Outbox payload).
- **Photo Map coordinate priority:** The global **Photo Map** resolves each photo's pin in order: `photo.latitude/longitude` (from EXIF or manual Location Picker override) → attached `Visit`'s `Spot` coordinates → parent `Destination` coordinates.
- **Extract before resize:** Client-side photo preparation (`preparePhotoForUpload`) extracts EXIF `taken_at`, `latitude`, and `longitude` *prior* to canvas resizing, while keeping uploaded resized images compact and stripping raw EXIF blobs.
- **Deterministic offline matching:** Geo-Zone matching runs purely client-side against cached Trip Visits, Lodging, and linked Destination Spots—requiring zero network calls.

## Acceptance Criteria

- [x] Selecting photos extracts `DateTimeOriginal` and GPS `(latitude, longitude)` client-side via `exifr` before canvas resizing, both online and offline.
- [x] Extracted `latitude`, `longitude`, and `taken_at` persist on PocketBase `photos` records (and through the offline Outbox) and drive exact pin placement on the global **Photo Map** (falling back to Spot/Destination when unset).
- [x] Geotagged photos falling inside a Spot/Destination Geo-Zone (`radius_m`) propose an accurate one-tap link before upload, preferring the most specific matching Spot zone.
- [x] Geotagged photos outside existing Spot zones offer a one-tap **Create Impromptu Spot** flow prefilled with coordinates and timestamp.
- [x] Users can open an interactive **Photo Location Picker** on any photo (defaulting to EXIF GPS, then attached Spot/Destination) to set or override its exact coordinates.

## Open Questions

- None currently.
