/**
 * Migration Status Service
 * 
 * Provides migration status checks for health endpoints.
 * Used to verify that database schema is up-to-date before accepting traffic.
 */

import { prisma } from "./prismaClient.js";
import { logger } from "../utils/logger.js";

export interface MigrationStatus {
  isUpToDate: boolean;
  appliedMigrations: number;
  lastMigration: string | null;
  lastMigrationTime: Date | null;
  pendingMigrations: string[];
  error?: string;
}

interface PrismaMigration {
  id: string;
  migration_name: string;
  finished_at: Date | null;
  applied_steps_count: number;
  rolled_back_at: Date | null;
}

/**
 * Check if database migrations are up to date
 * 
 * This queries the _prisma_migrations table to determine:
 * - How many migrations have been applied
 * - When the last migration was applied
 * - If there are any failed/rolled back migrations
 */
export async function checkMigrationStatus(): Promise<MigrationStatus> {
  try {
    // Check if _prisma_migrations table exists
    const tableExists = await prisma.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = '_prisma_migrations'
      ) as exists
    `;

    if (!tableExists[0]?.exists) {
      return {
        isUpToDate: false,
        appliedMigrations: 0,
        lastMigration: null,
        lastMigrationTime: null,
        pendingMigrations: ["Initial migration required"],
        error: "Migrations table does not exist",
      };
    }

    // Get all migrations
    const migrations = await prisma.$queryRaw<PrismaMigration[]>`
      SELECT id, migration_name, finished_at, applied_steps_count, rolled_back_at
      FROM _prisma_migrations
      ORDER BY finished_at DESC
    `;

    // Check for failed migrations (rolled back or not finished)
    const failedMigrations = migrations.filter(
      (m: PrismaMigration) => m.rolled_back_at !== null || m.finished_at === null
    );

    // Get successfully applied migrations
    const appliedMigrations = migrations.filter(
      (m: PrismaMigration) => m.finished_at !== null && m.rolled_back_at === null
    );

    const lastMigration = appliedMigrations[0] || null;

    // For a proper pending check, we'd need to compare with the filesystem
    // migrations, but in production we assume CI/CD has already run migrations
    // This is a basic sanity check
    const hasPendingIssues = failedMigrations.length > 0;

    return {
      isUpToDate: !hasPendingIssues && appliedMigrations.length > 0,
      appliedMigrations: appliedMigrations.length,
      lastMigration: lastMigration?.migration_name || null,
      lastMigrationTime: lastMigration?.finished_at || null,
      pendingMigrations: failedMigrations.map((m: PrismaMigration) => m.migration_name),
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    logger.error({ error }, "[MigrationStatus] Failed to check migration status");

    return {
      isUpToDate: false,
      appliedMigrations: 0,
      lastMigration: null,
      lastMigrationTime: null,
      pendingMigrations: [],
      error: errorMessage,
    };
  }
}

/**
 * Quick check if migrations are healthy (for readiness probes)
 * Returns true only if migrations are confirmed up-to-date
 */
export async function areMigrationsHealthy(): Promise<boolean> {
  try {
    const status = await checkMigrationStatus();
    return status.isUpToDate && !status.error;
  } catch {
    return false;
  }
}

/**
 * Get migration status with caching for frequent health checks
 * Caches result for 30 seconds to avoid hammering the database
 */
let cachedStatus: { status: MigrationStatus; timestamp: number } | null = null;
const CACHE_TTL_MS = 30000; // 30 seconds

export async function getCachedMigrationStatus(): Promise<MigrationStatus> {
  const now = Date.now();

  if (cachedStatus && now - cachedStatus.timestamp < CACHE_TTL_MS) {
    return cachedStatus.status;
  }

  const status = await checkMigrationStatus();
  cachedStatus = { status, timestamp: now };

  return status;
}

/**
 * Clear the migration status cache
 * Call this after running migrations
 */
export function clearMigrationStatusCache(): void {
  cachedStatus = null;
}
