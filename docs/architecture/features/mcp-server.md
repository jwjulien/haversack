---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - cc3dd492-8bce-4fc5-b340-99071bb20c48
horizon: future
id: 66d7dd38-e419-4ff3-af9b-ee9a08f9bf98
modified_by: jared
modified_on: "2026-12-12T17:05:00-05:00"
priority: low
status: completed
title: MCP Server
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - d7e7094c-c498-433c-b00b-dc26b341c875
---

# MCP Server

## Overview

Exposes Haversack's read-only inspection tools and `proposeChangeSet` endpoint as a Model Context Protocol (MCP) server so external AI assistants (such as desktop coding agents or CLI assistants) can help plan trips and maintain templates through the same proposal-and-approval workflow.

## User Flow

1. User connects an MCP-compatible client to Haversack's MCP server using a scoped user token.
2. User asks the external assistant to analyze past trips or draft a new trip/module update.
3. The external assistant creates a `proposed` Change Set (`source = "mcp"`), which appears badged in Haversack's web UI for review and approval.

## Behavior

- Uses a **transport-agnostic core tool module** (`src/mcp/`) paired with a local **stdio** entrypoint (`mcp/stdio.ts`) so the same tool definitions and handlers can be reused later by a Streamable HTTP transport or the in-app AI Planning Assistant.
- Authenticates against PocketBase as a normal user via `HAVERSACK_PB_URL` plus `HAVERSACK_PB_TOKEN` (or `HAVERSACK_PB_EMAIL` + `HAVERSACK_PB_PASSWORD`); never uses superuser/admin credentials.
- Exposes read-only inspection tools (`search_catalog`, `list_modules`, `list_rules_and_questions`, `list_destinations_and_spots`, `list_trips`, `get_trip_detail`, `explain_trip_entry`, `list_past_review_findings`, `preview_trip_generation`, `list_change_sets`) and a single proposal-only write tool (`propose_change_set`).
- Enforces the proposal-only invariant: `propose_change_set` dry-run validates every command against the live catalog and destinations snapshot, then creates a `proposed` Change Set (`source = "mcp"`) in PocketBase. MCP clients cannot directly apply Change Sets.

## Acceptance Criteria

- [x] External MCP client can authenticate and invoke read-only catalog/trip inspection tools.
- [x] Write tools exposed via MCP create `proposed` Change Sets visible in the Haversack UI and never mutate live tables directly.

## Open Questions

- Resolved for V1: local stdio bridge (`mcp/stdio.ts`) backed by a transport-agnostic core (`src/mcp/`) so a hosted Streamable HTTP entrypoint can be added later without duplicating tool logic.
