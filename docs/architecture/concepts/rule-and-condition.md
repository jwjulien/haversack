---
builds_on:
  - 2f0d06cb-e82c-4e38-99cd-5a8e2b6d6f98
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
  - cf913b29-7609-46f7-8dc1-5a51e8d7142c
  - efd47bfb-3cf4-4722-a5f9-3de283cd73e9
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: da01d8f4-da35-4be1-a1d0-1920a4fe12a4
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Rule and Condition
---

# Rule and Condition

## Definition

A **Rule** connects a structured **Condition** (evaluated against order-form answers and Derived Variables) to an outcome: including a Module, including a single Item directly, setting the trip's active Setup, or overriding an item's quantity.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `name` | string | Optional human-readable label for the rule |
| `when` | JSON \| null | Condition AST (`all`, `any`, `not`, comparisons); `null` means "always match" |
| `include_module` | ref(Module) \| null | Module to include when the condition matches |
| `include_item` | ref(Item) \| null | Single item to include directly when the condition matches |
| `set_setup` | ref(Setup) \| null | Setup to activate when the condition matches |
| `qty_override` | string \| null | Optional quantity expression overriding the item's default `qty_expr` |
| `enabled` | boolean | Allows temporarily disabling a rule without deleting it |

## Behavior and Invariants

- Conditions are stored as structured JSON and authored via a visual dropdown builder—users never hand-write raw JSON or expression syntax.
- Supported operators: `eq`, `neq`, `in`, `not_in`, `contains`, `gt`, `gte`, `lt`, `lte`, `is_true`, `is_false`.
- A rule must specify at least one action (`include_module`, `include_item`, or `set_setup`).
- If multiple matching rules specify `set_setup`, deterministic precedence (rule order or explicit user selection on the trip) resolves the conflict.

## Examples

- Always include `Personal Essentials`: `when: null`, `include_module: "Personal Essentials"`.
- Dog traveling: `when: { "q": "dog", "eq": "travel" }`, `include_module: "Dog – Traveling"`.
- Long trip mail hold: `when: { "var": "duration_days", "gt": 4 }`, `include_item: "Schedule Mail Hold"`.
- Trailer setup: `when: { "q": "lodging", "eq": "trailer" }`, `set_setup: "Trailer"`, `include_module: "Trailer Core"`.
