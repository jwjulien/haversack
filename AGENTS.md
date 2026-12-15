# Haversack — Agent & Contributor Guide

This repository follows a **documents-first, spec-driven development** workflow. Specifications live in `docs/architecture/` and are edited with **Schemor**.

## Working Agreement

1. **Read specs before coding.** Before implementing or modifying any behavior, read the relevant `docs/architecture/features/*.md`, `docs/architecture/concepts/*.md`, and `docs/architecture/decisions/*.md` files.
2. **Propose doc updates before behavior changes.** If a design or requirement changes, update the relevant concept, feature, or decision doc first (or alongside the code) so the specs remain the source of truth.
3. **Acceptance criteria drive tests.** Each feature document's **Acceptance Criteria** section maps directly to automated unit/integration tests or manual verification steps.
4. **Reference features in commits.** Mention the relevant feature slug(s) or ADR title(s) in commit messages when implementing or changing behavior.

## Schemor Documentation Rules

- **Tables:** `concepts`, `features`, and `decisions` under `docs/architecture/`, each with its own `<table_name>.schema.json`.
- **One-way relationship hierarchy** (never add reciprocal backlinks; report generators derive backlinks automatically):
  - `decisions` → `related_features` (`features`), `related_concepts` (`concepts`), `supersedes` (`decisions`)
  - `features` → `depends_on` (`features`), `uses_concepts` (`concepts`)
  - `concepts` → `builds_on` (`concepts`)
- **Filenames:** Lowercase slug derived from `title` (`<title-slug>.md`). Never rename a document without keeping its `title` and filename in sync.
- **UUIDs:** Every document has an immutable UUIDv4 `id`. All cross-document links use UUIDs.
- **Alphabetical key sorting:** Keep JSON schema keys and YAML frontmatter keys strictly sorted alphabetically (`a` → `z`) so diffs stay clean and match Schemor's serializer.
- **System metadata:** `created_by`, `created_on`, `id`, `modified_by`, `modified_on`, `title` are required on every document.

## SolidJS & UI Guardrails

- **Editable lists (`<Index>` over `<For>`):** Never render editable `<input>`, `<textarea>`, or `<select>` controls inside `<For each={list()}>` when edits replace item objects (`prev.map(...)`). `<For>` keys by object reference and tears down/recreates the input DOM node on every keystroke (causing 1-character focus loss). Use `<Index each={list()}>` (passing item accessors `item()`) or `createStore` for editable lists.
- **Dynamic `<select>` options:** Always set `selected={opt.value === current()}` on `<option>` elements inside `<For>`/`<Index>` (in addition to `value={current()}` on `<select>`), so async or post-save option list refreshes never snap the dropdown back to option 0.
- **Theme tokens & form controls:** Use tokens from `src/styles/tokens.css` (`--bg-canvas`, `--bg-surface`, `--bg-surface-elevated`, `--border-subtle`, `--border-strong`, `--text-primary`, `--text-secondary`, `--accent-primary`, `--accent-warm`, `--danger`) and `.select-input` for `<select>` elements—never invent variable names with hardcoded `#ffffff` fallbacks.
- **Editable modals & drawers:** Do not dismiss editable modals/drawers on backdrop click; register dirty state with `registerUnsavedForm` and guard explicit close/navigation actions with `guardNavigation` (`src/lib/unsaved-guard.ts`).
