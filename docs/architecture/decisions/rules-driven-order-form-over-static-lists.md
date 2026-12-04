---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: ee8a6147-c5b2-49be-ba81-ddfdfdde945c
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_concepts:
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
  - cf913b29-7609-46f7-8dc1-5a51e8d7142c
  - da01d8f4-da35-4be1-a1d0-1920a4fe12a4
  - efd47bfb-3cf4-4722-a5f9-3de283cd73e9
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
related_features:
  - 55655aa1-83b7-494b-b15b-ae5e3bb29b92
  - 80282248-ce3d-4276-ba35-14092e9ba398
  - 85e0091d-fdd4-44ea-a9ba-2538782a4ecb
title: Rules-Driven Order Form Over Static Lists
---

# Rules-Driven Order Form Over Static Lists

## Context

Static Markdown templates broke down as trip permutations grew: tenting alone required four files for solo/couple × rustic/modern, and adding dog arrangements (traveling vs. boarding with family), car vs. hike-in access, or trip length causes a combinatorial explosion. Duplicating items across templates also caused updates to drift and items to be forgotten.

## Decision

Model packing configuration as a canonical **Item** catalog grouped into reusable **Modules**, driven by a user-configurable **Order Form** of **Questions** and structured **Rules** (which can target either a Module or a single Item directly, and evaluate both answers and **Derived Variables**). Generating a trip produces a single deduplicated flat list that can be viewed in multiple ways.

## Consequences

- **Positive:** Handles arbitrary combinations of travel choices without duplicating items or maintaining dozens of static templates.
- **Positive:** Single-item rules and single-item modules both work cleanly for fine-grained control.
- **Negative:** Requires building a clear, approachable visual rule and question editor so maintenance stays effortless.

## Alternatives Considered

- **Static per-category Markdown templates:** Unmaintainable once multiple orthogonal choices interact.
- **Simple flat checklist apps (e.g. Google Keep):** Too rigid; no conditional composition or deduplication.
