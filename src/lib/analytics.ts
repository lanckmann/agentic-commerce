/**
 * Agentic Commerce Engine — Backend Analytics (PostHog)
 * ────────────────────────────────────────────────────────
 * Server-side analytics using PostHog Node SDK.
 * Tracks backend events like MCP tool calls, checkouts, and AI attribution.
 *
 * Usage:
 *   import { serverAnalytics, trackServerEvent } from './lib/analytics';
 *
 *   // Track server-side event
 *   trackServerEvent('mcp_tool_called', 'shop.myshopify.com', {
 *     tool_name: 'search_catalog',
 *     execution_time_ms: 150,
 *   });
 */

import { PostHog } from 'posthog-node';
import { logger } from '../utils/logger.js';

// ─── Configuration ─────────────────────────────────────────────────────────

const POSTHOG_API_KEY = process.env.POSTHOG_API_KEY || '';
const POSTHOG_HOST = process.env.POSTHOG_HOST || 'https://eu.posthog.com';
const POSTHOG_ENABLED = process.env.POSTHOG_ENABLED !== 'false';

// ─── Event Types ───────────────────────────────────────────────────────────

export type ServerAnalyticsEvent =
  // MCP events
  | 'mcp_tool_called'
  | 'mcp_session_started'
  | 'mcp_session_ended'
  | 'mcp_error'
  // Checkout events
  | 'checkout_created'
  | 'checkout_completed'
  | 'checkout_abandoned'
  // AI attribution
  | 'ai_attribution_recorded'
  | 'ai_order_created'
  | 'first_ai_order'
  // App lifecycle
  | 'app_installed'
  | 'app_uninstalled'
  | 'merchant_churn'
  // Catalog events
  | 'catalog_audit_completed'
  | 'catalog_enrichment_started'
  | 'catalog_enrichment_completed'
  // Billing
  | 'subscription_created'
  | 'subscription_updated'
  | 'subscription_cancelled'
  | 'plan_upgraded'
  | 'plan_downgraded'
  | 'usage_charge_created'
  // Activation metrics
  | 'first_enrichment_completed'
  | 'activation_milestone_reached'
  // Webhooks
  | 'webhook_received'
  | 'webhook_processed'
  | 'webhook_failed'
  // Retention (AARRR)
  | 'daily_active_merchant'
  | 'weekly_ai_interactions'
  | 'monthly_revenue_via_ai'
  // Referral (AARRR)
  | 'share_link_generated'
  | 'referred_merchant_installed';

// ─── Event Properties ──────────────────────────────────────────────────────

export interface ServerEventProperties {
  // Common
  shop_domain?: string;
  timestamp?: string;
  request_id?: string;

  // MCP events
  tool_name?: string;
  execution_time_ms?: number;
  session_id?: string;
  agent_id?: string;
  success?: boolean;
  error_message?: string;

  // Checkout
  checkout_id?: string;
  checkout_token?: string;
  line_items_count?: number;
  subtotal?: number;
  total?: number;
  currency?: string;

  // Order
  order_id?: string;
  order_number?: string;
  order_total?: number;
  item_count?: number;

  // Attribution
  attribution_source?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;

  // Billing
  plan?: string;
  plan_price?: number;
  from_plan?: string;
  to_plan?: string;
  mrr_change?: number;

  // Churn
  churn_reason?: string;
  days_as_customer?: number;
  lifetime_value?: number;

  // Catalog audit
  products_audited?: number;
  issues_found?: number;
  audit_duration_ms?: number;

  // Activation
  time_to_first_enrichment_hours?: number;
  milestone?: string;

  // Webhook
  webhook_topic?: string;
  webhook_id?: string;
  processing_time_ms?: number;

  // Generic
  [key: string]: unknown;
}

// ─── Merchant Properties ───────────────────────────────────────────────────

export interface ServerMerchantProperties {
  plan?: string;
  plan_price?: number;
  shop_name?: string;
  products_count?: number;
  orders_count?: number;
  ai_orders_count?: number;
  mcp_connections_count?: number;
  created_at?: string;
  last_active_at?: string;
  [key: string]: unknown;
}

// ─── Analytics Class ───────────────────────────────────────────────────────

class ServerAnalytics {
  private client: PostHog | null = null;
  private initialized = false;

  /**
   * Initialize PostHog Node SDK.
   * Call this once on server startup.
   */
  init(): void {
    if (this.initialized) return;

    if (!POSTHOG_API_KEY || !POSTHOG_ENABLED) {
      logger.info('[Analytics] PostHog disabled or not configured');
      return;
    }

    try {
      this.client = new PostHog(POSTHOG_API_KEY, {
        host: POSTHOG_HOST,
        flushAt: 20,
        flushInterval: 10000,
      });

      this.initialized = true;
      logger.info('[Analytics] PostHog Node SDK initialized');
    } catch (error) {
      logger.error({ error }, '[Analytics] Failed to initialize PostHog');
    }
  }

  /**
   * Identify a merchant with properties.
   */
  identify(shopDomain: string, properties?: ServerMerchantProperties): void {
    if (!this.client || !this.initialized) return;

    try {
      this.client.identify({
        distinctId: shopDomain,
        properties: {
          shop_domain: shopDomain,
          ...properties,
        },
      });
    } catch (error) {
      logger.error({ error, shopDomain }, '[Analytics] Failed to identify merchant');
    }
  }

  /**
   * Track a server-side event.
   */
  track(event: ServerAnalyticsEvent, shopDomain: string, properties?: ServerEventProperties): void {
    if (!this.client || !this.initialized) {
      logger.debug({ event, shopDomain }, '[Analytics] Event skipped (not initialized)');
      return;
    }

    try {
      this.client.capture({
        distinctId: shopDomain,
        event,
        properties: {
          shop_domain: shopDomain,
          timestamp: new Date().toISOString(),
          environment: process.env.NODE_ENV || 'development',
          ...properties,
        },
      });

      logger.debug({ event, shopDomain }, '[Analytics] Event tracked');
    } catch (error) {
      logger.error({ error, event, shopDomain }, '[Analytics] Failed to track event');
    }
  }

  /**
   * Track a group (for B2B analytics).
   */
  groupIdentify(groupType: string, groupKey: string, properties?: Record<string, unknown>): void {
    if (!this.client || !this.initialized) return;

    try {
      this.client.groupIdentify({
        groupType,
        groupKey,
        properties,
      });
    } catch (error) {
      logger.error({ error, groupType, groupKey }, '[Analytics] Failed to identify group');
    }
  }

  /**
   * Flush pending events (call before shutdown).
   */
  async flush(): Promise<void> {
    if (!this.client) return;

    try {
      await this.client.flush();
      logger.info('[Analytics] Events flushed');
    } catch (error) {
      logger.error({ error }, '[Analytics] Failed to flush events');
    }
  }

  /**
   * Shutdown the client gracefully.
   */
  async shutdown(): Promise<void> {
    if (!this.client) return;

    try {
      await this.client.shutdown();
      this.initialized = false;
      logger.info('[Analytics] PostHog shutdown complete');
    } catch (error) {
      logger.error({ error }, '[Analytics] Failed to shutdown PostHog');
    }
  }

  /**
   * Check if analytics is enabled.
   */
  isEnabled(): boolean {
    return this.initialized && POSTHOG_ENABLED;
  }
}

// ─── Singleton Export ──────────────────────────────────────────────────────

export const serverAnalytics = new ServerAnalytics();

// ─── Convenience Functions ─────────────────────────────────────────────────

export function initServerAnalytics(): void {
  serverAnalytics.init();
}

export function trackServerEvent(
  event: ServerAnalyticsEvent,
  shopDomain: string,
  properties?: ServerEventProperties
): void {
  serverAnalytics.track(event, shopDomain, properties);
}

export function identifyServerMerchant(
  shopDomain: string,
  properties?: ServerMerchantProperties
): void {
  serverAnalytics.identify(shopDomain, properties);
}

// ─── Predefined Event Trackers ─────────────────────────────────────────────

export const ServerAnalyticsEvents = {
  // MCP Tool Events
  mcpToolCalled: (
    shopDomain: string,
    toolName: string,
    executionTimeMs: number,
    success: boolean,
    sessionId?: string,
    agentId?: string
  ) => {
    trackServerEvent('mcp_tool_called', shopDomain, {
      tool_name: toolName,
      execution_time_ms: executionTimeMs,
      success,
      session_id: sessionId,
      agent_id: agentId,
    });
  },

  mcpSessionStarted: (shopDomain: string, sessionId: string, agentId?: string) => {
    trackServerEvent('mcp_session_started', shopDomain, {
      session_id: sessionId,
      agent_id: agentId,
    });
  },

  // Checkout Events
  checkoutCreated: (
    shopDomain: string,
    checkoutId: string,
    lineItemsCount: number,
    total: number,
    currency: string
  ) => {
    trackServerEvent('checkout_created', shopDomain, {
      checkout_id: checkoutId,
      line_items_count: lineItemsCount,
      total,
      currency,
    });
  },

  checkoutCompleted: (
    shopDomain: string,
    checkoutId: string,
    orderId: string,
    total: number,
    currency: string
  ) => {
    trackServerEvent('checkout_completed', shopDomain, {
      checkout_id: checkoutId,
      order_id: orderId,
      total,
      currency,
    });
  },

  // AI Attribution
  aiAttributionRecorded: (
    shopDomain: string,
    orderId: string,
    orderTotal: number,
    currency: string,
    attributionSource?: string
  ) => {
    trackServerEvent('ai_attribution_recorded', shopDomain, {
      order_id: orderId,
      order_total: orderTotal,
      currency,
      attribution_source: attributionSource || 'mcp',
    });
  },

  firstAiOrder: (
    shopDomain: string,
    orderId: string,
    orderTotal: number,
    currency: string
  ) => {
    trackServerEvent('first_ai_order', shopDomain, {
      order_id: orderId,
      order_total: orderTotal,
      currency,
    });
  },

  // App Lifecycle
  appInstalled: (shopDomain: string, plan?: string) => {
    trackServerEvent('app_installed', shopDomain, { plan });
  },

  appUninstalled: (shopDomain: string, plan?: string, daysActive?: number) => {
    trackServerEvent('app_uninstalled', shopDomain, {
      plan,
      days_active: daysActive,
    });
  },

  // Billing
  subscriptionCreated: (shopDomain: string, plan: string, price: number) => {
    trackServerEvent('subscription_created', shopDomain, {
      plan,
      plan_price: price,
    });
  },

  subscriptionUpdated: (shopDomain: string, fromPlan: string, toPlan: string, price: number) => {
    trackServerEvent('subscription_updated', shopDomain, {
      from_plan: fromPlan,
      to_plan: toPlan,
      plan_price: price,
    });
  },

  // Webhooks
  webhookReceived: (shopDomain: string, topic: string, webhookId?: string) => {
    trackServerEvent('webhook_received', shopDomain, {
      webhook_topic: topic,
      webhook_id: webhookId,
    });
  },

  webhookProcessed: (shopDomain: string, topic: string, processingTimeMs: number) => {
    trackServerEvent('webhook_processed', shopDomain, {
      webhook_topic: topic,
      processing_time_ms: processingTimeMs,
    });
  },

  // ─── AARRR Metrics Events ───────────────────────────────────────────────────

  // Acquisition: Track app installation
  trackInstall: (shopDomain: string, plan?: string, referralSource?: string) => {
    trackServerEvent('app_installed', shopDomain, {
      plan: plan || 'free',
      utm_source: referralSource,
    });
    // Identify merchant on install
    serverAnalytics.identify(shopDomain, {
      plan: plan || 'free',
      created_at: new Date().toISOString(),
    });
  },

  // Activation: Track first AI order (key activation event)
  trackFirstOrder: (
    shopDomain: string,
    orderId: string,
    orderTotal: number,
    currency: string,
    hoursFromInstall?: number
  ) => {
    trackServerEvent('first_ai_order', shopDomain, {
      order_id: orderId,
      order_total: orderTotal,
      currency,
      time_to_first_enrichment_hours: hoursFromInstall,
      milestone: 'first_ai_order',
    });
  },

  // Activation: Track first catalog enrichment (24h activation metric)
  trackFirstEnrichment: (shopDomain: string, productsEnriched: number, hoursFromInstall: number) => {
    trackServerEvent('first_enrichment_completed', shopDomain, {
      products_audited: productsEnriched,
      time_to_first_enrichment_hours: hoursFromInstall,
      milestone: 'first_enrichment',
    });
  },

  // Retention: Track catalog audit completed
  catalogAuditCompleted: (
    shopDomain: string,
    productsAudited: number,
    issuesFound: number,
    durationMs: number
  ) => {
    trackServerEvent('catalog_audit_completed', shopDomain, {
      products_audited: productsAudited,
      issues_found: issuesFound,
      audit_duration_ms: durationMs,
    });
  },

  // Revenue: Track plan upgrade
  planUpgraded: (shopDomain: string, fromPlan: string, toPlan: string, newPrice: number) => {
    trackServerEvent('plan_upgraded', shopDomain, {
      from_plan: fromPlan,
      to_plan: toPlan,
      plan_price: newPrice,
      mrr_change: newPrice,
    });
  },

  // Revenue: Track plan downgrade
  planDowngraded: (shopDomain: string, fromPlan: string, toPlan: string, newPrice: number) => {
    trackServerEvent('plan_downgraded', shopDomain, {
      from_plan: fromPlan,
      to_plan: toPlan,
      plan_price: newPrice,
    });
  },

  // Churn: Track merchant churn
  trackChurn: (
    shopDomain: string,
    reason?: string,
    daysAsCustomer?: number,
    lifetimeValue?: number,
    lastPlan?: string
  ) => {
    trackServerEvent('merchant_churn', shopDomain, {
      churn_reason: reason || 'unknown',
      days_as_customer: daysAsCustomer,
      lifetime_value: lifetimeValue,
      plan: lastPlan,
    });
  },

  // Activation milestone
  activationMilestoneReached: (shopDomain: string, milestone: string) => {
    trackServerEvent('activation_milestone_reached', shopDomain, {
      milestone,
    });
  },

  // ─── Retention (AARRR) ────────────────────────────────────────────────────

  // Track daily active merchant (call on any meaningful merchant action)
  dailyActiveMerchant: (shopDomain: string, actionType?: string) => {
    trackServerEvent('daily_active_merchant', shopDomain, {
      milestone: 'daily_active',
      feature_name: actionType,
    });
  },

  // Track weekly AI interaction count
  weeklyAiInteractions: (shopDomain: string, count: number, weekStart: string) => {
    trackServerEvent('weekly_ai_interactions', shopDomain, {
      products_audited: count, // reuse field for count
      milestone: `week_${weekStart}`,
    });
  },

  // Track monthly revenue generated via AI
  monthlyRevenueViaAi: (shopDomain: string, revenue: number, currency: string, month: string) => {
    trackServerEvent('monthly_revenue_via_ai', shopDomain, {
      order_total: revenue,
      currency,
      milestone: `month_${month}`,
    });
  },

  // ─── Referral (AARRR) ────────────────────────────────────────────────────

  // Track share link generated
  shareLinkGenerated: (shopDomain: string, channel?: string) => {
    trackServerEvent('share_link_generated', shopDomain, {
      attribution_source: channel || 'direct',
    });
  },

  // Track referred merchant installation
  referredMerchantInstalled: (
    referrerDomain: string,
    newMerchantDomain: string,
    referralCode?: string
  ) => {
    trackServerEvent('referred_merchant_installed', referrerDomain, {
      shop_domain: newMerchantDomain,
      utm_source: 'referral',
      utm_campaign: referralCode,
    });
  },
};

export default serverAnalytics;
