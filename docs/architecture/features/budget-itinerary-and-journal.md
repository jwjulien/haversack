---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 80282248-ce3d-4276-ba35-14092e9ba398
horizon: next
id: 81997e3c-6317-4b0e-afd9-1ea29619d287
modified_by: jared
modified_on: "2026-12-04T15:15:00-05:00"
priority: low
status: draft
title: Budget Itinerary and Journal
uses_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
---

# Budget Itinerary and Journal

## Overview

Expands each **Trip** from a packing and punch-list tool into a full travel companion by attaching **Budget & Expenses** (with receipt attachments), a day-by-day **Itinerary**, and a **Trip Journal** for documenting memories and post-trip notes.

## User Flow

1. Inside a Trip workspace, additional tabs appear alongside Packing and Punch List: **Itinerary**, **Budget**, and **Journal**.
2. Before departure, users log planned stops, reservations (PDF/image attachments), and budget estimates.
3. During and after the trip, users capture receipt photos/PDFs, track actual expenses against budget, and write daily journal entries.

## Behavior

- All new records (itinerary stops, expense lines, receipts, journal entries) reference `trip.id` and inherit the same `trip.members` PocketBase access rules.
- Receipt files and reservation confirmations are stored in PocketBase file fields on the persistent `pb_data` volume.
- Deferred until packing and punch-list workflows are proven in regular use; this document will be split into dedicated feature specs when work begins.

## Acceptance Criteria

- [ ] Trip detail navigation is structured cleanly so additional tabs (`Itinerary`, `Budget`, `Journal`) can be added without refactoring V1 packing/punch-list routes.
- [ ] Detailed acceptance criteria will be broken out into individual feature documents prior to implementation.

## Open Questions

- Whether to support exporting a completed trip (journal + expenses + packing summary) to a standalone Markdown/PDF archive.
