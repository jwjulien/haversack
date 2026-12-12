---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 80282248-ce3d-4276-ba35-14092e9ba398
  - cc3dd492-8bce-4fc5-b340-99071bb20c48
horizon: next
id: 665076ef-4efb-41e0-893b-8e78046b3ba8
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: medium
status: planned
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

1. User opens the **Assistant** drawer and discusses an upcoming trip or template improvement (e.g. *"We're thinking about a 5-day hike-in trip in September while boarding the dog—what am I missing?"*).
2. The assistant calls read-only tools to search items/modules, inspect rules, and review past trips' `added_late` and `skipped` history.
3. When the user asks it to make changes or draft a trip, the assistant emits a `proposed` **Change Set** card inline in the chat.
4. User clicks **Review Change Set**, inspects the exact commands, and chooses **Apply**, edit, or **Discard**.

## Behavior

- **Server-side API key:** The Gemini API key lives only on the server (PocketBase hook or lightweight sidecar); it is never exposed to the browser.
- **Read-only query tools:** `searchCatalog`, `listModules`, `listRules`, `explainTripEntry`, `listPastReviewFindings`.
- **Proposal-only writes:** The assistant can only create `proposed` Change Sets via the shared Command schema; it has no permission to execute commands directly.
- **Strictly optional:** Every capability in Haversack remains 100% usable without configuring an API key or opening chat.

## Acceptance Criteria

- [ ] App functions with zero errors when no Gemini API key is configured (assistant UI stays hidden or clearly marked unconfigured).
- [ ] Assistant can query catalog/modules/rules and explain which rule/module produced a given trip entry.
- [ ] Any write requested in chat creates a `proposed` Change Set that requires explicit user approval before modifying data.
- [ ] Gemini API key is never transmitted to or stored in the client bundle.

## Open Questions

- Should conversation history be persisted per trip in PocketBase or kept ephemeral per session?
