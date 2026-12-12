---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - cc3dd492-8bce-4fc5-b340-99071bb20c48
horizon: future
id: 66d7dd38-e419-4ff3-af9b-ee9a08f9bf98
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: low
status: planned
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

- Reuses the exact same read-only query layer and Command / Change Set contract as the in-app AI Planning Assistant.
- Enforces the same proposal-only rule: MCP clients cannot directly apply Change Sets.

## Acceptance Criteria

- [ ] External MCP client can authenticate and invoke read-only catalog/trip inspection tools.
- [ ] Write tools exposed via MCP create `proposed` Change Sets visible in the Haversack UI and never mutate live tables directly.

## Open Questions

- Transport choice: local stdio bridge against the PocketBase API vs. streamable HTTP endpoint hosted alongside PocketBase.
