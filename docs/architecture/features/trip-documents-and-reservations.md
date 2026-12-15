---
created_by: jared
created_on: "2026-12-04T17:53:00-05:00"
depends_on:
  - 0baba242-3211-43e9-a99f-1bb79b0f89e2
horizon: next
id: ce250f7b-8e40-4a52-8963-1ad9b8e724cb
modified_by: jared
modified_on: "2026-12-14T19:15:00-05:00"
priority: high
status: completed
title: Trip Documents and Reservations
uses_concepts:
  - 04f79dbc-30ff-4d91-99b6-1535bfb9eb5b
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
---

# Trip Documents and Reservations

## Overview

Provides a dedicated top-level **Documents** tab on every Trip for storing and quickly pulling up boarding passes, reservation confirmations, confirmation numbers, event tickets, travel insurance PDFs, and park maps—optionally linked directly to the corresponding **Lodging**, **Transit**, or **Visit** on the itinerary, and cached automatically in the Trip's **Offline Trip Pack** for zero-signal access.

## User Flow

1. User opens a Trip's **Documents** tab and clicks **+ Add Document**.
2. User uploads a PDF or image (or enters confirmation details without a file), selects a `category`, enters an optional `confirmation_code` and quick-access `notes`, and optionally links it to a **Lodging** stay, **Transit** leg, or **Visit**.
3. During the trip (online or offline), the user can tap any document to view the PDF/image or one-tap copy the `confirmation_code`—either from the Trip's **Documents** tab or directly from the inline quick-open badge on the linked **Lodging**, **Transit**, or **Visit** card.

## Behavior

- Documents are grouped by `category` (`boarding_pass`, `lodging`, `transport`, `ticket`, `insurance`, `map`, `other`) with instant search across titles, confirmation codes, and notes.
- Linked documents appear as quick-open badges on every associated `Lodging`, `Transit`, or `Visit` card (a single document such as a multi-leg flight receipt can link to multiple records via multi-relation fields).
- Uploaded files record a SHA-256 `file_hash` so duplicate uploads on the same trip can be detected.
- All uploaded files are stored privately in PocketBase (`protected: true`) and require authentication (signed file tokens) to view or download.
- When saving a Trip for offline use, document PDF/image blobs are downloaded into IndexedDB (`media_blobs`, `kind: 'document'`) so boarding passes, reservation confirmations, and park maps open offline.

## Acceptance Criteria

- [ ] Users can upload PDF/image Trip Documents (or save confirmation-code-only records) categorized by type and optionally linked to Lodging, Transit, or Visits.
- [ ] Confirmation codes support one-tap copy to clipboard.
- [ ] Linking a Trip Document to a Lodging, Transit, or Visit displays a quick-open badge directly on that card.
- [ ] Unauthenticated requests to document file URLs are rejected.
- [ ] Saved Offline Trip Packs include Trip Document files and open PDFs/images offline from IndexedDB.

## Open Questions

- None currently.
