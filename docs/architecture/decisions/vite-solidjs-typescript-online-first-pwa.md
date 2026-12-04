---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: 975c45a1-a904-408b-844e-aabfc5288a5a
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_features:
  - 4180fc5c-5902-4942-b72f-06ea43c4cc26
  - 9b2b4244-ac61-404e-85c1-959704b3b893
title: Vite SolidJS TypeScript Online-First PWA
---

# Vite SolidJS TypeScript Online-First PWA

## Context

Haversack needs to work cleanly on both desktop browsers and Android phones. Pre-trip packing and post-trip review happen primarily at home with reliable internet access, whereas offline-first synchronization with multi-user conflict resolution adds substantial complexity to V1.

## Decision

Build the frontend with **Vite + SolidJS + TypeScript (TSX)** packaged as an installable **PWA**. In V1, the service worker caches only the static app shell (fast startup, home-screen install), while all data reads and writes operate online against the backend. Offline capture and background sync are deferred to the future journal and receipts phase.

## Consequences

- **Positive:** Matches the developer's existing SolidJS experience and avoids native mobile app maintenance.
- **Positive:** Eliminates local IndexedDB sync queues and multi-user offline conflict resolution from V1.
- **Negative:** Editing packing lists without internet connectivity is not supported in V1.

## Alternatives Considered

- **Offline-first PWA in V1:** High complexity for a workflow used mostly at home.
- **Native Android / Tauri mobile app:** Unnecessary build and distribution overhead when a PWA covers desktop and Android from one codebase.
