# Backup & Restore Guide

## Overview

Daily automated PostgreSQL backups via GitHub Actions, stored in S3/R2 with 30-day retention.

- **Schedule**: Daily at 03:00 UTC
- **Retention**: 30 days
- **RTO**: 4 hours
- **RPO**: 1 hour (with WAL archiving) / 24 hours (daily dumps only)

## Architecture

```
GitHub Actions (cron 0 3 * * *)
       │
       ▼
  scripts/backup-db.sh
       │
       ├── pg_dump + gzip
       ├── gzip integrity check
       ├── Upload to S3/R2
       ├── Clean up backups > 30 days
       └── Slack notification
```

## Required Secrets (GitHub Actions)

| Secret | Description |
|--------|-------------|
| `BACKUP_DATABASE_URL` | PostgreSQL connection string (read-only user recommended) |
| `BACKUP_S3_BUCKET` | S3/R2 bucket name |
| `BACKUP_AWS_ACCESS_KEY_ID` | AWS/R2 access key |
| `BACKUP_AWS_SECRET_ACCESS_KEY` | AWS/R2 secret key |
| `BACKUP_AWS_REGION` | AWS region (default: us-east-1) |
| `SLACK_WEBHOOK_URL` | Slack incoming webhook for notifications |

## Running a Backup

### Automated (default)

Runs daily at 03:00 UTC via `.github/workflows/backup.yml`.

### Manual trigger

1. Go to GitHub Actions
2. Select "Database Backup" workflow
3. Click "Run workflow"
4. Optionally provide a database URL override
5. Click "Run workflow"

### Local execution

```bash
export BACKUP_DATABASE_URL="postgresql://user:pass@host:5432/dbname"
export BACKUP_S3_BUCKET="my-backup-bucket"

bash scripts/backup-db.sh
```

## Restoring a Backup

### Step 1: List available backups

```bash
export BACKUP_S3_BUCKET="my-backup-bucket"
export RESTORE_DATABASE_URL="postgresql://user:pass@host:5432/dbname"

bash scripts/restore-db.sh
```

### Step 2: Restore a specific backup

```bash
bash scripts/restore-db.sh backup-2026-04-01-030000.sql.gz
```

The script will ask for confirmation before overwriting data.

### Step 3: Post-restore verification

```bash
# Check app health
curl https://your-app.up.railway.app/health | jq

# Run pending migrations if needed
npx prisma migrate deploy

# Verify data with spot checks
npx prisma studio
```

## Disaster Recovery Runbook

### Scenario: Production database corruption

1. **Identify** the last known good backup timestamp
2. **Notify** team via `#agentic-production-alerts`
3. **Restore** using the restore script:
   ```bash
   export RESTORE_DATABASE_URL="$PRODUCTION_DATABASE_URL"
   export BACKUP_S3_BUCKET="agentic-backups-prod"
   bash scripts/restore-db.sh backup-YYYY-MM-DD-HHMMSS.sql.gz
   ```
4. **Verify** application health and data integrity
5. **Post-mortem** document root cause

### Scenario: Staging refresh from production

```bash
export BACKUP_S3_BUCKET="agentic-backups-prod"
export RESTORE_DATABASE_URL="$STAGING_DATABASE_URL"

# List prod backups
bash scripts/restore-db.sh

# Restore latest
bash scripts/restore-db.sh backup-YYYY-MM-DD-HHMMSS.sql.gz

# Run migrations
npx prisma migrate deploy
```

## Security Notes

- Use a **read-only** database user for backups when possible
- Backup files are **gzip compressed** but not encrypted at rest (rely on S3 bucket encryption)
- `BACKUP_DATABASE_URL` should use SSL: append `?sslmode=require`
- Rotate S3 access keys quarterly
- Restore script requires interactive confirmation to prevent accidental overwrites

## Monitoring

- **Success**: Slack notification to `#agentic-deployments`
- **Failure**: Slack alert to `#agentic-production-alerts`
- Check GitHub Actions run history for backup logs
