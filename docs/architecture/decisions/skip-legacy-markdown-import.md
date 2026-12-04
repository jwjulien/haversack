---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: 448ca060-e6a1-48b5-ab4d-afd201fe260c
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_features:
  - 602c5f66-a2f8-4686-94fd-e2013996b97a
  - 85e0091d-fdd4-44ea-a9ba-2538782a4ecb
title: Skip Legacy Markdown Import
---

# Skip Legacy Markdown Import

## Context

Twenty-eight archived trip zips and four Mercurial Markdown template trees exist under `C:\Hobbies\Vacations`. Importing them into Haversack would require fuzzy item-name deduplication, heuristic location extraction, and manual cleanup because static checklists do not map cleanly to the new setup-aware, rules-driven module architecture.

## Decision

Do **not** build a legacy Markdown importer. Start Haversack with a clean catalog and author items, locations, setups, modules, questions, and rules fresh inside the app (referencing the archived Markdown files manually as inspiration when needed). Keep `C:\Hobbies\Vacations\Haversack` self-contained without reading parent archive folders.

## Consequences

- **Positive:** Eliminates a complex, throwaway parsing and migration milestone from V1.
- **Positive:** Produces a cleaner, intentionally structured catalog tailored to the new rules and setup model.
- **Negative:** Historical frequency stats from pre-Haversack trips will not be populated automatically.

## Alternatives Considered

- **Automated Markdown & zip archive importer:** High effort and brittle heuristics for a one-time migration whose output would still need heavy manual cleanup.
