# Haversack

A self-hosted, offline-first travel companion PWA built with **Vite + SolidJS + TypeScript** and **PocketBase**.

Haversack brings trip planning, smart packing, on-trip execution, budgeting, journaling, photo mapping, and emergency readiness together in a private, household-scoped workspace you own and host yourself.

---

## Features

### Smart Packing & Punch Lists
- **Rules-Driven Generation:** Configurable **Order Form** with conditional rules, dynamic quantity multipliers, and setup-aware storage locations (e.g., truck vs. camper vs. carry-on).
- **Real-Time Checklists & Diffing:** Live multi-user syncing, item states (`pending`, `done`, `skipped`, `added_late`), and **Regenerate with Diff** when trip details change.
- **Post-Trip Review Loop:** Review forgotten or skipped items after returning and promote improvements directly back into your reusable catalog templates.

### Destinations, Spots & Itineraries
- **Places Library & Geo-Zones:** Organize reusable **Destinations** and **Spots** with coordinates, custom **Geo-Zone** radii (`radius_m`), categories, verdicts, and prior visit history.
- **First-Class Logistics:** Track **Lodging** stays (check-in/out windows, site numbers, hookups, confirmation codes), **Transit** legs, and scheduled **Visits** on an interactive **Trip Map**.
- **Confirmation Vault & Documents:** Attach tickets, boarding passes, reservations, and insurance PDFs directly to Trips, Lodging, Transit, or Visits for glanceable access.

### On-Trip Today Mode & Daily Recap
- **Today Mode:** Surfaces a non-blocking **"Jump to Today"** hero card on active trips showing tonight's Base, confirmation codes, a cached 3-day Open-Meteo local forecast, departure/return checklists, today's stops, and a thumb-friendly Quick Capture bar.
- **Daily Recap Prompts:** Zero-pressure slide-over drawer with a multi-day switcher, dismissible catch-up pill for earlier un-recapped days, inline Visit status/verdict/note toggles, optional "Highlight of the day" journal entry, and batch photo drop-in.

### Journal, Photos & EXIF Auto-Linking
- **Chronological Story:** Interleaves Visits, Lodging check-ins, Transit legs, Journal Entries, and private photos into a single day-by-day timeline.
- **Client-Side EXIF Auto-Linking:** Extracts GPS coordinates and `DateTimeOriginal` via `exifr` *before* image resizing (works 100% offline), matches photos against Spot/Lodging Geo-Zones, and offers one-tap **Create Impromptu Spot Here** when outside existing zones.
- **Photo Location Picker & Global Gallery:** Verify or override any photo's exact pin on the map, driving the global **Photo Map** (`photo` pin → `spot` → `destination` fallback).

### Budget & Expense Tracking
- Track planned vs. actual spending by category, handle multi-currency exchange rates, attach receipt photos/PDFs, and promote Lodging/Transit/Visit estimates directly into the trip budget.

### Offline-First PWA & Emergency Vault
- **Offline Trip Packs & Outbox:** Download a Trip's itinerary, map tiles, documents, and Emergency Vault to IndexedDB before going off-grid; log expenses, notes, photos, and Visit updates offline with automatic background sync on reconnect.
- **Emergency & Medical Vault:** Household-private Person & Pet medical cards, automatic nearby hospital/urgent care/vet discovery for mapped Lodging, a top-level **Emergency** button on active trips, and revocable no-login **Caregiver / Boarder Share Links**.

### Multi-User Households & Scoped Sharing
- **Private Households:** Each Household maintains its own private Catalog, Places library, Trips, Emergency Profiles, and Home Base coordinates.
- **Live Scoped Sharing:** Share individual Trips or Destinations across Households or Users with `owner`, `editor`, or `viewer` roles, while keeping Packing & Punch Lists private per Household on joint trips.

### AI Planning Assistant & MCP Server
- Built-in BYOK **AI Planning Assistant** plus a standalone stdio **MCP Server** (`npm run mcp`), both gated behind a human-in-the-loop **Change Sets** review & apply workflow.

---

## Roadmap (Draft Specs)

Remaining planned features tracked in [`docs/architecture/features/`](docs/architecture/features/):
- **Booking Lead-Time & Reservation Reminders** — Calendar-month/day lead-time offsets with reviewable Punch List banners
- **Personal Packing Views & Item Assignment** — Stackable `My Stuff` / `Unassigned` / `Others` filters and default assignees
- **Collaborative Spot Voting** — `Must-Do` / `Nice-to-Have` / `Skip` voting for trip collaborators (including `viewer`s)
- **Historical Climate & Weather Suggestions** — Multi-year Open-Meteo archive lookups for advance packing suggestions
- **Trip Cloning with Date Shifting** — Clone past trips to a new start date with automatic date shifting and rule re-run
- **Base-to-Spot Travel Times & Daily Pacing** — Self-hosted Valhalla routing sidecar and daily driving/pacing guardrails

---

## Tech Stack

- **Frontend:** Vite, SolidJS, TypeScript, Leaflet (`leaflet.markercluster`), `lucide-solid`, `exifr`, `vite-plugin-pwa`
- **Backend:** PocketBase (SQLite, JS migrations & hooks, real-time subscriptions, protected file storage)
- **Testing & Tooling:** Vitest, `tsc --noEmit`, Docker Compose

---

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env

# 3. Start the frontend dev server
npm run dev
```

For running PocketBase locally, applying migrations, Docker deployment, and automated NAS backups, see [`server/README.md`](server/README.md).

### Common Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Vite dev server |
| `npm run typecheck` | Run TypeScript type checks (`tsc --noEmit`) |
| `npm test` | Run Vitest unit test suite |
| `npm run build` | Build production PWA bundle (`dist/`) |
| `npm run mcp` | Start the Haversack stdio MCP server |

---

## Spec-Driven Documentation

This repository follows a documents-first workflow (see [`AGENTS.md`](AGENTS.md)). Specifications live in [`docs/architecture/`](docs/architecture/) and are managed with [Schemor](https://github.com/jwjulien/schemor):

- **`docs/architecture/concepts/`** — Core domain model and vocabulary (`Household`, `Trip`, `Destination`, `Spot`, `Visit`, `Lodging`, `Transit`, `Emergency Profile`, etc.)
- **`docs/architecture/features/`** — Feature specs, user flows, behavior rules, and acceptance criteria
- **`docs/architecture/decisions/`** — Architecture Decision Records (ADRs)

---

## Page Hierarchy

```text
Haversack (/)
├── Trips (/trips)                         — Trip list, Active Trip Hero, Import Travel Doc (AI)
│   └── Trip Detail (/trips/:id)
│       ├── Today Mode (?view=today)       — Active-trip dashboard, forecast, Quick Capture, Daily Recap
│       ├── Itinerary (default tab)
│       │   ├── Overview                   — Interactive Route Map, Multi-Day Mobility, By Home Base / By Day
│       │   ├── Places & Visits            — Scheduled & candidate Spots, verdicts, notes
│       │   ├── Lodging                    — Overnight stays, coverage checks, Import Confirmation (AI)
│       │   ├── Transit                    — Flights, rental cars, ferries, parking, Import Confirmation (AI)
│       │   └── Journal                    — Chronological trip timeline, journal entries, photos
│       ├── Documents                      — Confirmation vault, Emergency Vault, Import Confirmation (AI)
│       ├── Budget                         — Categories, expenses, multi-currency, receipts
│       ├── Lists
│       │   ├── Packing List               — By Location / By Module / A–Z, Mine / Unassigned / Others filters
│       │   ├── Punch List                 — Overdue / Before Departure / After Return / Unscheduled, booking reminders
│       │   └── Order Form                 — Trip answers & Regenerate with Diff
│       └── Review                         — Post-trip review & promote changes to template
│
├── Places (/destinations)                 — Destinations library & interactive map
│   └── Destination Detail (/destinations/:id)
│       ├── Map & Geo-Zone                 — Destination pin, radius, Spot pins
│       └── Spots                          — Reusable spots & prior visit history
│
├── Gallery (/gallery)                     — Global trip photo library
│   ├── By Trip
│   ├── By Date
│   └── Photo Map                          — Interactive map of geo-tagged & linked photos
│
├── Lists (/lists)                         — Reusable packing & task templates
│   ├── Catalog (/lists/catalog)
│   │   ├── Items                          — Pack items, containers, default assignees, per-setup locations
│   │   ├── Tasks                          — Punch-list task templates, due offsets, default assignees
│   │   ├── Locations                      — Nested storage location hierarchy
│   │   └── Setups                         — Travel setups (e.g. Trailer, Tent, Fly)
│   ├── Modules (/lists/modules)           — Reusable bundles of Items & Tasks
│   └── Rules & Order Form (/lists/rules)
│       ├── Rules                          — Conditional rules (module/item inclusion, setup, qty overrides)
│       └── Order Form Questions           — Dynamic trip questionnaire & suggestion rules
│
├── Change Sets (/changes)                 — Review, edit, apply, or discard proposed changes
│   ├── Pending
│   ├── Applied
│   ├── Discarded
│   └── All
│
├── Settings (/settings)
│   ├── Households                         — Household switcher, members, Home Base coordinates
│   ├── Emergency & Medical Profiles       — Person/Pet medical cards & revocable share links
│   ├── Account & Backend                  — Signed-in user & PocketBase Admin UI link
│   └── Import Legacy Places               — One-time JSON + photo folder importer
│
├── Global Overlays (all authenticated pages)
│   ├── AI Planning Assistant (FAB)        — Chat, Sessions, and per-user BYOK Gemini Settings
│   ├── Change Set Review Drawer           — Inline review/apply after AI document intake
│   └── Offline Banner & Outbox            — Queued offline writes & sync status
│
└── Public / Auth Routes
    ├── Login (/login)
    └── Emergency Share (/emergency-share/:token)  — Unauthenticated caregiver/boarder card
```

---

## Repository Layout

- `docs/architecture/` — Spec-driven architecture documentation (Schemor tables & schemas)
- `src/engine/` — Pure, side-effect-free TypeScript domain logic and Vitest unit tests
- `src/lib/` — PocketBase client wrappers, offline IndexedDB pack/outbox sync, EXIF & weather helpers
- `src/components/` & `src/pages/` — SolidJS PWA UI components, maps, and route views
- `mcp/` — Standalone stdio MCP server entry point
- `server/` — PocketBase migrations (`pb_migrations/`), hooks (`pb_hooks/`), backup scripts, and Docker/Apache deployment config
