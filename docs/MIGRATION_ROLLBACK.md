# Database Migration Rollback Procedures

## Overview

This document describes the procedures for rolling back Prisma database migrations in the Agentic Commerce Engine. Migrations are executed via CI/CD **before** deploying new replicas to ensure schema consistency across all instances.

## Prevention: Safe Migration Practices

Before applying any migration, ensure it follows these rules:

1. **Additive only in production** — Never rename or drop columns/tables in a single step
2. **Two-phase destructive changes** — Split into: (a) add new column + backfill, (b) drop old column in next release
3. **Test rollback locally** — Always write and test `down.sql` before deploying
4. **Backup first** — Always create a backup before running migrations in production

## Writing Down Migrations

For every migration in `prisma/migrations/<name>/migration.sql`, create a corresponding `down.sql`:

```sql
-- prisma/migrations/20260404_add_referral_code/down.sql
-- Reverse: DROP the column added by the up migration
ALTER TABLE "Merchant" DROP COLUMN IF EXISTS "referral_code";
```

## Rollback Procedure

### Automated (recommended)

```bash
# Rollback last migration
export DATABASE_URL="postgresql://..."
bash scripts/rollback-migration.sh 1

# Rollback last 3 migrations
bash scripts/rollback-migration.sh 3
```

The script will: create a backup, execute `down.sql` for each migration, regenerate Prisma client.

### Manual rollback

```bash
# 1. Backup
pg_dump "$DATABASE_URL" | gzip > backup-pre-rollback.sql.gz

# 2. Execute the down migration
npx prisma db execute --file prisma/migrations/<migration>/down.sql

# 3. Remove the migration from _prisma_migrations
psql "$DATABASE_URL" -c "DELETE FROM _prisma_migrations WHERE migration_name = '<migration_name>';"

# 4. Regenerate client
npx prisma generate
```

### Emergency: full schema reset (DESTRUCTIVE)

Only use in non-production environments:

```bash
npx prisma migrate reset --force
```

## Railway Deployment Rollback

If a deployment with a bad migration reaches Railway:

1. **Rollback the deployment** via Railway dashboard or GitHub Actions `rollback.yml` workflow
2. **Rollback the migration** using the script above against the production DB
3. **Verify** the previous app version works with the rolled-back schema
4. **Post-mortem** document what went wrong

## CI/CD Integration

The `promote-production.yml` workflow includes a migration check. If `prisma migrate deploy` fails, the deployment is aborted and no code changes are applied.

The `rollback.yml` workflow can be triggered manually from GitHub Actions to revert the last deployment. It does NOT automatically rollback migrations — database rollback must be done separately.

## Migration Testing Checklist

Before any production migration:

- [ ] `down.sql` exists and is tested locally
- [ ] Migration is additive (no drops, no renames)
- [ ] Backup created before deployment
- [ ] Migration tested against staging with production-like data
- [ ] Rollback tested on staging
- [ ] No data loss risk documented

## RTO/RPO

- **RTO (Recovery Time Objective)**: 30 minutes for migration rollback
- **RPO (Recovery Point Objective)**: Zero data loss for additive migrations; backup-dependent for destructive changes
