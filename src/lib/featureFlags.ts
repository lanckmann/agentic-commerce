/**
 * Agentic Commerce Engine — Feature Flags
 * ────────────────────────────────────────
 * Centralized feature flag system that reads from environment variables
 * and plan definitions. Features can be gated by:
 *
 *  1. Environment variable (global kill switch)
 *  2. Plan tier (per-merchant)
 *  3. Both (env AND plan must allow)
 *
 * Usage:
 *   import { isFeatureEnabled, getFeatureFlags } from './lib/featureFlags';
 *
 *   if (isFeatureEnabled('a2a_messaging', merchantPlanSlug)) {
 *     // A2A messaging is enabled for this merchant
 *   }
 */

import { PlanSlug, PLANS } from "../billing/hybridBillingService.js";
import { logger } from "../utils/logger.js";

// ─── Feature Definitions ────────────────────────────────────────────────────

export type FeatureKey =
  | "subscriptions"
  | "a2a_messaging"
  | "advanced_analytics"
  | "semantic_engine"
  | "priority_support"
  // ─── Dashboard Page Visibility ─────────────────────────────────────────────
  | "page_api_keys"
  | "page_exports"
  | "page_audit_logs"
  | "page_rate_limit"
  | "page_scheduler"
  | "page_templates"
  | "page_webhooks";

interface FeatureDefinition {
  /** Environment variable that acts as a global kill switch */
  envVar: string;
  /** Whether the feature defaults to enabled when env var is not set */
  defaultEnabled: boolean;
  /** Which plan field controls this feature (null = env-only control) */
  planField: keyof typeof PLANS.free | null;
  /** Human-readable description */
  description: string;
}

const FEATURE_DEFINITIONS: Record<FeatureKey, FeatureDefinition> = {
  subscriptions: {
    envVar: "ENABLE_SUBSCRIPTIONS",
    defaultEnabled: true,
    planField: null, // Available on all plans (billing is always enabled)
    description: "Shopify subscription billing",
  },
  a2a_messaging: {
    envVar: "ENABLE_A2A_MESSAGING",
    defaultEnabled: true,
    planField: "a2aEnabled",
    description: "Agent-to-Agent messaging protocol",
  },
  advanced_analytics: {
    envVar: "ENABLE_ADVANCED_ANALYTICS",
    defaultEnabled: true,
    planField: "advancedAnalytics",
    description: "Advanced AI attribution analytics dashboard",
  },
  semantic_engine: {
    envVar: "ENABLE_SEMANTIC_ENGINE",
    defaultEnabled: true,
    planField: null, // Available on all plans
    description: "Claude-powered semantic product enrichment",
  },
  priority_support: {
    envVar: "ENABLE_PRIORITY_SUPPORT",
    defaultEnabled: true,
    planField: "prioritySupport",
    description: "Priority support channel for Enterprise merchants",
  },

  // ─── Dashboard Page Visibility Flags ────────────────────────────────────────
  // Nice-to-have pages (activate post-PMF validation)
  page_api_keys: {
    envVar: "ENABLE_PAGE_API_KEYS",
    defaultEnabled: false, // Nice-to-have: activate when integrators request it
    planField: null,
    description: "API Keys management page for developers",
  },
  page_exports: {
    envVar: "ENABLE_PAGE_EXPORTS",
    defaultEnabled: false, // Nice-to-have: activate for Growth/Enterprise plans
    planField: null,
    description: "Data export functionality",
  },

  // Premature pages (keep hidden until v2/v3)
  page_audit_logs: {
    envVar: "ENABLE_PAGE_AUDIT_LOGS",
    defaultEnabled: false, // Premature: Enterprise compliance feature
    planField: null,
    description: "Audit logs for compliance and security",
  },
  page_rate_limit: {
    envVar: "ENABLE_PAGE_RATE_LIMIT",
    defaultEnabled: false, // Premature: DevOps/Admin feature
    planField: null,
    description: "Rate limiting statistics and management",
  },
  page_scheduler: {
    envVar: "ENABLE_PAGE_SCHEDULER",
    defaultEnabled: false, // Premature: DevOps/Admin feature
    planField: null,
    description: "Scheduled tasks management",
  },
  page_templates: {
    envVar: "ENABLE_PAGE_TEMPLATES",
    defaultEnabled: false, // Premature: No templates available yet
    planField: null,
    description: "Templates marketplace",
  },
  page_webhooks: {
    envVar: "ENABLE_PAGE_WEBHOOKS",
    defaultEnabled: false, // Premature: DevOps/Admin feature
    planField: null,
    description: "Webhook queue and DLQ management",
  },
};

// ─── Core API ───────────────────────────────────────────────────────────────

/**
 * Check if a feature is enabled.
 *
 * @param feature - The feature key to check
 * @param planSlug - Optional merchant plan (checks plan-level gating)
 * @returns true if the feature is enabled globally AND for the given plan
 */
export function isFeatureEnabled(feature: FeatureKey, planSlug?: PlanSlug): boolean {
  const def = FEATURE_DEFINITIONS[feature];
  if (!def) {
    logger.warn({ feature }, "[FeatureFlags] Unknown feature key");
    return false;
  }

  // Step 1: Check global environment variable
  const envValue = process.env[def.envVar];
  let globalEnabled: boolean;

  if (envValue === undefined || envValue === "") {
    globalEnabled = def.defaultEnabled;
  } else {
    globalEnabled = envValue === "true" || envValue === "1";
  }

  if (!globalEnabled) {
    return false;
  }

  // Step 2: Check plan-level gating (if applicable)
  if (def.planField && planSlug) {
    const plan = PLANS[planSlug];
    if (plan) {
      const planValue = plan[def.planField as keyof typeof plan];
      if (typeof planValue === "boolean") {
        return planValue;
      }
    }
  }

  return true;
}

/**
 * Get all feature flags and their current state.
 * Useful for the dashboard API or debugging.
 */
export function getFeatureFlags(planSlug?: PlanSlug): Record<FeatureKey, {
  enabled: boolean;
  description: string;
  globalOverride: string | undefined;
  planGated: boolean;
}> {
  const flags = {} as Record<FeatureKey, {
    enabled: boolean;
    description: string;
    globalOverride: string | undefined;
    planGated: boolean;
  }>;

  for (const [key, def] of Object.entries(FEATURE_DEFINITIONS)) {
    const featureKey = key as FeatureKey;
    flags[featureKey] = {
      enabled: isFeatureEnabled(featureKey, planSlug),
      description: def.description,
      globalOverride: process.env[def.envVar],
      planGated: !!def.planField,
    };
  }

  return flags;
}

/**
 * Check if a feature is enabled and throw a user-friendly error if not.
 * Designed for use in API route guards.
 */
export function requireFeature(feature: FeatureKey, planSlug?: PlanSlug): void {
  if (!isFeatureEnabled(feature, planSlug)) {
    const def = FEATURE_DEFINITIONS[feature];
    const reason = def.planField && planSlug
      ? `${def.description} is not available on the ${planSlug} plan. Upgrade to enable this feature.`
      : `${def.description} is currently disabled.`;
    throw new FeatureDisabledError(feature, reason);
  }
}

export class FeatureDisabledError extends Error {
  public readonly feature: FeatureKey;
  public readonly statusCode = 403;

  constructor(feature: FeatureKey, message: string) {
    super(message);
    this.name = "FeatureDisabledError";
    this.feature = feature;
  }
}
