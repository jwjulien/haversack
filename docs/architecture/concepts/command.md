---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: 060487ba-17b3-4ede-b283-edcb90a0d855
modified_by: jared
modified_on: "2026-12-12T17:05:00-05:00"
status: completed
title: Command
---

# Command

## Definition

A **Command** is a typed, atomic domain mutation (such as `createItem`, `addItemToModule`, `createRule`, or `createTrip`) that encapsulates validation and persistence logic. Both the web UI and future integrations (AI assistant, MCP server) mutate state exclusively through commands.

## Fields

| Field | Type | Description |
|---|---|---|
| `type` | string | Discriminated command name (e.g. `item.create`, `module.addItem`, `rule.create`) |
| `payload` | object | Strongly typed input parameters validated before execution |
| `summary` | string | Human-readable description shown in change-set previews and audit logs |

## Behavior and Invariants

- Every write operation in the application is expressible as one or more commands.
- Commands validate their inputs and preconditions before touching storage.
- Commands are serializable to JSON so they can be bundled into a Change Set, previewed as a diff, and applied or discarded as a unit.

## Examples

- `{ type: "item.create", payload: { name: "Bear Spray", kind: "pack" } }`
- `{ type: "module.addItem", payload: { moduleId: "...", itemId: "..." } }`
- `{ type: "destination.create", payload: { tempId: "$dest_1", name: "Glacier National Park" } }`
- `{ type: "spot.create", payload: { destination: "$dest_1", name: "Going-to-the-Sun Road", category: "activity" } }`
- `{ type: "trip.create", payload: { name: "2027 Glacier National Park", start: "2027-07-10", end: "2027-07-17", destinations: ["$dest_1"], answers: { lodging: "tent" }, generate_list: true } }`
