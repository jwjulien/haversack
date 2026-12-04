---
created_by: jared
created_on: "2026-12-04T17:53:00-05:00"
depends_on:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
horizon: next
id: ce250f7b-8e40-4a52-8963-1ad9b8e724cb
modified_by: jared
modified_on: "2026-12-04T17:53:00-05:00"
priority: medium
status: draft
title: Trip Documents and Reservations
uses_concepts:
  - 04f79dbc-30ff-4d91-99b6-1535bfb9eb5b
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

# Trip Documents and Reservations

## Overview

Provides a private **Documents** drawer/tab on every Trip for storing and quickly pulling up boarding passes, reservation confirmations, confirmation numbers, event tickets, travel insurance PDFs, and park maps—optionally linked directly to the corresponding **Visit** on the itinerary.

## User Flow

1. User opens a Trip's **Documents** tab and clicks **+ Add Document**.
2. User uploads a PDF or image (or enters confirmation details without a file), selects a `category`, enters an optional `confirmation_code` and quick-access `notes`, and optionally links it to a `Visit`.
3. During the trip, the user can tap any document to view the PDF/image or one-tap copy the `confirmation_code`—either from the Trip's **Documents** tab or directly from the linked **Visit** card on the Itinerary.

## Behavior

- Documents are grouped by `category` (`boarding_pass`, `lodging`, `transport`, `ticket`, `insurance`, `map`, `other`) with instant search across titles, confirmation codes, and notes.
- Linked documents appear as quick-open badges on their associated `Visit` card.
- All uploaded files are stored privately in PocketBase and require authentication to view or download.

## Acceptance Criteria

- [ ] Users can upload PDF/image Trip Documents (or save confirmation-code-only records) categorized by type.
- [ ] Confirmation codes support one-tap copy to clipboard.
- [ ] Linking a Trip Document to a Visit displays a quick-open badge directly on that Visit.
- [ ] Unauthenticated requests to document file URLs are rejected.

## Open Questions

- Should selected Trip Documents (like boarding passes and hotel confirmations) be eligible for local caching in the future `Offline Journal and Receipts` feature so they open without cell signal at airports or campgrounds?
