# Haversack

A self-hosted travel companion web app built with Vite + SolidJS + TypeScript (PWA) and PocketBase.

Haversack starts with rules-driven packing lists and pre-/post-trip punch lists generated from a configurable order form, with setup-aware storage locations, real-time multi-user checklists, and a post-trip review loop that feeds forgotten items back into your templates. Later phases expand into an AI planning assistant, journaling, receipt tracking, budgeting, and itineraries.

## Documentation

Architecture and specifications live in [`docs/architecture/`](docs/architecture/) and are managed with [Schemor](C:/Hobbies/Apps/schemor):

- **`docs/architecture/concepts/`** — Core domain model and vocabulary (Item, Module, Rule, Setup, Location, Trip, etc.)
- **`docs/architecture/features/`** — Capabilities, user flows, behavior, and acceptance criteria
- **`docs/architecture/decisions/`** — Architecture Decision Records (ADRs)

## Repository Layout (Planned)

- `docs/architecture/` — Spec-driven documentation (Schemor project)
- `src/` — SolidJS + TSX PWA frontend and pure TypeScript rules engine
- `server/` — PocketBase migrations, hooks, and Docker/Apache deployment configuration
