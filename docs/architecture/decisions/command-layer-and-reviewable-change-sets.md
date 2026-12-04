---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: 04e1e4b9-14b5-4220-a343-06e132c14db4
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - d7e7094c-c498-433c-b00b-dc26b341c875
related_features:
  - 665076ef-4efb-41e0-893b-8e78046b3ba8
  - 66d7dd38-e419-4ff3-af9b-ee9a08f9bf98
  - cc3dd492-8bce-4fc5-b340-99071bb20c48
  - fb9eb961-c1f1-40ce-844e-70cd76f5dfd3
title: Command Layer and Reviewable Change Sets
---

# Command Layer and Reviewable Change Sets

## Context

Haversack will support both direct UI editing and multi-step proposed changes—starting with Post-Trip Review in V1 and expanding to an in-app AI Planning Assistant and MCP Server later. Without a unified mutation boundary, UI code and AI tools would diverge in validation and behavior.

## Decision

Route domain mutations through a typed **Command** layer (`item.create`, `module.addItem`, `rule.create`, `trip.create`, `trip.setAnswers`, etc.) and introduce **Change Sets** as serializable, reviewable bundles of commands that can be previewed as a diff and applied or discarded atomically.

## Consequences

- **Positive:** Post-Trip Review, the AI assistant, and future MCP integrations all share one validated write path.
- **Positive:** Users always get a clear diff preview before multi-step template or trip changes take effect.
- **Negative:** Adds a small amount of upfront TypeScript command schema boilerplate in V1.

## Alternatives Considered

- **Direct PocketBase SDK writes scattered across components:** Harder to validate consistently and forces building a separate mutation layer when adding AI/MCP.
