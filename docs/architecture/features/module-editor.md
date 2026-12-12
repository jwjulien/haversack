---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
depends_on:
  - 602c5f66-a2f8-4686-94fd-e2013996b97a
horizon: core
id: 85e0091d-fdd4-44ea-a9ba-2538782a4ecb
modified_by: jared
modified_on: "2026-12-12T16:45:00-05:00"
priority: high
status: completed
title: Module Editor
uses_concepts:
  - 060487ba-17b3-4ede-b283-edcb90a0d855
  - 69be84f2-4e0f-446c-b89b-9de0fcf49283
  - f5f06e59-9836-4cf1-a813-e1f7b488a516
---

# Module Editor

## Overview

Allows users to group catalog Items into reusable **Modules** (such as `Personal Essentials`, `Dog – Traveling`, `Dog – Boarding Kit`, or `Trailer Core`) without needing to touch code or duplicate item definitions.

## User Flow

1. User opens **Modules** and creates a new module with a name and description, or selects an existing module.
2. User searches the catalog to add existing items to the module, or creates a new catalog item inline and attaches it immediately.
3. User removes items from the module as needed (removing an item from a module does not delete it from the catalog).

## Behavior

- A module can contain any mix of `pack` and `task` items, including a single item when fine-grained grouping is helpful.
- The editor displays which rules currently reference the module so the user understands when it will be triggered.
- Adding an item already in the module is a no-op (no duplicate membership).

## Acceptance Criteria

- [ ] Users can create, rename, describe, and delete modules.
- [ ] Users can add existing items, create-and-add new items inline, and remove items from a module.
- [ ] Deleting a module warns if active rules reference it.
- [ ] The same item can belong to multiple modules simultaneously.

## Open Questions

- None currently.
