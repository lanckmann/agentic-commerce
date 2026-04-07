/**
 * Startup Module
 * Handles service initialization and connection at startup
 * Single Responsibility: Bootstrap services before server starts listening
 */

import { logger } from "./utils/logger.js";
import { initServerAnalytics } from "./lib/analytics.js";
import { seedMerchantFromEnv } from "./services/merchantRegistry.js";
import { tokenRefreshService } from "./services/tokenRefreshService.js";
import { createRedisCatalogProvider } from "./services/redisCatalogProvider.js";
import { initializeDefaultTasks } from "./services/scheduledTasksService.js";
import { startSLOAlertLoop } from "./services/sloService.js";
import { initializeRedisSearch } from "./services/redisSearchService.js";
import { createDemoCatalogProvider, isDemoMode } from "./services/demoCatalogProvider.js";
import { triggerReindexAsync } from "./services/searchReindexService.js";
import { MCPCatalogServer } from "./mcp/mcpServer.js";
import { CatalogDataProvider } from "./mcp/ucpMappers.js";

// ─── Types ────────────────────────────────────────────────────────────────

export interface StartupConfig {
  nodeEnv?: string;
  mcpApiKey?: string;
  sloAlertIntervalMs?: number;
}

export interface StartupResult {
  dataProvider: CatalogDataProvider;
}

// ─── Security Check ───────────────────────────────────────────────────────

export function validateProductionSecurity(config: StartupConfig): void {
  const isProduction = config.nodeEnv === "production";
  const missingApiKey = !config.mcpApiKey;
  if (isProduction && missingApiKey) {
    logger.fatal("[SECURITY] MCP_API_KEY is not set. The server CANNOT start in production without it.");
    process.exit(1);
  }
}

// ─── Analytics Initialization ─────────────────────────────────────────────

export function initializeAnalytics(): void {
  initServerAnalytics();
  logger.info("[Startup] PostHog analytics initialized");
}

// ─── Merchant Seeding ─────────────────────────────────────────────────────

export async function seedMerchant(): Promise<void> {
  try {
    await seedMerchantFromEnv();
    logger.info("[Startup] Merchant seeded from environment");
  } catch (err) {
    logger.error({ error: err }, "[Startup] Failed to seed merchant from env — continuing startup");
  }
}

// ─── Token Refresh ───────────────────────────────────────────────────────

export async function startTokenRefresh(): Promise<void> {
  if (!tokenRefreshService.isConfigured()) {
    logger.info("[Startup] Token refresh not configured (SHOPIFY_API_KEY/SECRET not set) — skipping");
    return;
  }

  const storeDomain = process.env.SHOPIFY_STORE_DOMAIN;
  if (!storeDomain) {
    logger.info("[Startup] No SHOPIFY_STORE_DOMAIN — skipping token refresh");
    return;
  }

  try {
    await tokenRefreshService.startProactiveRefresh(storeDomain);
    logger.info("[Startup] Token auto-refresh initialized");
  } catch (err) {
    logger.error(
      { error: err },
      "[Startup] Token refresh initialization failed — app will use current token"
    );
  }
}

// ─── Data Provider Setup ──────────────────────────────────────────────────

export function setupDataProvider(mcpServer: MCPCatalogServer): CatalogDataProvider {
  if (!mcpServer.getDataProvider()) {
    if (isDemoMode()) {
      const demoProvider = createDemoCatalogProvider();
      mcpServer.setDataProvider(demoProvider);
      logger.info("[Startup] DEMO_MODE=true — DemoCatalogProvider injected (10 mock products)");
      return demoProvider;
    }
    const redisCatalogProvider = createRedisCatalogProvider();
    mcpServer.setDataProvider(redisCatalogProvider);
    logger.info("[Startup] RedisCatalogProvider injected as default data provider");
    return redisCatalogProvider;
  }
  return mcpServer.getDataProvider()!;
}

// ─── Scheduled Tasks Initialization ───────────────────────────────────────

export async function initializeScheduledTasks(): Promise<void> {
  try {
    await initializeDefaultTasks();
    logger.info("[Startup] Default scheduled tasks initialized");
  } catch (err) {
    logger.warn({ error: err }, "[Startup] Failed to initialize default scheduled tasks");
  }
}

// ─── RediSearch Initialization ─────────────────────────────────────────────

export async function initializeRedisSearchIndex(): Promise<void> {
  try {
    await initializeRedisSearch();
    logger.info("[Startup] RediSearch index initialized");
  } catch (err) {
    logger.warn({ error: err }, "[Startup] RediSearch initialization failed — falling back to linear scan");
  }
}

// ─── SLO Alert Loop ───────────────────────────────────────────────────────

export function startSLOMonitoring(config: StartupConfig): void {
  if (config.nodeEnv === "production") {
    const intervalMs = config.sloAlertIntervalMs ?? 60_000;
    startSLOAlertLoop(intervalMs);
    logger.info({ intervalMs }, "[Startup] SLO alert monitoring started");
  }
}

// ─── Main Startup Function ────────────────────────────────────────────────

export async function runStartupSequence(
  mcpServer: MCPCatalogServer,
  config: StartupConfig = {}
): Promise<StartupResult> {
  const resolvedConfig: StartupConfig = {
    nodeEnv: config.nodeEnv ?? process.env.NODE_ENV,
    mcpApiKey: config.mcpApiKey ?? process.env.MCP_API_KEY,
    sloAlertIntervalMs: config.sloAlertIntervalMs ?? 60_000,
  };

  // 1. Security validation
  validateProductionSecurity(resolvedConfig);

  // 2. Initialize analytics
  initializeAnalytics();

  // 3. Seed merchant from environment
  await seedMerchant();

  // 3.5. Start automatic token refresh (Shopify Dev Dashboard tokens expire in 24h)
  await startTokenRefresh();

  // 4. Initialize RediSearch index
  await initializeRedisSearchIndex();

  // 5. Setup data provider
  const dataProvider = setupDataProvider(mcpServer);

  // 5.5. Auto-reindex catalog so search is populated on deploy
  const storeDomain = process.env.SHOPIFY_STORE_DOMAIN;
  if (storeDomain && !isDemoMode()) {
    logger.info({ storeDomain }, "[Startup] Triggering background catalog reindex");
    triggerReindexAsync(storeDomain);
  }

  // 7. Initialize scheduled tasks
  await initializeScheduledTasks();

  // 8. Start SLO monitoring (production only)
  startSLOMonitoring(resolvedConfig);

  logger.info("[Startup] Startup sequence completed successfully");

  return { dataProvider };
}
