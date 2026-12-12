---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - e75c5103-14d6-47cb-b913-65e0583c67a6
horizon: core
id: 4180fc5c-5902-4942-b72f-06ea43c4cc26
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: medium
status: completed
title: PWA Shell and Install
---

# PWA Shell and Install

## Overview

Packages the Vite + SolidJS + TSX frontend as an installable Progressive Web App (PWA) that feels native on both desktop browsers and Android phones, caching the app shell for fast startup while keeping data operations online-only in V1.

## User Flow

1. User visits `https://haversack.<domain>` on Android Chrome or desktop Chrome/Edge.
2. Browser offers **Install Haversack**; once installed, it launches in standalone mode with its own icon, theme color, and responsive navigation.
3. When a new version is deployed, the service worker detects the update and prompts the user to reload.

## Behavior

- Web app manifest (`manifest.webmanifest`) defines app name, icons (192px, 512px, maskable), `display: "standalone"`, and dark-mode-friendly theme colors.
- Service worker caches static app-shell assets (HTML, JS, CSS, icons) only; API calls to PocketBase go directly to the network and display a clear offline banner if unreachable.
- Mobile-first layout uses bottom tab navigation on narrow screens and a collapsible sidebar on desktop, with four top-level sections: **Trips** (`/trips`), **Places** (`/destinations`), **Gallery** (`/gallery`), and **Lists** (`/lists/*`, housing Catalog, Modules, and Rules & Order Form), plus a subtle **Settings** link.

## Acceptance Criteria

- [ ] App passes Lighthouse installability criteria over HTTPS on the production subdomain.
- [ ] Installing on Android opens Haversack in standalone mode without browser chrome.
- [ ] Losing network connectivity shows a clear non-destructive offline indicator instead of silent errors.

## Open Questions

- None currently.
