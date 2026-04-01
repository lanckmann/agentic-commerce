# Database Migration Rollback Procedures

## Overview

This document describes the procedures for rolling back Prisma database migrations in the Agentic Commerce Engine. Migrations are executed via CI/CD **before** deploying new replicas to ensure schema consistency across all instances.

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  GitHub Actions │────▶│ PostgreSQL DB   │────▶│  Railway Deploy │
│  (migrate job)  │     │ (with lock)     │     │  (app replicas) │
└─────────────────┘     └─────────────────┘     └─────────────────┘
         │                      │
         │ Advisory Lock        │ Schema
         │ (pg_advisory_lock)   │ Updated
         ▼                      ▼
    Only ONE migration      All replicas
    runs at a time          see new schema
```

## Migration Safety Features

1. **Advisory Locks**: `scripts/migrate.sh` uses PostgreSQL advisory locks to prevent concurrent migrations
2. **CI/CD Separation**: Migrations run in a dedicated job BEFORE deployment
3. **Health Checks**: `/health/ready` endpoint verifies migration status before accepting traffic
4. **Automatic Rollback**: Failed deployments trigger automatic Railway rollback

---

## Rollback Scenarios

### Scenario 1: Migration Failed in CI/CD (Deployment Blocked)

If migrations fail during CI/CD, the deployment is automatically blocked.

**Steps:**
1. Check the GitHub Actions logs for the failed migration job
2. Identify the failing migration in `prisma/migrations/`
3. Fix the migration SQL or schema issue
4. Push the fix and re-run CI/CD

**No database rollback needed** - the migration was never applied.

---

### Scenario 2: Migration Succeeded but Application Broken

If migrations applied successfully but the new code is broken:

#### Option A: Deploy Previous Code Version (Recommended)

```bash
# Railway CLI rollback
railway rollback --environment production --yes

# Or re-deploy specific commit
git checkout <last-working-sha>
railway up --environment production
```

**Important**: This only rolls back the **application code**, not the database schema. The database remains on the new schema version.

#### Option B: Create a Compensating Migration

If the schema change is incompatible with the previous code version:

```bash
# 1. Create a new migration that reverses the changes
npx prisma migrate dev --name rollback_<original_migration_name>

# 2. Edit the generated SQL to reverse the changes
# Example: If original added a column, drop it

# 3. Apply the rollback migration
./scripts/migrate.sh
```

---

### Scenario 3: Data Migration Corrupted Data

If a migration corrupted existing data:

#### Step 1: Stop Traffic Immediately

```bash
# Scale down to 0 replicas
railway scale --replicas 0 --environment production
```

#### Step 2: Restore from Backup

```bash
# List available backups (Railway/Neon/Supabase)
# Check your database provider's backup retention

# For Railway PostgreSQL:
railway run --environment production psql -c "SELECT * FROM pg_stat_activity;"

# Restore from point-in-time backup (provider-specific)
# Contact Railway support for PITR restoration
```

#### Step 3: Mark Migration as Rolled Back

```sql
-- Connect to production database
-- Mark the problematic migration as rolled back
UPDATE _prisma_migrations 
SET rolled_back_at = NOW() 
WHERE migration_name = '<problematic_migration_name>';
```

#### Step 4: Redeploy Previous Version

```bash
git checkout <last-working-sha>
railway up --environment production
railway scale --replicas 2 --environment production
```

---

## Manual Migration Rollback Commands

### Check Current Migration Status

```bash
# Via script
./scripts/migrate.sh --status

# Or directly via Prisma
DATABASE_URL="<connection-string>" npx prisma migrate status
```

### View Applied Migrations

```sql
SELECT 
  migration_name,
  finished_at,
  applied_steps_count,
  rolled_back_at
FROM _prisma_migrations
ORDER BY finished_at DESC
LIMIT 10;
```

### Manually Mark Migration as Rolled Back

```sql
-- This tells Prisma the migration was rolled back
-- You must manually reverse the schema changes!
UPDATE _prisma_migrations
SET rolled_back_at = NOW()
WHERE migration_name = '<migration_name>'
AND rolled_back_at IS NULL;
```

### Manually Reverse Schema Changes

**Example: Rolling back a column addition**

```sql
-- If migration added: ALTER TABLE products ADD COLUMN ai_score FLOAT;
-- Rollback with:
ALTER TABLE products DROP COLUMN IF EXISTS ai_score;
```

**Example: Rolling back a table creation**

```sql
-- If migration created a new table
DROP TABLE IF EXISTS new_feature_table CASCADE;
```

---

## Rollback Checklist

### Before Rolling Back

- [ ] Confirm the issue is migration-related (check `/health/ready`)
- [ ] Notify the team via Slack
- [ ] Document the issue in an incident ticket
- [ ] Identify the exact migration causing issues
- [ ] Check if data loss is acceptable or backup restoration is needed

### During Rollback

- [ ] Scale down replicas if needed (`railway scale --replicas 0`)
- [ ] Execute rollback SQL or restore backup
- [ ] Update `_prisma_migrations` table
- [ ] Verify schema state matches expected state
- [ ] Deploy compatible application version

### After Rollback

- [ ] Verify `/health/ready` returns 200
- [ ] Run smoke tests on production
- [ ] Scale replicas back up
- [ ] Monitor error rates for 30 minutes
- [ ] Post incident review

---

## Preventive Measures

### 1. Always Test Migrations Locally

```bash
# Create a test database
docker run -d --name pg-test -e POSTGRES_PASSWORD=test -p 5433:5432 postgres:15

# Test migration
DATABASE_URL="postgresql://postgres:test@localhost:5433/postgres" \
  npx prisma migrate deploy
```

### 2. Use Expand-Contract Pattern for Breaking Changes

**Expand Phase** (backward compatible):
```sql
-- Add new column, keep old one
ALTER TABLE users ADD COLUMN email_v2 VARCHAR(255);
-- Backfill data
UPDATE users SET email_v2 = email;
```

**Contract Phase** (after all code uses new column):
```sql
-- Remove old column in a later migration
ALTER TABLE users DROP COLUMN email;
ALTER TABLE users RENAME COLUMN email_v2 TO email;
```

### 3. Backup Before Major Migrations

```bash
# Add to CI/CD before migration step
pg_dump $DATABASE_URL > backup_$(date +%Y%m%d_%H%M%S).sql
```

### 4. Use Feature Flags for Risky Changes

```typescript
// In code
if (isFeatureEnabled('use_new_schema')) {
  // Use new column/table
} else {
  // Use old schema
}
```

---

## Emergency Contacts

- **On-Call Engineer**: Check PagerDuty rotation
- **Database Admin**: Contact via #database-ops Slack channel
- **Railway Support**: https://railway.app/help

---

## Related Documentation

- [Prisma Migrate Documentation](https://www.prisma.io/docs/concepts/components/prisma-migrate)
- [PostgreSQL Advisory Locks](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
- [Railway CLI Reference](https://docs.railway.app/reference/cli-api)
- `scripts/migrate.sh` - Migration script with advisory lock
- `.github/workflows/ci.yml` - CI/CD pipeline with migration jobs
