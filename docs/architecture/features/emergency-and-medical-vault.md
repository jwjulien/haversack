---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
depends_on:
  - 9b2b4244-ac61-404e-85c1-959704b3b893
  - ce250f7b-8e40-4a52-8963-1ad9b8e724cb
  - e75c5103-14d6-47cb-b913-65e0583c67a6
horizon: next
id: 22e8fceb-03bb-4e52-963f-bc2d7e030158
modified_by: jared
modified_on: "2026-12-13T19:41:00-05:00"
priority: high
status: completed
title: Emergency and Medical Vault
uses_concepts:
  - 04f79dbc-30ff-4d91-99b6-1535bfb9eb5b
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b6085aed-e4c1-4b35-ad49-6b817a95ae27
---

# Emergency and Medical Vault

## Overview

Provides a high-contrast, zero-friction **Emergency & Medical Reference** accessible both online and offline—combining reusable per-traveler (and per-pet) **Emergency Profiles** (allergies, medications, pharmacies, primary/emergency doctors or vets, insurance, emergency contacts), **automatically discovered** nearby Urgent Care / Hospital / Vet locations per **Lodging** base, a prominent top-level red **[Emergency]** button during active trips, and revocable **no-login share links** for pet boarders or caregivers while you are away.

## User Flow

1. In **Settings → Emergency Profiles** (scoped to the user's Household), the user maintains one card per traveler and pet: allergies, medications, pharmacies, primary doctor/vet, 24-hour emergency clinic/vet, insurance/microchip details, and emergency contacts.
2. On a Trip, Haversack attaches Emergency Profiles **per trip, scoped to the trip's participating travelers** (automatically including profiles linked to the trip's household members, with quick toggles for non-account companions such as pets or children).
3. Whenever a mapped **Lodging** stay is added or updated on a Trip, Haversack **automatically looks up** nearby hospitals, urgent care clinics, and (when a pet is traveling on the trip) emergency vets via OpenStreetMap Overpass so safety information is ready without the user having to remember; users can also edit or add facilities manually.
4. During an active trip—online or offline—a prominent, top-level red **[Emergency]** button in the header (as well as inside **Documents → Emergency** and **On-Trip Today** mode) opens a clean, high-contrast view in one tap with `tel:` call links, one-tap copy for policy numbers, offline coordinates, and linked insurance PDFs from **Trip Documents**.
5. When boarding a pet (or leaving children with a caregiver) while traveling, the user opens that profile and clicks **Create Caregiver Share Link** (optionally setting an expiration date such as `trip.end + 2 days`) to send a read-only, no-login URL containing medications, pharmacies, primary/emergency vet, and backup emergency contacts—revocable in one tap at any time.

## Behavior

- **Per-trip traveler scoping & household privacy:** Emergency Profiles are strictly owned by their Household and attached per Trip only for that trip's participating members (plus explicitly toggled non-account travelers/pets). On multi-household shared trips, each user sees only their own household's medical profiles unless explicitly shared.
- **Automatic nearby medical discovery:** Adding or moving a mapped Lodging stay automatically queries keyless OpenStreetMap Overpass (throttled and cached per stay) to populate the nearest 1–2 hospitals/urgent care facilities (and nearby vets if a pet profile is attached to the trip), while preserving any user-edited or manually pinned facilities.
- **Top-level active-trip access:** Active trips render a high-visibility red **[Emergency]** button directly in the top header so emergency details are reachable in a single tap from any tab.
- **Offline Trip Pack integration:** Saving a Trip offline automatically bundles the trip's attached Emergency Profiles, auto-discovered/pinned medical facilities, and any `category = "insurance"` Trip Documents into IndexedDB so they open instantaneously without cell service or a fresh JWT.
- **Revocable no-login Caregiver / Boarder share links:** Served via a dedicated PocketBase route (`/api/emergency-share/:token`) backed by a cryptographically random `share_token` and optional `share_expires_at`. Renders a clean, mobile-friendly, print-ready emergency card (medications, pharmacy, primary & emergency vet/doctor, backup contacts) without exposing any other profiles, trips, or account data. Revoking or rotating the token immediately invalidates prior links.
- **Quick-access affordances:** All phone numbers render as tap-to-call (`tel:`), addresses offer one-tap copy and map pin jump, and insurance policy numbers offer one-tap copy.

## Acceptance Criteria

- [ ] Users can create, edit, and delete Household-scoped Emergency Profiles for people and pets (allergies, medications, pharmacy, primary/emergency doctor or vet, insurance/microchip, emergency contacts).
- [ ] Trips scope attached Emergency Profiles to the trip's participating members (with toggles for non-account companions/pets).
- [ ] Adding a mapped Lodging stay automatically discovers nearby hospital/urgent care facilities (and nearby vets when a pet is attached) via OpenStreetMap Overpass, while allowing manual edits and additions.
- [ ] Active trips display a prominent top-level red **[Emergency]** button in the header that opens the high-contrast Emergency view in one tap.
- [ ] Saving a Trip for offline use caches attached Emergency Profiles, nearby medical facilities, and `insurance` Trip Documents in IndexedDB and renders them reliably offline across app restarts.
- [ ] Users can generate, optionally time-limit, and revoke a no-login read-only share link for an Emergency Profile (e.g. for a dog boarder) that exposes only that single profile and returns `404`/`410` once revoked or expired.
- [ ] Unshared Emergency Profiles are inaccessible to unauthenticated users and to users outside the owning Household.

## Open Questions

- None currently.
