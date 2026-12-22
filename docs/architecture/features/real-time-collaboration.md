---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - a81ac7f0-d580-435e-8888-c4c02b3bc455
  - e75c5103-14d6-47cb-b913-65e0583c67a6
horizon: core
id: 8a57b31f-02c7-4130-b2b0-18627d3f9f07
modified_by: jared
modified_on: "2026-12-21T20:16:00-05:00"
priority: high
status: completed
title: Real-Time Collaboration
uses_concepts:
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 5d40e491-1480-40c8-878a-07071727c1ab
---

# Real-Time Collaboration

## Overview

Uses PocketBase realtime subscriptions (SSE) so that when Jared and Lani are packing or completing punch-list tasks simultaneously on separate devices, every check-off, skip, reassignment, or late addition appears live without a manual refresh.

## User Flow

1. Jared opens a trip on his phone in the garage while Lani opens the same trip on her phone or desktop inside the house.
2. When Lani checks off `Toothbrush` or marks `Water Flowers` done, Jared's view updates within a second and subtly shows who updated it.
3. If the connection drops briefly, the client reconnects automatically and reconciles the current list state.

## Behavior

- Subscribe to the open `trip` record and its trip-scoped collections (`trip_entries`, `visits`, `visit_votes`, `lodgings`, `transits`, `journal_entries`, `trip_photos`, `budget_categories`, `expenses`, and `trip_documents`) filtered to the currently open `trip` ID, and cleanly unsubscribe on unmount or route change.
- Apply optimistic UI updates locally for instant tap responsiveness, rolling back with an error toast if the server write fails.
- Apache reverse proxy must pass through SSE / long-lived HTTP connections without buffering so realtime events are delivered immediately.

## Acceptance Criteria

- [ ] With two browsers signed in as different trip members, checking off, skipping, or adding an item in one updates the other within 2 seconds without reloading.
- [ ] Reconnecting after a brief network interruption resyncs missed updates cleanly.
- [ ] Unsubscribing on navigation leaves no leaked realtime subscriptions.

## Open Questions

- None currently.
