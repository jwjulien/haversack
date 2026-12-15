---
builds_on:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: d7e7094c-c498-433c-b00b-dc26b341c875
modified_by: jared
modified_on: "2026-12-14T19:15:00-05:00"
status: completed
title: Change Set
---

# Change Set

## Definition

A **Change Set** is a reviewable bundle of proposed Commands with a human-readable summary and diff preview. Nothing in a Change Set takes effect until a user explicitly approves and applies it.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `title` | string | Short description of the proposed change |
| `source` | enum | `user`, `post_trip_review`, `ai_assistant`, `document_intake`, or `mcp` |
| `commands` | Command[] | Ordered list of commands to execute on approval |
| `status` | enum | `proposed`, `applied`, or `discarded` |
| `created_by` | ref(User) | User or actor who initiated the proposal |
| `applied_by` | ref(User) \| null | User who approved and applied the change set |

## Behavior and Invariants

- All AI-proposed and MCP-proposed mutations must be created as `proposed` Change Sets—external assistants can never apply commands directly.
- Users can inspect every command in a Change Set, deselect or edit individual commands, then **Apply** (executing the commands transactionally) or **Discard**.
- Post-Trip Review uses the same Change Set mechanism to batch template updates (promoting forgotten items, adding conditions, removing unused items).

## Examples

- Post-trip review proposal: `[item.create("Bug Spray"), module.addItem("Trailer Core", "Bug Spray")]`.
- AI trip-planning proposal: `[trip.create("2027 Glacier National Park"), trip.setAnswers({ lodging: "tent", camp_access: "hike_in", dog: "boarding" })]`.
- Travel document intake proposal: `[transit.create("DL 100 (DTW → FLL)"), transit.create("DL 200 (FLL → DTW)"), tripDocument.update("Flight Receipt", transits: ["$leg_1", "$leg_2"])]`.
