---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: 060487ba-17b3-4ede-b283-edcb90a0d855
modified_by: jared
modified_on: "2026-12-14T19:15:00-05:00"
status: completed
title: Command
---

# Command

## Definition

A **Command** is a typed, atomic domain mutation (such as `item.create`, `module.addItem`, `rule.create`, `trip.create`, `lodging.create`, `transit.create`, or `tripDocument.update`) that encapsulates validation and persistence logic. Both the web UI and integrations (AI assistant, document intake, MCP server) mutate state through typed commands.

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
- Commands support `$tempId` chaining within a single Change Set (e.g., creating a `Trip`, creating multiple `Transit` legs referencing `"$trip_1"`, and updating an uploaded `TripDocument` to link all `"$transit_1"`..`"$transit_4"` records).

## Supported Trip Logistics Commands

In addition to catalog, module, question, rule, destination, spot, and trip creation commands, the command layer supports first-class trip logistics mutations:

- `lodging.create` / `lodging.update` — Create or patch a Trip **Lodging** stay (supports `tempId` for chaining and partial updates that preserve untouched fields).
- `transit.create` / `transit.update` — Create or patch a Trip **Transit** leg (supports `tempId`, `sort_order`, and optional `from_lodging`/`to_lodging` references).
- `tripDocument.update` — Update metadata (`title`, `category`, `confirmation_code`, `notes`) and multi-relation links (`lodgings`, `transits`, `visits`) on an uploaded **Trip Document**.

## Examples

- `{ type: "item.create", payload: { name: "Bear Spray", kind: "pack" } }`
- `{ type: "module.addItem", payload: { moduleId: "...", itemId: "..." } }`
- `{ type: "destination.create", payload: { tempId: "$dest_1", name: "Glacier National Park" } }`
- `{ type: "spot.create", payload: { destination: "$dest_1", name: "Going-to-the-Sun Road", category: "activity" } }`
- `{ type: "trip.create", payload: { name: "2027 Glacier National Park", start: "2027-07-10", end: "2027-07-17", destinations: ["$dest_1"], answers: { lodging: "tent" }, generate_list: true } }`
- `{ type: "lodging.update", payload: { id: "lodg_123", status: "booked", confirmation_number: "RES-48210", check_in_time: "15:00", check_out_time: "10:30" } }`
- `{ type: "transit.create", payload: { tempId: "$leg_1", trip: "trip_123", mode: "flight", title: "Delta DL 100 (DTW → FLL)", status: "booked", departure_date: "2027-02-26", origin_name: "DTW", destination_name: "FLL", carrier: "Delta Air Lines", reference_number: "ABC123", sort_order: 1 } }`
- `{ type: "tripDocument.update", payload: { id: "doc_123", title: "Delta Flight Receipt", category: "transport", confirmation_code: "ABC123", transits: ["$leg_1", "$leg_2"] } }`
