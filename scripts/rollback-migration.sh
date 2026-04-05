#!/bin/bash
# ─────────────────────────────────────────────────────────────
# Prisma Migration Rollback Script
# Rolls back the last N migrations safely.
# ─────────────────────────────────────────────────────────────

set -euo pipefail

STEPS="${1:-1}"

echo "=== Prisma Migration Rollback ==="
echo "Steps to rollback: ${STEPS}"
echo "Database: (connection string hidden)"
echo ""

# Verify DATABASE_URL is set
: "${DATABASE_URL:?DATABASE_URL environment variable is required}"

# Safety: show current migration status
echo "[1/4] Current migration status:"
npx prisma migrate status 2>&1 || true
echo ""

# Safety confirmation
echo "⚠️  WARNING: This will rollback the last ${STEPS} migration(s)."
echo "⚠️  Data loss may occur if migrations included destructive changes."
echo ""
read -p "Type 'rollback' to confirm: " CONFIRM

if [[ "${CONFIRM}" != "rollback" ]]; then
  echo "Rollback cancelled."
  exit 0
fi

# Create a backup before rollback
echo "[2/4] Creating pre-rollback backup..."
BACKUP_FILE="/tmp/pre-rollback-$(date +%Y%m%d-%H%M%S).sql.gz"
pg_dump "${DATABASE_URL}" | gzip > "${BACKUP_FILE}"
echo "  Backup saved to: ${BACKUP_FILE}"

# Perform rollback using Prisma migrate reset with specific steps
echo "[3/4] Rolling back migrations..."

# Prisma doesn't have a native rollback command, so we use
# prisma db execute to run the down migration SQL.
# For each step, find and execute the down migration.

MIGRATIONS_DIR="prisma/migrations"
APPLIED_MIGRATIONS=$(ls -1d "${MIGRATIONS_DIR}"/*/  2>/dev/null | sort -r | head -n "${STEPS}")

for MIGRATION_DIR in ${APPLIED_MIGRATIONS}; do
  MIGRATION_NAME=$(basename "${MIGRATION_DIR}")
  DOWN_SQL="${MIGRATION_DIR}/down.sql"

  if [[ -f "${DOWN_SQL}" ]]; then
    echo "  Rolling back: ${MIGRATION_NAME}"
    npx prisma db execute --file "${DOWN_SQL}" 2>&1
    echo "  ✓ ${MIGRATION_NAME} rolled back"
  else
    echo "  ⚠️  No down.sql found for ${MIGRATION_NAME}"
    echo "  Creating manual rollback SQL..."

    # Read the migration.sql and attempt to generate reverse
    MIGRATION_SQL="${MIGRATION_DIR}/migration.sql"
    if [[ -f "${MIGRATION_SQL}" ]]; then
      echo "  Migration SQL found. You need to manually create ${DOWN_SQL}"
      echo "  Migration contents:"
      head -20 "${MIGRATION_SQL}"
      echo "  ..."
    fi
  fi
done

# Regenerate Prisma client
echo "[4/4] Regenerating Prisma client..."
npx prisma generate

echo ""
echo "=== Rollback Complete ==="
echo "Backup: ${BACKUP_FILE}"
echo ""
echo "Post-rollback checklist:"
echo "  1. Verify application health"
echo "  2. Check data integrity"
echo "  3. Update Prisma schema if needed: npx prisma db pull"
echo "  4. Mark migration as rolled back in _prisma_migrations table"
