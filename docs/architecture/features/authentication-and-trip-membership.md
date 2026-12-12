---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
horizon: core
id: e75c5103-14d6-47cb-b913-65e0583c67a6
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: completed
title: Authentication and Trip Membership
uses_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
---

# Authentication and Trip Membership

## Overview

Provides multi-user sign-in using PocketBase's built-in authentication so Jared and Lani each have their own accounts, while scoping trip access to trip members and sharing the configuration catalog across all authenticated users.

## User Flow

1. Unauthenticated visitors are redirected to a clean login screen (email/password, with optional PocketBase MFA/OTP).
2. After signing in, the user sees the trips they are a member of and can access the shared catalog/template editors.
3. When creating or editing a trip, the creator selects which users are members of that trip.

## Behavior

- **Catalog sharing:** Authenticated users share read/write access to `items`, `locations`, `setups`, `item_locations`, `modules`, `questions`, and `rules`.
- **Trip isolation:** PocketBase collection rules restrict `trips` and `trip_entries` so only users listed in `trip.members` can view, update, or subscribe to realtime events.
- **Attribution:** Actions such as checking off an item or applying a change set record the authenticated user's ID in `updated_by` / `applied_by`.
- **No self-registration:** Public account sign-up is disabled; accounts are provisioned by the PocketBase admin.

## Acceptance Criteria

- [ ] Unauthenticated API requests to all collections are rejected (`401`/`403`).
- [ ] A signed-in user can view and edit trips where they are in `members`, and cannot view or mutate trips where they are not.
- [ ] Both users can read and edit shared catalog, module, question, and rule collections.
- [ ] Sign-in persists across browser/PWA restarts until explicitly signed out or token expiration.

## Open Questions

- Should we enforce MFA/OTP via PocketBase from day one or leave it optional per account?
