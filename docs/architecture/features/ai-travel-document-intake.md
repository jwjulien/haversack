---
created_by: jared
created_on: "2026-12-14T19:15:00-05:00"
depends_on:
  - 665076ef-4efb-41e0-893b-8e78046b3ba8
  - cc3dd492-8bce-4fc5-b340-99071bb20c48
  - ce250f7b-8e40-4a52-8963-1ad9b8e724cb
horizon: next
id: 9c14b071-d29f-4418-a27a-e3479be5ea69
modified_by: jared
modified_on: "2026-12-14T20:05:00-05:00"
priority: high
status: completed
title: AI Travel Document Intake
uses_concepts:
  - 04f79dbc-30ff-4d91-99b6-1535bfb9eb5b
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - 19bab819-dd2f-404f-ba42-8f473bd9e190
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 7a3f1e92-4b61-4d85-9c12-6e8b5f2a1041
  - c4d92b18-7e30-4a56-8f21-3b7e9d4c2052
  - d7e7094c-c498-433c-b00b-dc26b341c875
---

# AI Travel Document Intake

## Overview

Leverages Haversack's existing server-proxied, user-scoped BYOK Gemini integration to intake travel confirmation documents—PDFs, images/screenshots, or pasted confirmation email text—extract structured **Lodging** and **Transit** records (including multi-leg itineraries), line them up with an existing **Trip**, attach the original file as a linked **Trip Document**, and present the result as a reviewable **Change Set** so nothing mutates live data without explicit user approval.

## User Flow

1. **Trigger intake** from either:
   - Inside an existing Trip (**Documents**, **Lodging**, or **Transit** tab) via **Import Confirmation (AI)**, pre-targeted to that Trip, or
   - Globally from the **Trips** page (`/trips`) via **Import Travel Document (AI)** when the user wants Haversack to match the Trip automatically.
2. **Provide the document:** User uploads a PDF or image/screenshot, or pastes confirmation email text. An optional **Document Type** selector defaults to `Auto-detect` (with manual overrides for `Lodging`, `Flight / Transit`, `Rental Car`, `Event / Ticket`, or `Other`—which can also be switched to re-parse if auto-detection is uncertain).
3. **Duplicate check & extraction:**
   - For file uploads, the client computes a SHA-256 `file_hash` and checks existing `trip_documents` on the target Trip. If an identical file already exists and yields no new information, Haversack notifies the user immediately without duplicating the file or creating a Change Set.
   - Otherwise, Haversack sends the document (`inlineData` base64 for PDFs/images, or text) through `/api/haversack/ai/generate` with Gemini structured JSON output (`responseMimeType: "application/json"`, `responseSchema`, `temperature: 0`).
4. **Deterministic matching & reconciliation (`src/engine/`):**
   - **Trip matching (global intake):** Scores existing trips by date overlap (`check_in..check_out` or `departure_date..arrival_date` against `trip.start..trip.end`) and destination/location name similarity, pre-selecting the best match with a dropdown to override. If no existing trip matches, the user can either pick any existing trip or choose **Create new Trip** (adding a `trip.create` command with `$tempId` chaining to the same Change Set).
   - **Record reconciliation:** Compares extracted `Lodging` and `Transit` records against existing records on the matched Trip (and saved `Spot`s by name) to decide between **creating** new records vs. **updating/enriching** existing ones.
   - **No-op detection:** If every extracted record already matches existing Trip data with no new or changed fields, Haversack informs the user (*"No new information found"*) and skips creating a Change Set (still allowing the user to attach the file as a linked document if it is not yet uploaded).
5. **Upload & Change Set proposal:**
   - When there are proposed creates/updates, the file is uploaded to `trip_documents` on the target Trip (recording `file_hash` and initial metadata) and a `proposed` **Change Set** (`source: "document_intake"`) is created containing the `lodging.create` / `lodging.update`, `transit.create` / `transit.update`, and `tripDocument.update` commands (linking the uploaded document to every created/updated record via `$tempId` or existing IDs).
   - An inline **Change Set Review Drawer** opens immediately with rich, field-level diffs and inline editing so the user can inspect, tweak, deselect, and **Apply** on the spot—or close the drawer and review/apply later from `/changes` on any device.
6. **Discard cleanup:** If the user discards a `document_intake` Change Set, Haversack prompts whether to delete the unlinked uploaded `TripDocument` (default: delete) or keep it as a plain document on the Trip.

## Behavior

- **Multimodal & schema-enforced extraction:**
  - Always returns typed arrays (`lodgings[]`, `transits[]`, plus `document_metadata: { title, category, confirmation_code, detected_type, confidence }`) so a single multi-leg flight receipt produces all ordered legs (`sort_order` preserved) and a bundled confirmation can produce both Lodging and Transit records.
  - Validates AI output with Zod against Haversack's exact enums (`LodgingKind`, `TransitMode`, ISO `YYYY-MM-DD` dates, `HH:MM` local times, ISO 4217 currency codes) before reconciliation.
  - Handles multi-page PDFs (e.g., 2 pages of booking summary followed by 5 pages of Terms & Conditions) cleanly without copying legal boilerplate into notes.
  - Enforces a client-side payload cap (resizing large images via `preparePhotoForUpload` and capping raw PDF size for inline Gemini calls) with a clear error if a file exceeds the limit.
- **Smart merge & incremental enrichment:**
  - Matches existing records by confirmation/reference number first, then by overlapping dates + carrier/flight number/route or lodging name (including `planned` placeholders).
  - **Fill blanks & upgrade status:** Empty fields on an existing record are populated from the document (e.g., uploading a boarding pass or check-in email later fills `departure_time`, `arrival_time`, terminal, gate, and seat info onto flight legs originally created from a timeless flight receipt), and `status: "planned"` upgrades to `"booked"`.
  - **Append notes safely:** New operational notes are appended rather than overwriting existing manual notes.
  - **Conflict highlighting:** If an extracted non-empty value differs from an existing non-empty value (e.g., a rescheduled flight time or updated total cost), the Change Set diff explicitly flags the conflict so the user chooses whether to keep the existing value or accept the new one.
- **Multi-leg cost attribution:**
  - When a confirmation lists a single total price across multiple transit legs (e.g., a 4-leg round-trip flight receipt), `estimated_cost` is assigned to the first/primary leg only, leaving subsequent legs blank with a short note (e.g., `"Included in round-trip fare"`) so Trip cost totals are never multiplied.
  - Extracted costs populate `Lodging.estimated_cost` / `Transit.estimated_cost` only; promotion to Budget **Expenses** remains a separate manual user action.
- **Operational notes & PII hygiene:**
  - Prompt instructions extract concise, trip-useful operational details into `notes` (check-in/after-hours instructions, office hours, cancellation deadlines, deposit paid vs. balance due, vehicle/room class, secondary agency confirmation numbers alongside vendor confirmation codes, included perks such as additional driver or unlimited mileage).
  - Prompt instructions explicitly strip sensitive personal PII (home street address, credit/debit card digits, frequent-flyer/loyalty numbers, membership IDs, personal email addresses) from extracted fields and notes. The original PDF remains protected behind PocketBase authentication in `trip_documents`.
- **Spot & location enrichment:**
  - Deterministic reconciliation attempts to match extracted Lodging names against saved **Spots** (case-insensitive normalized name match within the Trip's destinations) and suggests linking `lodging.spot`.
  - Map coordinates (`latitude`/`longitude`) remain optional and editable during Change Set review (no mandatory external geocoding during intake).
- **Multi-record document linking:**
  - Relies on multi-relation links on `TripDocument` (`lodgings[]`, `transits[]`, `visits[]`) so a single uploaded confirmation (such as a 4-leg flight receipt) appears as a quick-open badge on every Lodging or Transit card it covers.
- **Strictly optional:**
  - Follows the **Optional Proposal-Only AI Integration** ADR: if a user has not configured a Gemini API key, AI intake actions remain hidden or clearly marked unconfigured, and manual Document/Lodging/Transit workflows remain 100% functional.

## Acceptance Criteria

- [x] Uploading a lodging confirmation PDF extracts stay dates, check-in/check-out times, confirmation number, total stay cost, and concise operational notes (stripping personal PII) into a `proposed` Change Set with a linked `TripDocument`.
- [x] Uploading a multi-leg flight receipt PDF extracts all legs in `sort_order` with shared `reference_number`, assigns `estimated_cost` to the primary leg only, and links the single uploaded `TripDocument` to every created flight leg.
- [x] Uploading a rental car confirmation extracts `mode: "rental_car"`, pickup/dropoff dates, times, location, vendor confirmation number (preserving any secondary agency confirmation number in `notes`), total cost, and key pickup notes.
- [x] Global intake on `/trips` automatically ranks and pre-selects the matching Trip by date overlap and destination, and offers creating a new Trip in the same Change Set when no existing Trip matches.
- [x] Re-uploading an identical file (matching SHA-256 `file_hash`) or a document containing no new/changed information notifies the user (*"No new information found"*) and creates neither duplicate records nor a duplicate Change Set.
- [x] Uploading a follow-up document for an already-tracked reservation (e.g., a boarding pass adding departure/arrival times to flight legs created from an earlier receipt) proposes a smart-merge `transit.update` that fills empty fields, preserves manual notes, and flags any conflicting values for user choice.
- [x] Users can review, edit fields inline, deselect commands, and apply or discard the Change Set either from the immediate inline review drawer or later on `/changes`; discarding offers to remove the unlinked uploaded document.
- [x] When no Gemini API key is configured, AI intake controls do not error and manual document/logistics workflows operate normally.

## Open Questions

- None currently.
