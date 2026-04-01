/**
 * Routes Aggregation Module
 * Lightweight orchestrator that composes all route modules.
 * See individual route files for implementation details.
 */

import { Express } from "express";

import { logger } from "../utils/logger.js";
import { getCorsMiddlewares } from "../app.js";
import { applyRouteCors } from "../middleware/security.js";
import { MCPServerConfig, CatalogDataProvider } from "../mcp/ucpMappers.js";

// Route modules
import { setupHealthRoutes } from "./healthRoutes.js";
import { setupA2ARoutes } from "./a2aRoutes.js";
import { setupFeedRoutes } from "./feedRoutes.js";
import { setupMCPRoutes } from "./mcpRoutes.js";
import { setupWebhookRoutes } from "./webhookRoutes.js";
import { setupShopifyAppRoutes, setupDashboardStatsRoute, setupFeaturesRoute } from "./shopifyRoutes.js";
import { setupStaticRoutes } from "./staticRoutes.js";
import { setupDashboardRoutes } from "./dashboardRoutes.js";
import { setupAdminRoutes } from "./adminRoutes.js";
import { setupLoginRoutes } from "./loginRoutes.js";

// ─── Types ────────────────────────────────────────────────────────────────

export interface RouteSetupOptions {
  config: MCPServerConfig;
  dataProvider: CatalogDataProvider | null;
}

// ─── Main Route Setup Function ────────────────────────────────────────────

export function setupAllRoutes(app: Express, options: RouteSetupOptions): void {
  const { config, dataProvider } = options;

  // Apply route-specific CORS middlewares
  const corsMiddlewares = getCorsMiddlewares(app);
  if (corsMiddlewares) {
    applyRouteCors(app, corsMiddlewares);
    logger.info("[Security] Route-specific CORS middlewares applied");
  }

  // Health and discovery routes
  setupHealthRoutes(app, config);
  setupMCPRoutes(app);

  // Feed routes (LLMs.txt and OpenAI feed)
  setupFeedRoutes(app, config, dataProvider);

  // A2A routes
  setupA2ARoutes(app, config);

  // Shopify App routes
  const shopifyApp = setupShopifyAppRoutes(app);

  // Dashboard stats route (depends on shopifyApp)
  setupDashboardStatsRoute(app, shopifyApp);

  // Features route
  setupFeaturesRoute(app);

  // Dashboard, admin, and login routes
  setupDashboardRoutes(app);
  setupAdminRoutes(app);
  setupLoginRoutes(app);

  // Billing webhook and callback
  setupWebhookRoutes(app);

  // Static files (must be last - includes catch-all route)
  setupStaticRoutes(app);
}

// Re-export route setup functions for direct use
export { setupHealthRoutes } from "./healthRoutes.js";
export { setupA2ARoutes } from "./a2aRoutes.js";
export { setupFeedRoutes } from "./feedRoutes.js";
export { setupMCPRoutes } from "./mcpRoutes.js";
export { setupWebhookRoutes } from "./webhookRoutes.js";
export { setupShopifyAppRoutes, setupDashboardStatsRoute, setupFeaturesRoute } from "./shopifyRoutes.js";
export { setupStaticRoutes } from "./staticRoutes.js";
