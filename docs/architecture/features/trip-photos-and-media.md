---
created_by: jared
created_on: "2026-12-04T16:38:00-05:00"
depends_on:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
horizon: next
id: dee79ef7-5190-4a78-9209-7112429da041
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: medium
status: completed
title: Trip Photos and Media
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b1bcf719-b548-4fa5-89cc-66eb86e7e3ad
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

# Trip Photos and Media

## Overview

Allows users to attach photos (with optional captions) to **Visits**, **Journal Entries**, and **Trips**, stored privately in PocketBase's file storage (`pb_data`), and browse them both inline (on each Visit, Journal Entry, Trip, Spot, and Destination) and in a top-level **Gallery** (`/gallery`) with **By Trip**, **By Date**, and **Photo Map** views.

## User Flow

1. Inside a Visit or Trip, the user uploads one or more photos from desktop or Android and optionally adds a caption.
2. PocketBase generates resized thumbnails on the fly so galleries load quickly on mobile.
3. Opening a Spot or Destination shows a combined photo strip from all Visits to that place—helpful for remembering what a campsite, beach, or view actually looked like.
4. Opening the top-level **Gallery** (`/gallery`) lets the user browse all trip photos **By Trip**, **By Date** (Month/Year), or on an interactive **Photo Map** (deriving photo coordinates from the attached Spot or Destination), with search, Year filtering, and a context-rich fullscreen lightbox.

## Behavior

- All photo files are protected behind PocketBase authentication (using signed file tokens), keeping trip photos strictly private.
- Photos uploaded to a Visit appear on that Visit, on its parent Trip's gallery, on the associated Spot's history, and in the global Gallery (`/gallery`).
- The global Photo Map resolves each photo's coordinates from its attached Visit's Spot (falling back to the Spot's parent Destination, or to the Trip's sole Destination for trip-level photos) and clusters locations with thumbnail markers.
- Deleting a Visit or photo cleans up the underlying file in PocketBase storage.

## Acceptance Criteria

- [ ] Users can upload, caption, view fullscreen, and delete photos on Trips and Visits.
- [ ] Unauthenticated requests to photo URLs are rejected.
- [ ] Thumbnails are used in gallery grids to keep mobile bandwidth low.
- [ ] Opening a Spot displays photos attached to its historical Visits.
- [ ] Global Gallery (`/gallery`) lets users browse all photos by Trip, by Date, and on a clustered Photo Map with clickable context links in the lightbox.

## Open Questions

- Should we set a client-side max upload resize (e.g. 2048px) to keep `pb_data` backups compact while retaining high visual quality?
