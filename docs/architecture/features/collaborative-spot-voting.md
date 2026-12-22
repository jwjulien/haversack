---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
depends_on:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
  - 8a57b31f-02c7-4130-b2b0-18627d3f9f07
horizon: next
id: 773667a3-a94e-49bf-938b-2fb59f44b38a
modified_by: jared
modified_on: "2026-12-21T20:16:00-05:00"
priority: medium
status: completed
title: Collaborative Spot Voting
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

# Collaborative Spot Voting

## Overview

Adds lightweight **per-member voting** (`Must-Do`, `Nice-to-Have`, `Skip`) on candidate **Visits** during trip planning so couples and multi-household groups can surface everyone's priorities at a glance when turning an unscheduled candidate pool into a day-by-day itinerary.

## User Flow

1. While a Trip is in `idea` or `planning` status, members open **Itinerary → Places & Visits** and see the pool of unscheduled candidate Visits.
2. Each member taps a vote pill on any candidate Visit—**Must-Do**, **Nice-to-Have**, or **Skip** (with an optional short comment)—and sees a compact consensus summary (e.g., `2 Must-Do · 1 Nice-to-Have`) with member initials/avatars.
3. Users can sort or filter candidate Visits by consensus (e.g., **Top Voted / Must-Do first**, **Needs My Vote**, **All**) to quickly decide which Visits earn slots on the day-by-day itinerary.

## Behavior

- **Visit votes:** Stored per `(visit, user)` with `vote` (`must_do` | `nice_to_have` | `skip`) and optional `note`; users can change or clear their own vote at any time, and votes sync live via PocketBase Realtime.
- **Role compatibility:** All trip members—including `owner`, `editor`, and `viewer` roles—can cast, update, and clear their own votes on candidate Visits without needing write access to the Visit's schedule or notes.
- **Non-intrusive on solo or finalized trips:** Voting controls stay subtle and tuck away naturally once Visits are scheduled or the Trip moves to `active`/`done`.

## Acceptance Criteria

- [x] Trip members of any role (`owner`, `editor`, and `viewer`) can cast, update, and clear their own `Must-Do`, `Nice-to-Have`, or `Skip` vote on any candidate Visit on a Trip without mutating the Visit itself.
- [x] Candidate Visits display per-member vote summaries and support sorting by consensus and filtering by **Needs My Vote**.
- [x] Vote updates propagate in real time to other connected trip members.

## Open Questions

- None currently.
