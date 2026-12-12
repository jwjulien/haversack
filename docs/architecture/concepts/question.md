---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
id: efd47bfb-3cf4-4722-a5f9-3de283cd73e9
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
status: completed
title: Question
---

# Question

## Definition

A **Question** is a user-configurable prompt displayed on the trip **Order Form**. Answers to questions capture the specific parameters of a trip (such as lodging style, dog arrangement, or activities) and drive rule evaluation.

## Fields

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier |
| `key` | string | Stable machine-readable key referenced by rules and quantity expressions (e.g. `dog`, `lodging`) |
| `label` | string | Human-readable prompt shown on the order form |
| `type` | enum | `bool`, `single`, `multi`, or `number` |
| `options` | array | Allowed `{ value, label }` choices for `single` and `multi` questions |
| `default_value` | any | Optional default answer for new trips |
| `order` | number | Display order on the order form |
| `show_when` | JSON \| null | Optional condition controlling when this follow-up question is visible |
| `suggest_from` | JSON \| null | Optional array of itinerary suggestion rules mapping Place/Lodging `attributes`, `Lodging.kind`, or `Transit.mode` to a suggested answer |

## Behavior and Invariants

- `key` must be unique and URL/identifier-safe (`[a-z][a-z0-9_]*`).
- When `show_when` evaluates to false, the question is hidden on the order form and its answer is treated as unset during rule evaluation.
- Deleting or renaming a `key` that is referenced by active rules must warn the user or be blocked until references are updated.
- `suggest_from` rules never silently overwrite user answers; instead, the Trip Order Form highlights matching itinerary suggestions (with provenance) for one-click apply or per-trip override.

## Examples

- `dog` (`single`): `none` ("No dog"), `travel` ("Traveling with us"), `boarding` ("Staying with family")
- `lodging` (`single`): `trailer`, `tent`, `hotel`, `cruise`
- `camp_access` (`single`, `show_when: lodging == "tent"`): `car` ("Car camping"), `hike_in` ("Hike-in")
