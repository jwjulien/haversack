---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 55655aa1-83b7-494b-b15b-ae5e3bb29b92
horizon: core
id: cc3dd492-8bce-4fc5-b340-99071bb20c48
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: in-progress
title: Change Sets Review and Apply
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - d7e7094c-c498-433c-b00b-dc26b341c875
---

# Change Sets Review and Apply

## Overview

Provides a unified review-and-approval UI and backend executor for **Change Sets**—bundles of typed Commands proposed by Post-Trip Review, the future AI Planning Assistant, or the MCP Server—so complex or automated changes are always inspected before they modify data.

## User Flow

1. A workflow (such as Post-Trip Review or an AI proposal) creates a `proposed` Change Set containing one or more Commands.
2. User opens the Change Set review screen and sees a clear, human-readable diff of every command (e.g. `Create item "Bear Spray"`, `Add "Bear Spray" to module "Hike-in"`, `Create rule: when camp_access = "hike_in" → include "Hike-in"`).
3. User can deselect individual commands, edit parameters if needed, and click **Apply** or **Discard**.
4. On **Apply**, the commands execute in order and the Change Set is marked `applied` with `applied_by` and timestamp.

## Behavior

- Validation runs on every command in the bundle before any command executes; if any command is invalid, the entire application aborts cleanly with an actionable error.
- Applying an already-`applied` or `discarded` Change Set is rejected (idempotency guard).
- Pending Change Sets are badged in the navigation bar so proposals from external tools (like MCP) are easy to spot and review.

## Acceptance Criteria

- [ ] A Change Set renders each contained Command as a readable summary before execution.
- [ ] Users can deselect commands, apply the remaining bundle, or discard the Change Set.
- [ ] Invalid commands fail validation before mutating any collection.
- [ ] Applied Change Sets record `applied_by` and cannot be applied twice.

## Open Questions

- Should PocketBase execute multi-command Change Sets inside a single server-side hook transaction so partial failures roll back automatically?
