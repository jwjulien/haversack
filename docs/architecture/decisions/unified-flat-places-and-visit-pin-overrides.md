---
created_by: jared
created_on: "2026-12-21T21:30:00-05:00"
decision_status: accepted
id: 9c4e7b2a-51d0-4f83-a6c9-3d1e8b4f2057
modified_by: jared
modified_on: "2026-12-21T21:30:00-05:00"
related_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
related_features:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
supersedes:
  - aca14074-7f6b-41b5-a161-e628ebb0895c
title: Unified Flat Places and Visit Pin Overrides
---

# Unified Flat Places and Visit Pin Overrides

## Context

Real-world trip planning exposed significant conceptual and UI friction in the original two-level **Destination → Spot** model:
1. Users planning trips to a region (e.g., `Florida Keys` or `Edinburgh`) want to add attractions, activities, tours, or campgrounds (`Theater of the Sea`, `Eat & Walk Tour`, `Burt Lake State Park`) in **one click**, without first creating or linking a parent Destination and then entering a second "Add Spots" flow.
2. Not every destination has child spots, and forcing every stop to live under a parent Destination creates artificial hierarchy and confusion.
3. For campground-style trips where a specific campsite pin is useful, the pin is inherently **visit- or stay-specific** rather than requiring a separate child Spot table.

## Decision

1. **Flatten `Spot` into `Destination` (labeled *Places* in the UI):** Enrich the `destinations` collection with all point-of-interest fields (`category` including `area`, `stance`, `tags: string[]`, `recommended_by`, `url`, `address`, `estimated_cost`, `attributes`, and booking lead-time defaults) and retire the separate `spots` collection.
2. **Use `Visit` (and `Lodging`) as the single Trip ↔ Place link:** Retire `trips.destinations` so every Place attached to a Trip—whether a broad area on an `idea` Trip or a specific tour/attraction—is a `Visit` referencing `destination` directly.
3. **Add optional overriding coordinates (`latitude`, `longitude`, `radius_m`) to `Visit`:** When set on a Visit (e.g., to pin a specific campsite within a state park or a tour meeting point), maps, routes, climate, and EXIF photo auto-linking use the Visit's tighter pin; when unset, they inherit the parent `Destination`'s coordinates and radius.
4. **Use optional flat `tags` for lightweight grouping:** Places carry an optional `tags: string[]` array (e.g., `["Scotland", "Edinburgh"]` or `["Florida Keys"]`) for library filtering without introducing a parent/child tree.

## Consequences

- **Positive:** One unambiguous mental model ("Places" in the library, "Visits" on a Trip) with true 1-click search, create, and add.
- **Positive:** Campsite-level pins live naturally on `Visit` (and stay-level attributes on `Lodging`), while evergreen place memory lives on `Destination`.
- **Positive:** Cleaner legacy data migration (flattening attractions directly into `destinations`) and uniform foundation for future nearby-place discovery.
- **Negative:** Requires a one-time PocketBase migration (`1764870019_flatten_spots_into_destinations.js`) to migrate existing `spots` into `destinations` and re-link `visits` and `lodgings`.
