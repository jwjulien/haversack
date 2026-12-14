---
created_by: jared
created_on: "2026-12-13T15:00:00-05:00"
depends_on:
  - dee79ef7-5190-4a78-9209-7112429da041
  - e3376d51-0574-46c2-a89d-24dce8e08176
  - eda26a75-cce3-44c8-a0bd-f0273e12ac60
horizon: next
id: 955c6ced-4a9a-4f35-b7fd-2d5eec2f5105
modified_by: jared
modified_on: "2026-12-13T21:13:00-05:00"
priority: medium
status: completed
title: Daily Recap Prompts
uses_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - b1bcf719-b548-4fa5-89cc-66eb86e7e3ad
  - b94b9e0e-8491-4dc1-9a60-c3c1e1fee86a
---

# Daily Recap Prompts

## Overview

Offers a lightweight, zero-pressure **End-of-Day Recap** drawer/card for any day of an active or recent Trip—bringing together quick Visit status & verdict pills, a brief "Highlight of the day" **Journal Entry** prompt, and batch photo drop-in so travelers can capture memories in under two minutes before details fade.

## User Flow

1. At the end of a trip day (or whenever the user has a quiet moment to catch up on missed days), the user taps **Daily Recap** from **On-Trip Today Mode** or any day section in **Itinerary → Journal**. If earlier trip days still have un-recapped stops, a subtle, dismissible catch-up pill (e.g., *"2 earlier days un-recapped"*) lets the user jump straight into them.
2. At the top of the Daily Recap drawer, a **day switcher** (`Day 1`, `Day 2`, … through today, or all days on a completed Trip) marks days that still have pending/un-recapped Visits so the user can step backward or forward across days without closing the drawer.
3. For the selected day, the recap lists that day's scheduled **Visits** with one-tap **Visited / Skipped** toggles, `repeat` / `once` / `skip_next_time` verdict pills, and an optional one-line note field for each stop.
4. Below the stops, a **"Highlight of the day"** box lets the user jot a quick memory (saved as a timestamped **Journal Entry** on that date, skipped cleanly if left blank).
5. A **"Drop Day's Photos"** picker lets the user select a batch of camera-roll photos—automatically linking them via **EXIF Photo Auto-Linking** (matching both location and date/time) when available, or attaching them to the selected day's Journal Entry/Visits.
6. Tapping **Save Recap** (or **Save & Next Day** when catching up across multiple missed days) persists all updates in one pass—or queues them cleanly into the offline **Outbox** when off-grid.

## Behavior

- **Zero nag:** Daily Recap is an on-demand in-app card (never an intrusive push notification) and is completely optional—days with no recap stay clean.
- **Single source of truth:** Updating a Visit's status, verdict, or notes in Daily Recap writes directly to the `Visit` record (avoiding duplicate notes), while the daily highlight writes a standard `Journal Entry`.
- **Offline parity:** Works identically offline using the cached Offline Trip Pack and Outbox (including pre-resized photo uploads).
- **Multi-day catch-up:** Surfaces a gentle, dismissible indicator for earlier trip days that still have un-recapped Visits (scheduled Visits still in `planned` status or missing verdicts/notes), and lets the user step through previous days inside the same recap drawer using a day switcher and **Save & Next Day**.

## Acceptance Criteria

- [x] Users can open a **Daily Recap** card/drawer for today or any earlier trip day from **On-Trip Today Mode** or the **Trip Journal** timeline, with a subtle indicator for prior un-recapped days.
- [x] Inside the recap drawer, users can switch between previous days and use **Save & Next Day** to catch up across multiple missed days in one sitting.
- [x] Daily Recap allows rapid inline updates to that day's Visits (`status`, `verdict`, brief notes), creation of an optional "Highlight of the day" Journal Entry, and batch photo upload.
- [x] Saving a Daily Recap works both online and offline (queuing Visit updates, Journal Entry, and Photos into the Outbox without duplicating records on sync).
- [x] Leaving any section blank (e.g., no highlight note or no photos) saves cleanly without creating empty records.

## Open Questions

- None currently.
