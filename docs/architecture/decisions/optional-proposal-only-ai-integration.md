---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: 2c0b4986-bf65-42a6-a37b-c1fbc447eb55
modified_by: jared
modified_on: "2026-12-14T19:15:00-05:00"
related_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - d7e7094c-c498-433c-b00b-dc26b341c875
related_features:
  - 665076ef-4efb-41e0-893b-8e78046b3ba8
  - 66d7dd38-e419-4ff3-af9b-ee9a08f9bf98
  - 9c14b071-d29f-4418-a27a-e3479be5ea69
  - cc3dd492-8bce-4fc5-b340-99071bb20c48
title: Optional Proposal-Only AI Integration
---

# Optional Proposal-Only AI Integration

## Context

An AI assistant (powered by Gemini) is appealing for brainstorming upcoming vacations, spotting forgotten gear from past trip reviews, and drafting new rules or trips. However, the core app must never require AI to operate, and an AI must never silently alter packing templates or trip data.

## Decision

1. Design Haversack so all features work 100% natively without AI; ship the **Command** and **Change Set** foundation in V1 and add the Gemini chat panel in a subsequent phase.
2. Restrict AI assistants (both in-app chat and future MCP clients) to **read-only inspection tools** plus **creating `proposed` Change Sets** that require explicit user approval in the UI.
3. Store API keys strictly server-side using **user-scoped BYOK** in PocketBase: each user can save their own Google AI Studio Gemini API key into a server-only `ai_settings` collection (locked from direct client reads) proxied via authenticated PocketBase hooks (`/api/haversack/ai/*`). Keys follow the user across devices, are never exposed back to the browser, and are never shared across household accounts.

## Consequences

- **Positive:** Safe human-in-the-loop workflow; zero risk of hallucinated template edits going unnoticed.
- **Positive:** Zero vendor lock-in or runtime failure when AI is unconfigured.
- **Negative:** Requires maintaining a separate Gemini API key (free tier or pay-per-use) when enabling chat.

## Alternatives Considered

- **Direct AI writes with undo:** Riskier for complex rule/module edits and harder to audit.
- **AI-first UI replacing manual editors:** Rejected; users must always have direct, deterministic control.
