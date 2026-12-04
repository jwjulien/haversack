---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: 8186f229-5e6f-4323-b323-04c5313b677b
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
title: Use Git for Version Control
---

# Use Git for Version Control

## Context

Earlier vacation Markdown templates used Mercurial (`hg`), with separate repositories per template folder. Modern tooling, Schemor's Git integration, and AI assistant workflows all center around Git.

## Decision

Initialize Haversack as a single **Git** repository (default branch `main`) housed in `C:\Hobbies\Vacations\Haversack`.

## Consequences

- **Positive:** Seamless integration with Schemor, editors, CI/CD, and AI tools.
- **Positive:** Single repository tracks specs, frontend, PocketBase migrations, and deployment configuration together.
- **Negative:** None; Mercurial is no longer used for new projects.

## Alternatives Considered

- **Mercurial:** Deprecated for new personal projects and less supported by modern tooling.
