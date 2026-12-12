---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 602c5f66-a2f8-4686-94fd-e2013996b97a
  - 85e0091d-fdd4-44ea-a9ba-2538782a4ecb
horizon: core
id: 55655aa1-83b7-494b-b15b-ae5e3bb29b92
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: completed
title: Order Form and Rule Editor
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - 2f0d06cb-e82c-4e38-99cd-5a8e2b6d6f98
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
  - cf913b29-7609-46f7-8dc1-5a51e8d7142c
  - da01d8f4-da35-4be1-a1d0-1920a4fe12a4
  - efd47bfb-3cf4-4722-a5f9-3de283cd73e9
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
---

# Order Form and Rule Editor

## Overview

Provides a visual, no-code editor for configuring the **Order Form** questions (including conditional follow-up questions) and the **Rules** that translate answers and derived trip variables into included modules, single items, setups, and quantity overrides.

## User Flow

1. In the **Questions** tab, the user adds, edits, and reorders order-form questions (`bool`, `single`, `multi`, `number`), defines options, optionally attaches a `show_when` condition, and optionally configures **Itinerary Auto-Suggestions** (`suggest_from`) mapping Place/Lodging attributes, Lodging kinds, or Transit modes to suggested answers.
2. In the **Rules** tab, the user creates a rule using a visual condition builder (dropdowns for Question or Derived Variable, operator, and value; combinable with `ALL` / `ANY` groups).
3. The user picks the rule's outcome: include a Module, include a single Item directly, set the active Setup, and/or set a quantity override.
4. User can toggle a rule's `enabled` switch without deleting it.

## Behavior

- Conditions are stored as structured JSON ASTs and rendered as readable plain-English summaries in the rule list (e.g. `When dog = "travel" AND duration_days > 4 → Include "Dog – Traveling"`).
- The condition builder constrains operators and value inputs based on the selected question/variable type (e.g. option dropdown for `single`, numeric input for `duration_days`).
- A built-in "Test / Simulator" drawer lets the user pick sample answers and dates to verify which rules fire without creating a trip.

## Acceptance Criteria

- [ ] Users can create, reorder, and configure `bool`, `single`, `multi`, and `number` questions with optional `show_when` conditions.
- [ ] Users can configure optional itinerary auto-suggestion rules (`suggest_from`) on `bool`, `single`, and `multi` questions using Place/Lodging attributes (with key auto-suggestions), Lodging kinds, or Transit modes.
- [ ] Users can author nested `ALL`/`ANY` rules referencing both Question answers and Derived Variables without writing raw JSON.
- [ ] A rule can target a Module, a single Item, a Setup, or a combination thereof.
- [ ] Disabled rules are preserved in storage but skipped during list generation.
- [ ] The simulator accurately previews matching rules and resolved setup for arbitrary test inputs.

## Open Questions

- Should we support dragging rules to control `set_setup` precedence, or use an explicit priority number?
