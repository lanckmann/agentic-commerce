/**
 * Agentic Commerce Engine — Frontend Analytics (PostHog)
 * ────────────────────────────────────────────────────────
 * Centralized analytics module using PostHog for product analytics.
 * Supports GDPR compliance with optional consent management.
 *
 * Usage:
 *   import { analytics, trackEvent, identifyMerchant } from './lib/analytics';
 *
 *   // Initialize on app load
 *   analytics.init();
 *
 *   // Identify merchant
 *   identifyMerchant('my-store.myshopify.com', { plan: 'starter' });
 *
 *   // Track events
 *   trackEvent('onboarding_started');
 */

import posthog from 'posthog-js';

// ─── Configuration ─────────────────────────────────────────────────────────

const POSTHOG_API_KEY = import.meta.env.VITE_POSTHOG_API_KEY || '';
const POSTHOG_HOST = import.meta.env.VITE_POSTHOG_HOST || 'https://eu.posthog.com';
const POSTHOG_ENABLED = import.meta.env.VITE_POSTHOG_ENABLED !== 'false';

// ─── Event Types ───────────────────────────────────────────────────────────

export type AnalyticsEvent =
  // Lifecycle events
  | 'app_installed'
  | 'app_uninstalled'
  // Onboarding
  | 'onboarding_started'
  | 'onboarding_step_completed'
  | 'onboarding_completed'
  | 'onboarding_abandoned'
  // MCP/AI events
  | 'first_mcp_connection'
  | 'mcp_session_started'
  | 'first_ai_order'
  // Billing
  | 'plan_upgraded'
  | 'plan_downgraded'
  | 'plan_selected'
  | 'billing_page_viewed'
  // Feature usage
  | 'feature_used'
  | 'page_viewed'
  | 'page_view'
  | 'dashboard_viewed'
  | 'dashboard_opened'
  // Engagement
  | 'notification_clicked'
  | 'export_created'
  | 'template_installed'
  | 'api_key_created'
  // Error tracking
  | 'error_encountered'
  // Time tracking
  | 'time_on_page'
  // Referral (AARRR)
  | 'share_link_generated'
  | 'share_link_copied';

// ─── Event Properties ──────────────────────────────────────────────────────

export interface EventProperties {
  // Common
  shop_domain?: string;
  timestamp?: string;

  // Onboarding
  step_id?: string;
  step_name?: string;
  duration_seconds?: number;

  // Plan events
  from_plan?: string;
  to_plan?: string;
  plan_price?: number;

  // Page/Feature tracking
  page_name?: string;
  page_path?: string;
  feature_name?: string;
  referrer?: string;

  // Error tracking
  error_type?: string;
  error_message?: string;
  error_stack?: string;
  error_component?: string;

  // Time tracking
  time_spent_seconds?: number;
  scroll_depth_percent?: number;

  // MCP events
  session_id?: string;
  agent_id?: string;

  // Order events
  order_id?: string;
  order_total?: number;
  currency?: string;
  item_count?: number;

  // Generic
  [key: string]: unknown;
}

// ─── Merchant Properties ───────────────────────────────────────────────────

export interface MerchantProperties {
  plan?: string;
  plan_price?: number;
  shop_name?: string;
  shop_domain?: string;
  products_count?: number;
  orders_count?: number;
  created_at?: string;
  locale?: string;
  timezone?: string;
  currency?: string;
  [key: string]: unknown;
}

// ─── Consent State ─────────────────────────────────────────────────────────

const CONSENT_KEY = 'agentic_analytics_consent';

interface ConsentState {
  analytics: boolean;
  marketing: boolean;
  timestamp: number;
}

function getConsentState(): ConsentState | null {
  try {
    const stored = localStorage.getItem(CONSENT_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

function setConsentState(state: Partial<ConsentState>): void {
  try {
    const current = getConsentState() || { analytics: false, marketing: false, timestamp: 0 };
    const updated: ConsentState = {
      ...current,
      ...state,
      timestamp: Date.now(),
    };
    localStorage.setItem(CONSENT_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

// ─── Analytics Class ───────────────────────────────────────────────────────

class Analytics {
  private initialized = false;
  private merchantId: string | null = null;
  private consentGiven = false;

  /**
   * Initialize PostHog SDK.
   * Call this once on app startup.
   */
  init(): void {
    if (this.initialized) return;

    // Check if PostHog is configured
    if (!POSTHOG_API_KEY || !POSTHOG_ENABLED) {
      console.debug('[Analytics] PostHog disabled or not configured');
      return;
    }

    // Check consent (GDPR)
    const consent = getConsentState();
    this.consentGiven = consent?.analytics ?? false;

    try {
      posthog.init(POSTHOG_API_KEY, {
        api_host: POSTHOG_HOST,
        loaded: (ph) => {
          // Respect GDPR: opt out by default until consent given
          if (!this.consentGiven) {
            ph.opt_out_capturing();
          }
          console.debug('[Analytics] PostHog initialized', { consentGiven: this.consentGiven });
        },
        // Privacy-friendly defaults
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_session_recording: true,
        persistence: this.consentGiven ? 'localStorage+cookie' : 'memory',
        // EU data residency
        bootstrap: {
          distinctID: undefined,
        },
      });

      this.initialized = true;
    } catch (error) {
      console.error('[Analytics] Failed to initialize PostHog', error);
    }
  }

  /**
   * Grant analytics consent (GDPR).
   * This enables tracking and persists consent.
   */
  grantConsent(): void {
    this.consentGiven = true;
    setConsentState({ analytics: true });

    if (this.initialized) {
      posthog.opt_in_capturing();
      posthog.set_config({ persistence: 'localStorage+cookie' });
    }

    console.debug('[Analytics] Consent granted');
  }

  /**
   * Revoke analytics consent (GDPR).
   * This disables tracking and clears stored data.
   */
  revokeConsent(): void {
    this.consentGiven = false;
    setConsentState({ analytics: false });

    if (this.initialized) {
      posthog.opt_out_capturing();
      posthog.reset();
    }

    console.debug('[Analytics] Consent revoked');
  }

  /**
   * Check if analytics consent has been given.
   */
  hasConsent(): boolean {
    return this.consentGiven;
  }

  /**
   * Identify the current merchant (shop).
   * Should be called after OAuth authentication.
   */
  identify(shopDomain: string, properties?: MerchantProperties): void {
    if (!this.initialized || !this.consentGiven) return;

    this.merchantId = shopDomain;

    try {
      posthog.identify(shopDomain, {
        shop_domain: shopDomain,
        ...properties,
      });

      // Set super properties for all future events
      posthog.register({
        shop_domain: shopDomain,
        app_version: import.meta.env.VITE_APP_VERSION || '1.0.0',
      });

      console.debug('[Analytics] Merchant identified', shopDomain);
    } catch (error) {
      console.error('[Analytics] Failed to identify merchant', error);
    }
  }

  /**
   * Track a custom event.
   */
  track(event: AnalyticsEvent, properties?: EventProperties): void {
    if (!this.initialized || !this.consentGiven) {
      console.debug('[Analytics] Event skipped (no consent)', event);
      return;
    }

    try {
      posthog.capture(event, {
        timestamp: new Date().toISOString(),
        ...(this.merchantId ? { merchant_id: this.merchantId } : {}),
        ...properties,
      });

      console.debug('[Analytics] Event tracked', event, properties);
    } catch (error) {
      console.error('[Analytics] Failed to track event', event, error);
    }
  }

  /**
   * Track a page view.
   */
  trackPageView(pageName: string, pagePath?: string): void {
    this.track('page_viewed', {
      page_name: pageName,
      page_path: pagePath || window.location.pathname,
      referrer: document.referrer,
    });
  }

  /**
   * Reset identity (on logout or shop switch).
   */
  reset(): void {
    if (!this.initialized) return;

    this.merchantId = null;
    posthog.reset();
    console.debug('[Analytics] Identity reset');
  }

  /**
   * Get current distinct ID (for server-side correlation).
   */
  getDistinctId(): string | null {
    if (!this.initialized) return null;
    return posthog.get_distinct_id() || null;
  }

  /**
   * Check if PostHog is properly initialized and enabled.
   */
  isEnabled(): boolean {
    return this.initialized && POSTHOG_ENABLED;
  }
}

// ─── Singleton Export ──────────────────────────────────────────────────────

export const analytics = new Analytics();

// ─── Convenience Functions ─────────────────────────────────────────────────

export function initAnalytics(): void {
  analytics.init();
}

export function identifyMerchant(shopDomain: string, properties?: MerchantProperties): void {
  analytics.identify(shopDomain, properties);
}

export function trackEvent(event: AnalyticsEvent, properties?: EventProperties): void {
  analytics.track(event, properties);
}

export function trackPageView(pageName: string, pagePath?: string): void {
  analytics.trackPageView(pageName, pagePath);
}

export function grantAnalyticsConsent(): void {
  analytics.grantConsent();
}

export function revokeAnalyticsConsent(): void {
  analytics.revokeConsent();
}

export function hasAnalyticsConsent(): boolean {
  return analytics.hasConsent();
}

// ─── React Hook ────────────────────────────────────────────────────────────

import { useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * React hook for analytics integration.
 * Automatically tracks page views and provides tracking utilities.
 */
export function useAnalytics() {
  const location = useLocation();

  // Track page views on route change
  useEffect(() => {
    const pageName = getPageNameFromPath(location.pathname);
    trackPageView(pageName, location.pathname);
  }, [location.pathname]);

  const track = useCallback((event: AnalyticsEvent, properties?: EventProperties) => {
    trackEvent(event, properties);
  }, []);

  return {
    track,
    trackPageView,
    identify: identifyMerchant,
    grantConsent: grantAnalyticsConsent,
    revokeConsent: revokeAnalyticsConsent,
    hasConsent: hasAnalyticsConsent,
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function getPageNameFromPath(path: string): string {
  const routes: Record<string, string> = {
    '/': 'Dashboard',
    '/billing': 'Billing',
    '/analytics': 'Analytics',
    '/a2a': 'A2A Inbox',
    '/loyalty': 'Loyalty',
    '/templates': 'Templates',
    '/exports': 'Exports',
    '/api-keys': 'API Keys',
    '/webhooks': 'Webhooks',
    '/scheduler': 'Scheduler',
    '/audit-logs': 'Audit Logs',
    '/rate-limit': 'Rate Limit',
    '/health': 'Health',
  };

  return routes[path] || 'Unknown Page';
}

// ─── Predefined Event Trackers ─────────────────────────────────────────────

export const AnalyticsEvents = {
  // Onboarding
  onboardingStarted: (shopDomain: string) => {
    trackEvent('onboarding_started', { shop_domain: shopDomain });
  },

  onboardingStepCompleted: (stepId: string, stepName: string, durationSeconds?: number) => {
    trackEvent('onboarding_step_completed', {
      step_id: stepId,
      step_name: stepName,
      duration_seconds: durationSeconds,
    });
  },

  onboardingCompleted: (shopDomain: string, totalDurationSeconds?: number) => {
    trackEvent('onboarding_completed', {
      shop_domain: shopDomain,
      duration_seconds: totalDurationSeconds,
    });
  },

  // Plan changes
  planUpgraded: (fromPlan: string, toPlan: string, price: number) => {
    trackEvent('plan_upgraded', {
      from_plan: fromPlan,
      to_plan: toPlan,
      plan_price: price,
    });
  },

  planDowngraded: (fromPlan: string, toPlan: string, price: number) => {
    trackEvent('plan_downgraded', {
      from_plan: fromPlan,
      to_plan: toPlan,
      plan_price: price,
    });
  },

  // MCP
  firstMcpConnection: (shopDomain: string, agentId?: string) => {
    trackEvent('first_mcp_connection', {
      shop_domain: shopDomain,
      agent_id: agentId,
    });
  },

  // AI Orders
  firstAiOrder: (shopDomain: string, orderId: string, orderTotal: number, currency: string) => {
    trackEvent('first_ai_order', {
      shop_domain: shopDomain,
      order_id: orderId,
      order_total: orderTotal,
      currency,
    });
  },

  // Feature usage
  featureUsed: (featureName: string, properties?: EventProperties) => {
    trackEvent('feature_used', {
      feature_name: featureName,
      ...properties,
    });
  },

  // Dashboard
  dashboardViewed: (shopDomain: string) => {
    trackEvent('dashboard_viewed', { shop_domain: shopDomain });
  },

  dashboardOpened: (shopDomain: string) => {
    trackEvent('dashboard_opened', { shop_domain: shopDomain });
  },

  // Plan selection (for billing funnel)
  planSelected: (planName: string, planPrice: number) => {
    trackEvent('plan_selected', {
      plan: planName,
      plan_price: planPrice,
    });
  },

  // Error tracking
  errorEncountered: (
    errorType: string,
    errorMessage: string,
    errorComponent?: string,
    errorStack?: string
  ) => {
    trackEvent('error_encountered', {
      error_type: errorType,
      error_message: errorMessage,
      error_component: errorComponent,
      error_stack: errorStack,
    });
  },

  // Time on page tracking
  timeOnPage: (pageName: string, timeSpentSeconds: number, scrollDepthPercent?: number) => {
    trackEvent('time_on_page', {
      page_name: pageName,
      time_spent_seconds: timeSpentSeconds,
      scroll_depth_percent: scrollDepthPercent,
    });
  },

  // Page view (alias for consistency)
  pageView: (pageName: string, pagePath?: string) => {
    trackEvent('page_view', {
      page_name: pageName,
      page_path: pagePath || window.location.pathname,
      referrer: document.referrer,
    });
  },

  // Referral (AARRR)
  shareLinkGenerated: (shopDomain: string, channel?: string) => {
    trackEvent('share_link_generated', {
      shop_domain: shopDomain,
      feature_name: channel || 'mcp_endpoint',
    });
  },

  shareLinkCopied: (shopDomain: string, linkType: string) => {
    trackEvent('share_link_copied', {
      shop_domain: shopDomain,
      feature_name: linkType,
    });
  },
};

export default analytics;
