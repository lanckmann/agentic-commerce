#!/bin/bash
# ─────────────────────────────────────────────────────────────
# PostgreSQL Backup Script
# Performs daily backups with compression, uploads to S3/R2,
# and cleans up backups older than 30 days.
# ─────────────────────────────────────────────────────────────

set -euo pipefail

# Configuration
BACKUP_DIR="/tmp/db-backups"
TIMESTAMP=$(date +"%Y-%m-%d-%H%M%S")
BACKUP_FILE="backup-${TIMESTAMP}.sql.gz"
RETENTION_DAYS=30

# Required environment variables
: "${BACKUP_DATABASE_URL:?BACKUP_DATABASE_URL is required}"
: "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET is required}"

echo "=== PostgreSQL Backup Started ==="
echo "Timestamp: ${TIMESTAMP}"
echo "Target: s3://${BACKUP_S3_BUCKET}/${BACKUP_FILE}"

# Create backup directory
mkdir -p "${BACKUP_DIR}"

# Step 1: Dump database with compression
echo "[1/4] Dumping database..."
pg_dump "${BACKUP_DATABASE_URL}" \
  --no-owner \
  --no-privileges \
  --format=plain \
  --verbose 2>/dev/null | gzip > "${BACKUP_DIR}/${BACKUP_FILE}"

BACKUP_SIZE=$(du -h "${BACKUP_DIR}/${BACKUP_FILE}" | cut -f1)
echo "  Backup size: ${BACKUP_SIZE}"

# Step 2: Verify backup integrity
echo "[2/4] Verifying backup integrity..."
if ! gzip -t "${BACKUP_DIR}/${BACKUP_FILE}"; then
  echo "ERROR: Backup file is corrupted!"
  exit 1
fi
echo "  Backup verified OK"

# Step 3: Upload to S3/R2
echo "[3/4] Uploading to S3..."
if command -v aws &> /dev/null; then
  aws s3 cp "${BACKUP_DIR}/${BACKUP_FILE}" "s3://${BACKUP_S3_BUCKET}/${BACKUP_FILE}" --quiet
elif command -v rclone &> /dev/null; then
  rclone copy "${BACKUP_DIR}/${BACKUP_FILE}" "remote:${BACKUP_S3_BUCKET}/"
else
  echo "WARNING: Neither aws CLI nor rclone found. Backup saved locally only: ${BACKUP_DIR}/${BACKUP_FILE}"
  echo "=== Backup completed (local only) ==="
  exit 0
fi
echo "  Upload complete"

# Step 4: Clean up old backups
echo "[4/4] Cleaning up backups older than ${RETENTION_DAYS} days..."
if command -v aws &> /dev/null; then
  CUTOFF_DATE=$(date -d "-${RETENTION_DAYS} days" +"%Y-%m-%d" 2>/dev/null || date -v-${RETENTION_DAYS}d +"%Y-%m-%d")
  aws s3 ls "s3://${BACKUP_S3_BUCKET}/" | while read -r line; do
    FILE_DATE=$(echo "$line" | awk '{print $1}')
    FILE_NAME=$(echo "$line" | awk '{print $4}')
    if [[ "${FILE_DATE}" < "${CUTOFF_DATE}" ]] && [[ "${FILE_NAME}" == backup-* ]]; then
      echo "  Deleting old backup: ${FILE_NAME}"
      aws s3 rm "s3://${BACKUP_S3_BUCKET}/${FILE_NAME}" --quiet
    fi
  done
fi

# Clean up local temp
rm -f "${BACKUP_DIR}/${BACKUP_FILE}"

echo "=== Backup completed successfully ==="
echo "File: ${BACKUP_FILE}"
echo "Size: ${BACKUP_SIZE}"
echo "Bucket: ${BACKUP_S3_BUCKET}"
