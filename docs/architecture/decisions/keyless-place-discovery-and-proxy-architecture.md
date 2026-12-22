---
created_by: jared
created_on: '2026-12-22T14:40:00Z'
decision_status: accepted
id: e2c6a108-94b7-4d2e-a371-5f8b2c9e6124
modified_by: jared
modified_on: '2026-12-22T14:40:00Z'
related_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
related_features:
  - 4b8e2f19-7a31-4c8d-9e52-1a6d8c3f7041
  - 7d3a9c54-2e18-4f6b-b814-9e2c5a1d8073
title: Keyless Place Discovery and Proxy Architecture
---

## Context

Haversack is a self-hosted, single-household/small-group travel planner whose users should not need to provision paid billing accounts or rotate commercial API keys (such as Google Places, Foursquare, or Mapbox) just to browse interesting places on a map, look up coordinates/details for a place they want to add, or find nearby stops around a trip's lodging base.

At the same time, browser-direct calls to public community APIs (OpenStreetMap Nominatim/Overpass, Wikipedia/Wikivoyage) can hit CORS restrictions, inconsistent `User-Agent` enforcement, or rate limits if triggered too aggressively during map panning.

## Decision

1. **Standardize on free, keyless public data sources** combined into a normalized `DiscoveredPlace` shape:
   - **Wikipedia GeoSearch + REST Summary API** (`en.wikipedia.org`): Primary source for the **Notable & Novel** lens (high signal-to-noise landmarks, natural wonders, historic sites, thumbnails, and concise 1-paragraph summaries).
   - **OpenStreetMap Overpass API + Nominatim** (`overpass-api.de`, `nominatim.openstreetmap.org`): Primary source for **Outdoors & Parks**, **Food, Drink & Culture**, and name-based lookup/geocoding, with curated tag allowlists to suppress commercial noise (e.g., gas stations, chain strip-mall amenities) and optional boosting for POIs carrying `website` or `wikipedia`/`wikidata` tags.
   - **Wikivoyage MediaWiki API** (`en.wikivoyage.org`, Phase 2): Curated regional travel guides (**See / Do / Eat / Drink / Sleep**) for broad region exploration.
   - **Corridor Waypoint Sampling** (Phase 2): Sample points along consecutive trip stop segments (with optional keyless OSRM routing) to support **Along the Route** discovery without huge bounding-box queries.

2. **Proxy all external discovery calls through PocketBase hooks (`server/pb_hooks/main.pb.js`):**
   - Expose authenticated endpoints:
     - `GET /api/haversack/discover/nearby?lat=&lng=&radius_m=&lens=`
     - `GET /api/haversack/discover/search?q=&lat=&lng=`
     - `GET /api/haversack/discover/region?q=` (Phase 2)
   - PocketBase sends a proper identifying `User-Agent` header (`HaversackTravelPlanner/1.0`), enforces reasonable request timeouts, merges/normalizes provider responses into a single typed JSON schema, and applies short-lived in-memory TTL caching (keyed by rounded coordinates + radius + lens) to be a polite citizen to community APIs.
   - Client map browsing uses an explicit **"Search this area"** trigger (never querying on every drag event) and debounced name lookup (~400 ms).

3. **Keep discovery results ephemeral; persist only user-chosen Places:**
   - Discovery candidates are not stored in PocketBase unless the user explicitly clicks **Save to Places**, **Bookmark for Later**, or **+ Add to Trip**, at which point they become normal `destinations` (and optional `visits`) records.
   - Deduplication against the household's saved Places library and Visit history runs client-side in pure engine functions (`src/engine/discovery.ts`) so it is fast, deterministic, and unit-testable.

4. **Layer AI / MCP as an optional enhancement (Phase 3):**
   - Grounded coordinates and facts come from the keyless providers above; when Gemini AI or MCP is configured, it can optionally rank candidates or suggest itineraries based on the household's past `repeat` / `skip_next_time` Visit verdicts without ever being a prerequisite for discovery.

## Consequences

- **Zero setup friction:** Every Haversack deployment gets map discovery, supplemental Add Place lookup, and Trip Nearby suggestions out of the box with no API keys or billing accounts.
- **High signal-to-noise:** Pairing Wikipedia (notability) with curated OSM tag lenses (practical outdoors/food/culture) avoids the clutter of raw POI dumps.
- **No schema bloat:** Zero new PocketBase collections are required for Phase 1–2 discovery; everything saves cleanly into the existing flat `destinations` and `visits` collections.
- **Trade-offs:** Public Overpass instances can occasionally be slow or rate-limited under heavy global traffic; the PocketBase proxy should support graceful partial results (e.g., returning Wikipedia results even if Overpass times out, with a subtle notice) and allow configuring an alternate Overpass mirror URL via environment variable if desired.

## Alternatives Considered

- **Google Places / Mapbox / Foursquare APIs:** Richer commercial restaurant reviews and photos, but require API keys, billing cards, and restrictive caching/terms-of-service rules that conflict with Haversack's self-hosted, keyless ethos.
- **Browser-direct fetches without PocketBase proxy:** Simpler initially, but cannot set compliant `User-Agent` headers for Nominatim/Overpass, cannot share short-lived response caching across requests, and is more fragile to CORS changes.
- **Pre-loading a local OSM/GeoNames database:** Eliminates runtime network dependency, but adds gigabytes of storage and maintenance overhead disproportionate to a personal travel app.
