---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
depends_on:
  - 12a5c232-0115-4c5c-a5ae-8f2631421724
  - 602c5f66-a2f8-4686-94fd-e2013996b97a
  - e75c5103-14d6-47cb-b913-65e0583c67a6
horizon: next
id: f3f58d6f-5d6a-4fce-955d-5c0f6c4fc9e3
modified_by: jared
modified_on: "2026-12-13T16:48:00-05:00"
priority: high
status: completed
title: Multi-User Households and Scoped Sharing
uses_concepts:
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 4f4bea87-4769-4f71-8fd5-ce5e76da3a55
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 65893ff8-cd10-4230-a3c1-216c9b171f5d
  - b1bcf719-b548-4fa5-89cc-66eb86e7e3ad
  - d4467334-0af4-40f9-a930-b4d4307e0ea2
---

# Multi-User Households and Scoped Sharing

## Overview

Evolves Haversack from a single-family shared workspace into a **multi-household** platform so multiple families (e.g., *Jared & Lani* and *Parents*) can share the same self-hosted instance privately—each owning their own **Trips**, **Destinations & Spots**, and **Packing Catalog/Rules**—while supporting selective, live role-based sharing (`owner`, `editor`, `viewer`) of both **Trips** and **Destinations/Spots**, with each participating household keeping its own private **Packing & Punch Lists** on joint trips.

## User Flow

1. Each user account belongs to a **Household** (e.g., `Jared & Lani`, `Parents`), giving household members seamless shared access to their household's Trips, Places library, and Packing Catalog/Modules/Rules without leaking anything to other households. Each Household can also configure its optional **Home Coordinates** (via the interactive pin-drop picker or `"lat, lng"`) as the default starting and ending anchor for its trips.
2. When planning a joint vacation or sharing an itinerary with another household, a Trip `owner` opens **Trip Settings → Sharing**, invites specific users (or another Household), and assigns each a role: `owner`, `editor`, or `viewer`.
3. Invited `viewer` users can browse the shared Trip's itinerary, Lodging, Transit, and Journal/Photos (and cast Spot/Visit votes) without mutating trip data; `editor` users can collaborate on Visits, Lodging, Transit, Journal, Photos, and shared Documents.
4. On a joint Trip spanning multiple households, each household opens **Lists** to answer its own **Order Form** and generate/manage its own private **Packing List** and **Punch List** from its own household's Catalog, Setups, and Rules.
5. From **Places** (`/destinations`), a Destination `owner` can share a **Destination** (and its Spots) live with another Household or user as `viewer` (live read-only updates) or `editor` (collaborative editing of Spots and notes)—never duplicating into drifted copies.

## Behavior

- **Household isolation:** All household-owned collections (`destinations`, `spots`, `items`, `locations`, `setups`, `item_locations`, `modules`, `questions`, `rules`, `trips`, `emergency_profiles`) carry a `household` relation enforced by PocketBase API rules. Existing single-family data migrates cleanly into an initial default Household.
- **Role-based Trip Membership:** Replaces the flat `trip.members` array with a `trip_memberships` relation/table storing `(trip, user, role)` where `role` is `owner`, `editor`, or `viewer`.
  - `owner`: full control including deleting the trip, managing memberships, and editing trip settings.
  - `editor`: can add/edit Visits, Lodging, Transit, Journal, Photos, and Documents on the shared Trip.
  - `viewer`: read-only access to Trip records and files, plus permission to cast their own Spot/Visit votes during trip planning.
- **Per-household private Lists on joint Trips:** `trip_entries` (Packing Lists and Punch Lists) and per-trip Order Form `answers` / `setup` are scoped by `(trip, household)` so each participating household packs from its own private Catalog/Rules and tracks its own pre-trip/post-trip chores independently.
- **Live role-based Destination & Spot sharing:** Uses a matching `destination_memberships` (or household share grant) table with `owner`, `editor`, and `viewer` roles so households can share Places live (read-only or collaboratively) without creating copies and without exposing unshared Destinations.
- **Home base coordinates & per-household Transit legs:** A Household's optional `home_latitude` / `home_longitude` (and `home_label`) are private to that household (never exposed verbatim to other households on shared trips). On multi-household Trips, `Transit` legs can optionally be attributed to a specific Household (e.g., Jared & Lani's flight vs. Parents' drive), defaulting to the creating household's home coordinates as an **overridable** origin/destination—so each household can model its own route to/from the first Base, or override the starting/ending location whenever a trip doesn't start or end at home.
- **Protected file access:** Signed file tokens for Photos, Trip Documents, and Expense Receipts honor trip membership roles.

## Acceptance Criteria

- [ ] Two households on the same PocketBase instance cannot read, list, or mutate each other's unshared Trips, Destinations, Spots, Packing Catalog items, Modules, or Rules (verified at the PocketBase API rule level).
- [ ] A Trip `owner` can invite users from another household as `editor` or `viewer`; `viewer` write attempts are rejected (`403`) by PocketBase rules.
- [ ] On a joint multi-household Trip, each participating household generates and manages its own private Packing List and Punch List from its own household's Catalog/Rules without seeing or mutating the other household's lists.
- [ ] A Destination `owner` can share a Destination (and its Spots) live with another household or user as `viewer` (read-only) or `editor` (collaborative) without exposing other Destinations or creating copies.
- [ ] Each Household can configure optional home coordinates (`home_label`, `home_latitude`, `home_longitude`) that stay private to that Household, serve as an overridable default for that household's outbound/return Transit legs, and allow separate households on a shared Trip to maintain distinct Transit legs.
- [ ] Existing single-household production data migrates automatically into a default Household with zero data loss.

## Open Questions

- None currently.
