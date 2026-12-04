---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: df07f536-942c-4917-8885-c8c8a384abaa
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_features:
  - 8a57b31f-02c7-4130-b2b0-18627d3f9f07
  - 90eacd9a-e88d-48df-adbc-606a3caf8287
  - e75c5103-14d6-47cb-b913-65e0583c67a6
title: PocketBase Single-Container Backend
---

# PocketBase Single-Container Backend

## Context

Haversack needs a self-hosted backend with authentication, structured storage, real-time multi-user updates, and future file storage (for receipts and reservation PDFs) without paying for hosted SaaS or operating a multi-service stack (database + API + realtime broker + object store).

## Decision

Use **PocketBase** as the backend. PocketBase provides embedded SQLite, built-in user authentication, per-collection access rules, SSE realtime subscriptions, file storage, an admin UI, and static file hosting (`pb_public/`)—allowing the entire Haversack backend and built SolidJS frontend to run inside **one Docker container**.

## Consequences

- **Positive:** Minimal operational footprint (single container, single persistent volume, straightforward SQLite backups).
- **Positive:** Real-time multi-user checklist sync and file attachments come out of the box.
- **Negative:** Server-side custom logic is limited to PocketBase JS/Go hooks (or an optional sidecar later for complex integrations like AI/MCP).

## Alternatives Considered

- **FastAPI + PostgreSQL:** More boilerplate for auth, realtime subscriptions, and admin UI.
- **Self-hosted Supabase:** Much heavier multi-container resource footprint for a two-user homelab app.
- **Managed Supabase / Firebase:** Ongoing third-party dependency and potential cost when self-hosting hardware is already available.
