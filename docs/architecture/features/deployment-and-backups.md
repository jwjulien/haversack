---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - e75c5103-14d6-47cb-b913-65e0583c67a6
horizon: core
id: 90eacd9a-e88d-48df-adbc-606a3caf8287
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: medium
status: completed
title: Deployment and Backups
---

# Deployment and Backups

## Overview

Defines the single-container Docker deployment for Haversack (PocketBase serving the built SolidJS frontend) on the existing Proxmox Docker VM, fronted by Apache TLS reverse proxy on a dedicated subdomain, with automated SQLite/data backups replicated to the homelab NAS.

## User Flow

1. Operator builds or pulls the Haversack Docker image and starts it via `docker compose up -d` alongside existing containers (such as `rtl_433`).
2. Apache on the homelab server terminates TLS for `haversack.<domain>` and proxies HTTP and SSE/WebSocket traffic to the Docker VM.
3. A scheduled backup job uses PocketBase's built-in backup API (or safe SQLite snapshot) and syncs encrypted/compressed archives to the separate homelab NAS PC.

## Behavior

- Multi-stage `Dockerfile`: stage 1 builds the SolidJS PWA (`npm run build`); stage 2 copies the static output into PocketBase's `pb_public/` alongside `pb_migrations/` and `pb_hooks/`.
- Persistent Docker volume mounts `/pb/pb_data` so container upgrades never lose database state or uploaded files.
- Apache vhost disables proxy buffering on `/api/realtime` so PocketBase SSE realtime updates stream immediately.

## Acceptance Criteria

- [ ] `docker compose up -d` starts a single container serving both the SolidJS SPA and PocketBase API/Admin UI.
- [ ] Container restarts and image rebuilds preserve all data in `pb_data`.
- [ ] Apache reverse proxy config supports HTTPS, SPA client-side routing, and live SSE updates without buffering delays.
- [ ] Documented backup script produces a restorable snapshot and copies it to the NAS.

## Open Questions

- Exact subdomain name (e.g. `haversack.exsystems.net`) and internal port on the Docker VM.
