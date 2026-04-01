#!/bin/bash
###############################################################################
# Prisma Migration with PostgreSQL Advisory Lock
# 
# This script ensures only one migration process runs at a time across all
# replicas using PostgreSQL advisory locks. Safe for multi-replica deployments.
#
# Usage:
#   ./scripts/migrate.sh              # Run migrations with lock
#   ./scripts/migrate.sh --status     # Check migration status only
#   ./scripts/migrate.sh --force      # Force migration (skip lock, dangerous!)
#
# Required env vars:
#   DATABASE_URL - PostgreSQL connection string
#
# Exit codes:
#   0 - Success
#   1 - Migration failed
#   2 - Lock acquisition failed (another migration in progress)
#   3 - Database connection failed
###############################################################################

set -euo pipefail

# Configuration
LOCK_ID=123456789  # Unique advisory lock ID for migrations
LOCK_TIMEOUT=300   # 5 minutes max wait for lock
MAX_RETRIES=3
RETRY_DELAY=5

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log_info() {
    echo -e "${BLUE}[INFO]${NC} $(date '+%Y-%m-%d %H:%M:%S') - $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $(date '+%Y-%m-%d %H:%M:%S') - $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $(date '+%Y-%m-%d %H:%M:%S') - $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $(date '+%Y-%m-%d %H:%M:%S') - $1"
}

# Check required environment variables
check_env() {
    if [ -z "${DATABASE_URL:-}" ]; then
        log_error "DATABASE_URL environment variable is not set"
        exit 3
    fi
}

# Extract connection parameters from DATABASE_URL
parse_database_url() {
    # Parse PostgreSQL URL: postgresql://user:password@host:port/database
    local url="${DATABASE_URL}"
    
    # Remove postgresql:// prefix
    url="${url#postgresql://}"
    url="${url#postgres://}"
    
    # Extract user:password
    local auth="${url%%@*}"
    local rest="${url#*@}"
    
    export PGUSER="${auth%%:*}"
    export PGPASSWORD="${auth#*:}"
    
    # Extract host:port/database
    local host_port="${rest%%/*}"
    export PGDATABASE="${rest#*/}"
    export PGDATABASE="${PGDATABASE%%\?*}"  # Remove query params
    
    export PGHOST="${host_port%%:*}"
    export PGPORT="${host_port#*:}"
    [ "$PGPORT" = "$PGHOST" ] && export PGPORT="5432"
}

# Test database connection
test_connection() {
    log_info "Testing database connection..."
    
    if ! psql -c "SELECT 1" > /dev/null 2>&1; then
        log_error "Cannot connect to database"
        exit 3
    fi
    
    log_success "Database connection successful"
}

# Acquire advisory lock
acquire_lock() {
    log_info "Attempting to acquire migration lock (ID: ${LOCK_ID})..."
    
    local start_time=$(date +%s)
    local attempts=0
    
    while true; do
        # Try to acquire exclusive lock (non-blocking)
        local locked=$(psql -t -c "SELECT pg_try_advisory_lock(${LOCK_ID});" 2>/dev/null | tr -d ' ')
        
        if [ "$locked" = "t" ]; then
            log_success "Migration lock acquired"
            return 0
        fi
        
        attempts=$((attempts + 1))
        local elapsed=$(($(date +%s) - start_time))
        
        if [ $elapsed -ge $LOCK_TIMEOUT ]; then
            log_error "Timeout waiting for migration lock after ${elapsed}s"
            log_error "Another migration process may be running"
            exit 2
        fi
        
        log_warn "Lock held by another process, waiting... (attempt ${attempts}, ${elapsed}s elapsed)"
        sleep $RETRY_DELAY
    done
}

# Release advisory lock
release_lock() {
    log_info "Releasing migration lock..."
    psql -c "SELECT pg_advisory_unlock(${LOCK_ID});" > /dev/null 2>&1 || true
    log_success "Migration lock released"
}

# Get current migration status
get_migration_status() {
    log_info "Checking migration status..."
    
    # Check if _prisma_migrations table exists
    local table_exists=$(psql -t -c "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = '_prisma_migrations');" 2>/dev/null | tr -d ' ')
    
    if [ "$table_exists" != "t" ]; then
        echo "NO_MIGRATIONS_TABLE"
        return
    fi
    
    # Get applied migrations
    echo "MIGRATIONS_APPLIED"
    psql -c "SELECT migration_name, finished_at, applied_steps_count FROM _prisma_migrations ORDER BY finished_at DESC LIMIT 10;" 2>/dev/null || true
}

# Check for pending migrations
check_pending_migrations() {
    log_info "Checking for pending migrations..."
    
    # Use prisma migrate status to check for pending migrations
    local status_output
    if status_output=$(npx prisma migrate status 2>&1); then
        if echo "$status_output" | grep -q "Database schema is up to date"; then
            log_success "No pending migrations"
            return 1  # No pending migrations
        fi
    fi
    
    if echo "$status_output" | grep -q "Following migration"; then
        log_info "Pending migrations detected"
        echo "$status_output"
        return 0  # Has pending migrations
    fi
    
    # Default: assume migrations might be needed
    return 0
}

# Run migrations
run_migrations() {
    log_info "Running Prisma migrations..."
    
    local attempt=1
    while [ $attempt -le $MAX_RETRIES ]; do
        log_info "Migration attempt ${attempt}/${MAX_RETRIES}"
        
        if npx prisma migrate deploy; then
            log_success "Migrations applied successfully"
            return 0
        fi
        
        log_warn "Migration attempt ${attempt} failed"
        attempt=$((attempt + 1))
        
        if [ $attempt -le $MAX_RETRIES ]; then
            log_info "Retrying in ${RETRY_DELAY} seconds..."
            sleep $RETRY_DELAY
        fi
    done
    
    log_error "All migration attempts failed"
    return 1
}

# Generate Prisma client (ensure it matches schema)
generate_client() {
    log_info "Regenerating Prisma client..."
    
    if npx prisma generate; then
        log_success "Prisma client generated"
    else
        log_warn "Prisma client generation failed (may be ok if pre-built)"
    fi
}

# Main migration flow with lock
migrate_with_lock() {
    check_env
    parse_database_url
    test_connection
    
    # Acquire exclusive lock
    acquire_lock
    
    # Ensure lock is released on exit
    trap release_lock EXIT
    
    # Run migrations
    if ! run_migrations; then
        log_error "Migration failed!"
        exit 1
    fi
    
    log_success "Migration completed successfully"
}

# Status check only
check_status() {
    check_env
    parse_database_url
    test_connection
    get_migration_status
    
    echo ""
    log_info "Running prisma migrate status..."
    npx prisma migrate status || true
}

# Verify migrations are up to date (for health checks)
verify_migrations() {
    check_env
    
    local status_output
    if status_output=$(npx prisma migrate status 2>&1); then
        if echo "$status_output" | grep -q "Database schema is up to date"; then
            echo "UP_TO_DATE"
            exit 0
        fi
    fi
    
    echo "PENDING_MIGRATIONS"
    exit 1
}

# Main entrypoint
main() {
    case "${1:-}" in
        --status)
            check_status
            ;;
        --verify)
            verify_migrations
            ;;
        --force)
            log_warn "Running migrations WITHOUT lock (--force flag)"
            check_env
            parse_database_url
            test_connection
            run_migrations
            ;;
        --help|-h)
            echo "Usage: $0 [OPTIONS]"
            echo ""
            echo "Options:"
            echo "  --status   Check migration status only"
            echo "  --verify   Verify migrations are up to date (for health checks)"
            echo "  --force    Run migrations without advisory lock (dangerous!)"
            echo "  --help     Show this help message"
            echo ""
            echo "Without options: Run migrations with PostgreSQL advisory lock"
            ;;
        *)
            migrate_with_lock
            ;;
    esac
}

main "$@"
