# Haversack Server (PocketBase + Docker + Apache)

Single-container backend and static PWA hosting for Haversack.

## Contents

- `pb_migrations/` — PocketBase JavaScript migrations configuring `users` and creating core V1 collections (`setups`, `locations`, `items`, `item_locations`, `modules`, `questions`, `rules`, `trips`, `trip_entries`) with collection access rules.
- `pb_hooks/main.pb.js` — Automatically stamps `updated_by` on `trip_entries` mutations.
- `Dockerfile` — Multi-stage build compiling the SolidJS PWA into `/pb/pb_public` alongside PocketBase.
- `docker-compose.yml` — Single-container Compose stack with persistent `haversack_pb_data` volume and healthcheck.
- `apache/haversack.conf` — Apache TLS reverse proxy template with unbuffered SSE passthrough on `/api/realtime`.
- `scripts/backup.sh` — Timestamped `pb_data` backup script with retention pruning and optional `rsync` to the homelab NAS.

## Local Development (Without Docker)

1. Download PocketBase v0.43.0+ and place `pocketbase` / `pocketbase.exe` in the repo root (gitignored).
2. Start PocketBase using the repo's migrations and hooks:
   ```sh
   ./pocketbase serve --migrationsDir=server/pb_migrations --hooksDir=server/pb_hooks
   ```
3. In another terminal, run the Vite dev server (proxies `/api` and `/_/` to `http://127.0.0.1:8090`):
   ```sh
   npm run dev
   ```
4. Open `http://127.0.0.1:8090/_/` to create the initial superuser and provision household user accounts in the `users` collection (public sign-up is disabled).

## Production Deployment (Docker Compose)

From the `server/` directory on the Proxmox Docker VM:

```sh
docker compose up -d --build
```

Data persists in the `haversack_pb_data` Docker volume across restarts and image rebuilds.
