---
created_by: jared
created_on: "2026-12-13T12:18:00-05:00"
depends_on:
  - 385e4a78-3a76-49c6-84ef-b9f216ce681a
  - 3e157d9a-786f-4fcc-86a3-35afb825ee97
  - 81997e3c-6317-4b0e-afd9-1ea29619d287
  - 9b2b4244-ac61-404e-85c1-959704b3b893
  - ce250f7b-8e40-4a52-8963-1ad9b8e724cb
  - e3376d51-0574-46c2-a89d-24dce8e08176
horizon: next
id: eda26a75-cce3-44c8-a0bd-f0273e12ac60
modified_by: jared
modified_on: "2026-12-21T20:05:00-05:00"
priority: high
status: completed
title: On-Trip Today Mode
uses_concepts:
  - 04f79dbc-30ff-4d91-99b6-1535bfb9eb5b
  - 1d854d3d-1da7-4b01-99f4-21e180082571
  - 4f4bea87-4769-4f71-8fd5-ce5e76da3a55
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - b1bcf719-b548-4fa5-89cc-66eb86e7e3ad
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
---

# On-Trip Today Mode

## Overview

Provides a simplified, mobile-first **"Today" dashboard** that automatically surfaces when the user has an active Trip (by `status = "active"` or today's date falling within `trip.start`..`trip.end`), hiding pre-trip planning scaffolding and putting today's schedule, active **Lodging** base & confirmation codes, **Transit** legs, one-tap **Expense** / **Journal** / **Photo** capture, and **Emergency Vault** access front and center—both online and offline.

## User Flow

1. During an active Trip, opening Haversack lands normally on `/trips` with a prominent **"Jump to Today"** hero card at the top showing the active Trip, tonight's Base, and next stop—keeping all other Trips accessible while making Today Mode a single tap away (with a one-tap toggle back to the full Trip workspace).
2. At the top of Today Mode, the **Active Base & Confirmations** card displays tonight's **Lodging** (name, address/site number, check-in/out window, one-tap copy confirmation code, Wi-Fi/gate notes, and quick-open linked **Trip Documents**), a compact **2–3 Day Local Forecast** strip (today + next 1–2 days via keyless Open-Meteo for the active Base coordinates), and any **Transit** legs departing or arriving today (with boarding passes/reference codes).
3. On departure day (`trip.start`) and return day (`trip.end`), a compact **Day-of Checklist** card surfaces any remaining `pending` Punch List tasks due on (or overdue as of) that day (e.g., *"Lock house / set thermostat"*, *"Dump holding tanks"*).
4. Below that, **Today's Stops** lists today's scheduled **Visits** in order with one-tap actions: **Mark Visited**, **Add Note/Verdict**, **Open in Maps**, and quick-open linked ticket documents.
5. A persistent thumb-friendly **Quick Capture** bar at the bottom offers 3–4 single-tap actions: **+ Expense** (with optional receipt photo), **+ Note** (timestamped Journal Entry for today), **+ Photo** (camera/gallery picker), and **Emergency** (opens the offline Emergency & Medical Vault).
6. Switching days (`Yesterday`, `Today`, `Tomorrow`) lets travelers glance ahead at tomorrow's check-out time or early flight without leaving the simplified view.

## Behavior

- **Non-blocking entry, zero lock-in:** Surfaces a prominent **"Jump to Today"** hero card at the top of `/trips` whenever a non-`done`/non-`idea` Trip spans today's date (`trip.start <= today <= trip.end`, or an undated Trip marked `active`)—automatically falling off the day after `trip.end` even if `status` is still `active`—without hijacking navigation or hiding other Trips; inside a Trip workspace, the **Today Mode** header button is shown only when `trip.status === "active"` and enabled only when today's date falls within `trip.start..trip.end`; inside Today Mode, a one-tap toggle switches to the full Trip workspace.
- **Departure & return day Punch List tasks:** On `trip.start` and `trip.end`, surfaces remaining `pending` Punch List tasks due on (or overdue before) that day—allowing quick checkoff while online and read-only visibility while offline.
- **Glanceable Confirmation Vault:** Automatically aggregates today's relevant confirmation codes and attached **Trip Documents** (today's Transit boarding passes/tickets, active Lodging check-in confirmation, today's Visit tickets) so travelers don't have to hunt through tabs at an airport gate or campground check-in kiosk.
- **Short-range local forecast:** Fetches a compact 2–3 day live forecast (today + next 1–2 days: high/low, precipitation chance, conditions) from keyless Open-Meteo using the active Base's coordinates (falling back to the Trip's Destination), caching the latest snapshot locally so it stays readable offline with a subtle "Last updated…" timestamp.
- **Offline-first parity:** Every read (today's schedule, active Base, confirmations, cached forecast, Emergency Vault) and every quick-capture action (Expense + receipt, Journal Entry, Photo, Visit status/verdict/notes) works seamlessly from the cached **Offline Trip Pack** and **Outbox** when off-grid.
- **Impromptu stops:** Includes a lightweight **+ Add Stop Today** shortcut for unplanned restaurants, scenic overlooks, or roadside discoveries.

## Acceptance Criteria

- [ ] When a user has a Trip spanning today's date (or marked `active`), `/trips` displays a prominent **"Jump to Today"** hero card at the top without blocking access to other Trips, and Today Mode provides a one-tap toggle to the full Trip workspace.
- [ ] **Today** mode displays active Lodging details (site/address, check-in/out times, one-tap copy confirmation code, linked Documents), a compact 2–3 day live Open-Meteo forecast for the active Base (gracefully cached/degraded offline), today's Transit legs, and today's ordered Visits.
- [ ] On `trip.start` and `trip.end`, Today Mode surfaces remaining `pending` Day-of-Departure / Return-Day Punch List tasks.
- [ ] Quick-capture actions allow logging an Expense (with receipt), a timestamped Journal Entry, or a Photo in ≤2 taps, both online and offline via the Outbox.
- [ ] Users can step forward/backward by day (`Yesterday` / `Tomorrow`) to preview adjacent travel days.
- [ ] **Today** mode loads cleanly offline for any Trip saved in an Offline Trip Pack.

## Open Questions

- None currently.
