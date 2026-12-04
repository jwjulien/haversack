---
created_by: jared
created_on: "2026-12-04T14:05:00-05:00"
decision_status: accepted
id: c898ddf5-0762-4244-b731-59465074ddfa
modified_by: jared
modified_on: "2026-12-04T14:05:00-05:00"
related_features:
  - 4180fc5c-5902-4942-b72f-06ea43c4cc26
  - 8a57b31f-02c7-4130-b2b0-18627d3f9f07
  - 90eacd9a-e88d-48df-adbc-606a3caf8287
title: Docker Deployment Behind Apache Reverse Proxy
---

# Docker Deployment Behind Apache Reverse Proxy

## Context

The homelab already runs an existing Proxmox VM hosting Docker containers (such as `rtl_433`), an Apache server terminating TLS for multiple subdomains, and a separate homelab PC acting as a NAS. Embedding the app inside Home Assistant via ingress/iframe was considered to avoid creating another subdomain, but breaks clean PWA installation and service worker scoping.

## Decision

Deploy Haversack via **Docker Compose** on the existing Proxmox Docker VM, expose it on a dedicated subdomain reverse-proxied through **Apache** (with TLS and unbuffered SSE passthrough for PocketBase realtime), and replicate periodic backups of `pb_data` to the separate homelab NAS. Do not host Haversack behind Home Assistant.

## Consequences

- **Positive:** Clean container isolation, predictable upgrades, and full PWA installability on Android and desktop.
- **Positive:** Reuses existing Proxmox Docker VM, Apache TLS setup, and NAS backup hardware with zero new infrastructure.
- **Negative:** Requires one additional Apache virtual host and DNS/TLS entry.

## Alternatives Considered

- **Home Assistant ingress / iframe panel:** Interferes with PWA service workers, standalone install, and couples app auth to HA internals.
- **PM2 on bare metal:** Less isolated than Docker and harder to reproduce cleanly.
