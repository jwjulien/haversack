---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: 9980c6c7-2b08-4ed3-9809-0cc53eaecd39
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_concepts:
  - 5d40e491-1480-40c8-878a-07071727c1ab
related_features:
  - e75c5103-14d6-47cb-b913-65e0583c67a6
title: PocketBase Built-In Authentication
---

# PocketBase Built-In Authentication

## Context

An older custom homelab auth server (`auth.exsystems.net`) exists from an earlier learning experiment, but its discovery metadata lacks modern OIDC requirements (`openid` scope, PKCE, signing algorithm declarations) and maintaining a bespoke SSO provider is unnecessary for a two-user household app.

## Decision

Use **PocketBase's built-in authentication** (email/password with optional OTP/MFA) for Haversack users (Jared and Lani), with public sign-up disabled. Do not integrate the legacy custom auth provider. If a standards-compliant OIDC provider (such as Pocket ID) is adopted in the future, it can be enabled in PocketBase configuration without changing application code.

## Consequences

- **Positive:** Zero external auth dependencies; fast, secure setup and a practical way to learn PocketBase.
- **Positive:** Future OIDC adoption remains a configuration change rather than a rewrite.
- **Negative:** Users maintain a separate password for Haversack unless an OIDC provider is configured later.

## Alternatives Considered

- **Legacy custom OAuth2 server:** Outdated flows, missing OIDC standards, high maintenance burden.
- **Home Assistant authentication:** Tightly coupled to HA internals and incompatible with standalone PWA hosting.
