#!/bin/bash
# ─────────────────────────────────────────────────────────────
# PostgreSQL Restore Script
# Downloads a backup from S3/R2 and restores it to the target
# database. Use with caution — this REPLACES existing data.
# ─────────────────────────────────────────────────────────────

set -euo pipefail

# Configuration
RESTORE_DIR="/tmp/db-restores"

# Required environment variables
: "${RESTORE_DATABASE_URL:?RESTORE_DATABASE_URL is required}"
: "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET is required}"

# ─────────────────────────────────────────────────────────────
# Usage
# ─────────────────────────────────────────────────────────────
usage() {
  echo "Usage: $0 [BACKUP_FILE]"
  echo ""
  echo "  BACKUP_FILE  Name of the backup file in S3 (e.g. backup-2026-04-01-030000.sql.gz)"
  echo "               If omitted, lists available backups so you can pick one."
  echo ""
  echo "Environment variables required:"
  echo "  RESTORE_DATABASE_URL  PostgreSQL connection string for the TARGET database"
  echo "  BACKUP_S3_BUCKET      S3 bucket containing the backups"
  echo ""
  echo "Examples:"
  echo "  $0                                          # List available backups"
  echo "  $0 backup-2026-04-01-030000.sql.gz          # Restore specific backup"
  exit 1
}

if [[ "${1:-}" == "--help" ]] || [[ "${1:-}" == "-h" ]]; then
  usage
fi

# ─────────────────────────────────────────────────────────────
# List available backups if no argument provided
# ─────────────────────────────────────────────────────────────
if [[ -z "${1:-}" ]]; then
  echo "=== Available Backups in s3://${BACKUP_S3_BUCKET} ==="
  echo ""
  if command -v aws &> /dev/null; then
    aws s3 ls "s3://${BACKUP_S3_BUCKET}/" --human-readable | grep "backup-" | sort -r | head -20
  elif command -v rclone &> /dev/null; then
    rclone ls "remote:${BACKUP_S3_BUCKET}/" | grep "backup-" | sort -r | head -20
  else
    echo "ERROR: Neither aws CLI nor rclone found."
    exit 1
  fi
  echo ""
  echo "Run: $0 <filename> to restore a specific backup"
  exit 0
fi

BACKUP_FILE="$1"

echo "=== PostgreSQL Restore Started ==="
echo "Backup file: ${BACKUP_FILE}"
echo "Target database: (connection string hidden)"
echo ""

# ─────────────────────────────────────────────────────────────
# Safety confirmation
# ─────────────────────────────────────────────────────────────
echo "⚠️  WARNING: This will DROP and RECREATE the target database schema."
echo "⚠️  All existing data in the target database will be REPLACED."
echo ""
read -p "Type 'yes' to confirm restore: " CONFIRM

if [[ "${CONFIRM}" != "yes" ]]; then
  echo "Restore cancelled."
  exit 0
fi

# Create restore directory
mkdir -p "${RESTORE_DIR}"

# Step 1: Download backup from S3
echo ""
echo "[1/4] Downloading backup from S3..."
if command -v aws &> /dev/null; then
  aws s3 cp "s3://${BACKUP_S3_BUCKET}/${BACKUP_FILE}" "${RESTORE_DIR}/${BACKUP_FILE}"
elif command -v rclone &> /dev/null; then
  rclone copy "remote:${BACKUP_S3_BUCKET}/${BACKUP_FILE}" "${RESTORE_DIR}/"
else
  echo "ERROR: Neither aws CLI nor rclone found."
  exit 1
fi

BACKUP_SIZE=$(du -h "${RESTORE_DIR}/${BACKUP_FILE}" | cut -f1)
echo "  Downloaded: ${BACKUP_SIZE}"

# Step 2: Verify backup integrity
echo "[2/4] Verifying backup integrity..."
if ! gzip -t "${RESTORE_DIR}/${BACKUP_FILE}"; then
  echo "ERROR: Backup file is corrupted!"
  rm -f "${RESTORE_DIR}/${BACKUP_FILE}"
  exit 1
fi
echo "  Backup verified OK"

# Step 3: Decompress backup
echo "[3/4] Decompressing backup..."
gunzip -k "${RESTORE_DIR}/${BACKUP_FILE}"
SQL_FILE="${RESTORE_DIR}/${BACKUP_FILE%.gz}"

# Step 4: Restore to database
echo "[4/4] Restoring to target database..."
psql "${RESTORE_DATABASE_URL}" < "${SQL_FILE}"

echo ""
echo "=== Restore completed successfully ==="
echo "Backup: ${BACKUP_FILE}"
echo "Size: ${BACKUP_SIZE}"

# Clean up local temp files
rm -f "${RESTORE_DIR}/${BACKUP_FILE}" "${SQL_FILE}"

echo ""
echo "Post-restore checklist:"
echo "  1. Verify application health: curl <app-url>/health"
echo "  2. Check database connectivity from app"
echo "  3. Run Prisma migrations if needed: npx prisma migrate deploy"
echo "  4. Verify data integrity with spot checks"
