---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 80282248-ce3d-4276-ba35-14092e9ba398
  - cc3dd492-8bce-4fc5-b340-99071bb20c48
horizon: next
id: 665076ef-4efb-41e0-893b-8e78046b3ba8
modified_by: jared
modified_on: "2026-12-12T17:30:00-05:00"
priority: medium
status: completed
title: AI Planning Assistant
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - 5d40e491-1480-40c8-878a-07071727c1ab
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
  - d7e7094c-c498-433c-b00b-dc26b341c875
  - da01d8f4-da35-4be1-a1d0-1920a4fe12a4
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
---

# AI Planning Assistant

## Overview

Adds an optional, server-proxied Gemini chat panel inside Haversack to brainstorm future trips, inspect existing templates, explain why items appeared on a list, and propose new trips, items, modules, or rules as reviewable **Change Sets**—never mutating data without explicit user approval.

## User Flow

1. User clicks the bottom-right **Assistant** FAB from any page to open the docked chat window (with automatic context of the current trip or destination if viewing one).
2. In the chat window's **Settings** view, each user can optionally save their own Google AI Studio Gemini API key and preferred model (user-scoped server-side BYOK, synced across devices).
3. In the **Chat** view, the user brainstorms an upcoming trip or template improvement (e.g. *"We're thinking about a 5-day hike-in trip in September while boarding the dog—what am I missing?"*).
4. The assistant calls Haversack's shared read-only inspection tools (`src/mcp/tools.ts`) to search catalog/modules/rules, inspect trips/itineraries, explain trip entries, preview packing generation, and review past `added_late`/`skipped` findings.
5. When the user asks for changes or a drafted trip/destination/spot, the assistant invokes `propose_change_set` and renders an inline **Proposed Change Set** card linking straight to `/changes` for explicit user approval.
6. Users can switch between, create, or delete their own synced chat sessions from the chat window's **Sessions** view.

## Behavior

- **User-scoped server-side BYOK:** Each user's Gemini API key is stored in a server-locked `ai_settings` collection in PocketBase and proxied through authenticated `/api/haversack/ai/*` hooks (`x-goog-api-key` header); the raw key is never returned to the client bundle or shared with other users.
- **Synced per-user sessions:** Conversations persist in a user-scoped `ai_sessions` PocketBase collection (`user = @request.auth.id`).
- **Shared tool layer:** Reuses all 10 read-only tools and the proposal-only `propose_change_set` tool from `src/mcp/tools.ts`; the assistant has no permission to apply Change Sets directly.
- **Strictly optional:** Every capability in Haversack remains 100% usable without configuring an API key or opening chat.

## Acceptance Criteria

- [x] App functions with zero errors when no Gemini API key is configured (assistant UI stays hidden or clearly marked unconfigured).
- [x] Assistant can query catalog/modules/rules and explain which rule/module produced a given trip entry.
- [x] Any write requested in chat creates a `proposed` Change Set that requires explicit user approval before modifying data.
- [x] Gemini API key is never transmitted to or stored in the client bundle.

## Open Questions

- Resolved: Conversation history is persisted per user in PocketBase (`ai_sessions`, owner-scoped) so sessions sync across desktop and phone while remaining private to each user.
