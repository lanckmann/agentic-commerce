/**
 * Single source of truth for all pricing plans.
 *
 * Import this everywhere pricing data is needed (backend, frontend, landing, tests)
 * to prevent divergence between billing logic and marketing copy.
 *
 * NOTE: For the first 2 weeks post-launch, only the Free plan is active.
 * Paid plans will be enabled later.
 */

export type PlanSlug = "free" | "starter" | "growth" | "enterprise";

export interface PlanConfig {
  slug: PlanSlug;
  name: string;
  /** Full billing name used in Shopify Billing API */
  billingName: string;
  /** Monthly price in USD */
  price: number;
  /** Maximum AI-attributed orders per month (null = unlimited) */
  maxAiOrders: number | null;
  /** Maximum products that can be enriched */
  maxProducts: number;
  /** A2A messaging enabled */
  a2aEnabled: boolean;
  /** Advanced analytics enabled */
  advancedAnalytics: boolean;
  /** Priority support */
  prioritySupport: boolean;
}

export const PLAN_CONFIGS: Record<PlanSlug, PlanConfig> = {
  free: {
    slug: "free",
    name: "Free",
    billingName: "Agentic Commerce Free",
    price: 0,
    maxAiOrders: 10,
    maxProducts: 25,
    a2aEnabled: false,
    advancedAnalytics: false,
    prioritySupport: false,
  },
  starter: {
    slug: "starter",
    name: "Starter",
    billingName: "Agentic Commerce Starter",
    price: 9.99,
    maxAiOrders: 100,
    maxProducts: 200,
    a2aEnabled: false,
    advancedAnalytics: false,
    prioritySupport: false,
  },
  growth: {
    slug: "growth",
    name: "Growth",
    billingName: "Agentic Commerce Growth",
    price: 23.99,
    maxAiOrders: 500,
    maxProducts: 1000,
    a2aEnabled: true,
    advancedAnalytics: true,
    prioritySupport: false,
  },
  enterprise: {
    slug: "enterprise",
    name: "Enterprise",
    billingName: "Agentic Commerce Enterprise",
    price: 99.99,
    maxAiOrders: null,
    maxProducts: 10000,
    a2aEnabled: true,
    advancedAnalytics: true,
    prioritySupport: true,
  },
} as const;

export const PLAN_SLUGS: PlanSlug[] = ["free", "starter", "growth", "enterprise"];

export function getPlanConfig(slug: PlanSlug): PlanConfig {
  return PLAN_CONFIGS[slug];
}

export function formatPrice(price: number): string {
  if (price === 0) return "$0";
  return `$${price.toFixed(2)}`;
}

export function formatMaxOrders(maxAiOrders: number | null): string {
  return maxAiOrders === null ? "unlimited" : String(maxAiOrders);
}
