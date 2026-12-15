---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 55655aa1-83b7-494b-b15b-ae5e3bb29b92
horizon: core
id: cc3dd492-8bce-4fc5-b340-99071bb20c48
modified_by: jared
modified_on: "2026-12-14T19:15:00-05:00"
priority: high
status: completed
title: Change Sets Review and Apply
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - d7e7094c-c498-433c-b00b-dc26b341c875
---

# Change Sets Review and Apply

## Overview

Provides a unified review-and-approval UI and backend executor for **Change Sets**—bundles of typed Commands proposed by Post-Trip Review, the AI Planning Assistant, AI Travel Document Intake, or the MCP Server—so complex or automated changes are always inspected before they modify data.

## User Flow

1. A workflow (such as Post-Trip Review, AI Planning Assistant, or AI Travel Document Intake) creates a `proposed` Change Set containing one or more Commands.
2. User opens the Change Set review screen (`/changes`) or an inline **Change Set Review Drawer** launched directly from the originating workflow (e.g., immediately after uploading a travel confirmation).
3. User sees a clear, human-readable diff of every command—including structured, field-level diffs for rich entities like **Lodging** and **Transit** (showing before/after values, newly populated fields, `planned` → `booked` status upgrades, and highlighted conflicts when a non-empty value would be overwritten).
4. User can deselect individual commands, edit command fields inline before applying, and click **Apply** or **Discard**.
5. On **Apply**, the commands execute in order (resolving `$tempId` links between created entities and attached `TripDocument`s) and the Change Set is marked `applied` with `applied_by` and timestamp.
6. On **Discard** of a `document_intake` Change Set that references an unlinked uploaded `TripDocument`, the UI offers to delete that uploaded file (default) or keep it as an unlinked Trip Document.

## Behavior

- Validation runs on every command in the bundle before any command executes; if any command is invalid, the entire application aborts cleanly with an actionable error.
- Applying an already-`applied` or `discarded` Change Set is rejected (idempotency guard).
- Pending Change Sets are badged in the navigation bar so proposals from external tools (like MCP) are easy to spot and review.
- Rich entity cards for `lodging.create`, `lodging.update`, `transit.create`, `transit.update`, and `tripDocument.update` render structured field tables with inline editing rather than raw JSON dumps, and explicitly badge conflicting non-empty fields so users can choose keep-existing vs. accept-new per field.
- The reusable Change Set Review Drawer shares the same diff, validation, and apply/discard logic as `/changes`, so a proposal started in a drawer can always be closed and finished later on `/changes` (including from another device).

## Acceptance Criteria

- [x] A Change Set renders each contained Command as a readable summary before execution.
- [x] Users can deselect commands, apply the remaining bundle, or discard the Change Set.
- [x] Invalid commands fail validation before mutating any collection.
- [x] Applied Change Sets record `applied_by` and cannot be applied twice.
- [ ] Lodging, Transit, and TripDocument commands render structured field-level diffs with inline editing and conflict callouts, both on `/changes` and in the inline Review Drawer.
- [ ] Discarding a `document_intake` Change Set prompts to delete or retain any unlinked uploaded `TripDocument` created for that proposal.

## Open Questions

- Should PocketBase execute multi-command Change Sets inside a single server-side hook transaction so partial failures roll back automatically?
