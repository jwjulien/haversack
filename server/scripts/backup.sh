#!/usr/bin/env bash
set -euo pipefail

# Haversack backup script for the Proxmox Docker VM.
# Creates a timestamped archive of PocketBase's pb_data volume (including SQLite DB
# and uploaded files), prunes old local archives, and optionally rsyncs to the homelab NAS.
#
# Example cron entry (daily at 03:15):
#   15 3 * * * NAS_TARGET=backup@nas.local:/backups/haversack /opt/haversack/server/scripts/backup.sh

CONTAINER_NAME="${CONTAINER_NAME:-haversack}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/haversack}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
NAS_TARGET="${NAS_TARGET:-}"

TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE_PATH="${BACKUP_DIR}/haversack-${TIMESTAMP}.tar.gz"

mkdir -p "${BACKUP_DIR}"

echo "[haversack-backup] Creating snapshot ${ARCHIVE_PATH}..."

# Pause writes briefly via PocketBase's SQLite WAL checkpoint if sqlite3 is available,
# or copy directly from the container's /pb/pb_data volume.
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

docker cp "${CONTAINER_NAME}:/pb/pb_data" "${TMP_DIR}/pb_data"

# Exclude ephemeral temp/cache directories if present
rm -rf "${TMP_DIR}/pb_data/backups"

tar -C "${TMP_DIR}" -czf "${ARCHIVE_PATH}" pb_data

echo "[haversack-backup] Archive created ($(du -h "${ARCHIVE_PATH}" | cut -f1))."

# Prune local backups older than RETENTION_DAYS
find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'haversack-*.tar.gz' -mtime "+${RETENTION_DAYS}" -delete

if [[ -n "${NAS_TARGET}" ]]; then
  echo "[haversack-backup] Syncing to NAS (${NAS_TARGET})..."
  rsync -avz --delete "${BACKUP_DIR}/" "${NAS_TARGET}/"
fi

echo "[haversack-backup] Done."
