---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: a26dd708-d747-4650-acfb-503451f4defb
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
title: Docs-First Spec-Driven Development with Schemor
---

# Docs-First Spec-Driven Development with Schemor

## Context

Haversack is a solo-maintained personal project built in collaboration with AI coding assistants. Without lightweight, structured specifications, architectural intent drifts across sessions and features lose alignment with the underlying domain model. At the same time, heavy enterprise documentation (separate use-case and granular requirement tables) adds overhead that slows down a single developer.

## Decision

1. Maintain architecture and specifications in `docs/architecture/` as a **Schemor** project before writing application code.
2. Use three document tables: **`concepts`** (domain vocabulary and data model), **`features`** (capabilities, user flows, and testable acceptance criteria), and **`decisions`** (ADRs).
3. Enforce a strict **one-way relationship hierarchy** using immutable UUID references (`decisions` → `features`/`concepts`, `features` → `concepts`/`features`, `concepts` → `concepts`), letting future report generators compute backlinks automatically.
4. Omit separate `use-cases` and `requirements` tables; embed concise User Flows and Acceptance Criteria checklists directly inside each feature document.

## Consequences

- **Positive:** Both human and AI contributors share an unambiguous, schema-validated source of truth that stays small enough to maintain.
- **Positive:** One-way links prevent stale reciprocal references and keep Git diffs focused.
- **Negative:** Requires discipline to update docs before or alongside behavior changes.

## Alternatives Considered

- **Ad-hoc README/notes:** Too unstructured for multi-session AI-assisted development.
- **Full 5-table SDD (`use-cases`, `requirements`, `components`, `views`, `decisions`):** Too granular for a solo personal app.
