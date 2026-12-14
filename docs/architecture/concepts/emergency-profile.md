---
builds_on:
  - d4467334-0af4-40f9-a930-b4d4307e0ea2
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
id: b6085aed-e4c1-4b35-ad49-6b817a95ae27
modified_by: jared
modified_on: "2026-12-13T19:41:00-05:00"
status: completed
title: Emergency Profile
---

# Emergency Profile

## Definition

An **Emergency Profile** is a concise, offline-accessible medical and emergency reference card for a single traveler (person or pet) within a **Household**—storing allergies, current medications, medical conditions, health/travel insurance policy details, and primary emergency contacts so critical information is reachable in one tap even with zero cell signal.

## Fields

| Field                | Type              | Description                                                                                                 |
| -------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------- |
| `id`                 | string            | Unique identifier                                                                                           |
| `household`          | ref(Household)    | Owning household                                                                                            |
| `user`               | ref(User) \| null | Optional linked user account (`null` for children, companions, or pets)                                     |
| `name`               | string            | Traveler display name (e.g. `Jared`, `Lani`, `Maple (Dog)`)                                                 |
| `kind`               | enum              | `person` or `pet`                                                                                           |
| `date_of_birth`      | date \| null      | Optional date of birth                                                                                      |
| `blood_type`         | string            | Optional blood type (e.g. `O+`)                                                                             |
| `allergies`          | string            | Known drug, food, or environmental allergies                                                                |
| `medications`        | string            | Current medications and dosages                                                                             |
| `conditions`         | string            | Relevant medical conditions or notes                                                                        |
| `primary_provider`   | string            | Primary doctor or primary vet name and phone                                                                |
| `emergency_clinic`   | string            | Preferred local emergency clinic or 24-hour emergency vet name and phone                                    |
| `pharmacy`           | string            | Preferred pharmacy name and phone                                                                           |
| `insurance_provider` | string            | Health, travel, or pet insurance carrier                                                                    |
| `insurance_policy`   | string            | Policy / group number or microchip ID (supports one-tap copy)                                               |
| `insurance_phone`    | string            | 24/7 assistance or claims phone number (tap-to-call)                                                        |
| `emergency_contacts` | JSON              | List of `{ name, relationship, phone }` entries (including backup decision-maker if owners are unreachable) |
| `share_token`        | string \| null    | Optional high-entropy revocable token for a read-only caregiver/boarder share link (no login required)      |
| `share_expires_at`   | date-time \| null | Optional automatic expiration timestamp for `share_token`                                                   |
| `notes`              | string            | Optional Markdown notes (e.g. feeding/medication schedule, EpiPen location, vet authorization)              |

## Behavior and Invariants

- Emergency Profiles are strictly scoped to their owning `Household` and never exposed to non-household members unless explicitly included by the profile's household on a Trip.
- When a Trip is saved as an **Offline Trip Pack**, the selected Emergency Profiles for that trip are cached locally in IndexedDB so they open reliably offline.
- Sensitive fields are stored privately in PocketBase behind authenticated API rules (`protected` access, never public). The sole exception is an explicitly enabled, revocable `share_token` endpoint that serves **only** that single profile read-only for caregivers/boarders and immediately stops working once revoked or past `share_expires_at`.

## Examples

- `Jared` (`kind = person`): allergies, primary insurance policy & 24/7 phone, emergency contact (`Lani`, secondary family contact).
- `Maple` (`kind = pet`): vaccinations/microchip number, vet phone, flea/tick/heartworm medications.
