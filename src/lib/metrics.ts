/**
 * OpenTelemetry Metrics for Agentic Commerce Engine
 *
 * Provides custom metrics for business logic, MCP tools, and infrastructure.
 * Integrates with Grafana Cloud via OTLP exporter.
 *
 * Usage:
 *   import { metrics } from './lib/metrics.js';
 *
 *   // Record HTTP request
 *   metrics.recordHttpRequest('/api/checkout', 'POST', 200, 150);
 *
 *   // Record MCP tool call
 *   metrics.recordMcpToolCall('search_products', 250, false);
 *
 *   // Record checkout
 *   metrics.recordCheckoutCreated('shop.myshopify.com');
 *   metrics.recordCheckoutCompleted('shop.myshopify.com', 99.99, 'ai-recommendation');
 */

import { logger } from '../utils/logger.js';

// ─── Type Definitions ───────────────────────────────────────────────────────

interface Histogram {
  record(value: number, attributes?: Record<string, string | number>): void;
}

interface Counter {
  add(value: number, attributes?: Record<string, string | number>): void;
}

interface Meter {
  createHistogram(name: string, options?: { description?: string; unit?: string }): Histogram;
  createCounter(name: string, options?: { description?: string; unit?: string }): Counter;
  createObservableGauge(
    name: string,
    options?: { description?: string; unit?: string }
  ): { addCallback(callback: (result: { observe: (value: number, attrs?: Record<string, string>) => void }) => void): void };
}

// ─── No-Op Implementations ──────────────────────────────────────────────────

const noOpHistogram: Histogram = { record: () => {} };
const noOpCounter: Counter = { add: () => {} };

const noOpMeter: Meter = {
  createHistogram: () => noOpHistogram,
  createCounter: () => noOpCounter,
  createObservableGauge: () => ({ addCallback: () => {} }),
};

// ─── Metrics State ──────────────────────────────────────────────────────────

let meter: Meter = noOpMeter;
let isInitialized = false;

// Metric instances
let httpRequestDuration: Histogram = noOpHistogram;
let httpRequestsTotal: Counter = noOpCounter;

let mcpToolCalls: Counter = noOpCounter;
let mcpToolDuration: Histogram = noOpHistogram;
let mcpToolErrors: Counter = noOpCounter;

let merchantRequests: Counter = noOpCounter;
let merchantErrors: Counter = noOpCounter;
let merchantApiCalls: Counter = noOpCounter;
let merchantRequestDuration: Histogram = noOpHistogram;

let checkoutCreated: Counter = noOpCounter;
let checkoutCompleted: Counter = noOpCounter;
let checkoutAbandoned: Counter = noOpCounter;
let checkoutRevenue: Counter = noOpCounter;
let checkoutItems: Counter = noOpCounter;
let aiRecommendations: Counter = noOpCounter;

// Checkout funnel metrics
let checkoutFunnelViewed: Counter = noOpCounter;
let checkoutFunnelAddedToCart: Counter = noOpCounter;
let checkoutFunnelInitiated: Counter = noOpCounter;
let checkoutFunnelPaymentEntered: Counter = noOpCounter;
let checkoutFunnelPurchased: Counter = noOpCounter;

// Revenue tracking
let revenueUsd: Counter = noOpCounter;

// A/B Testing metrics
let abTestShown: Counter = noOpCounter;
let abTestCarted: Counter = noOpCounter;
let abTestConverted: Counter = noOpCounter;
let abTestRevenue: Counter = noOpCounter;

// Recommendation feedback loop metrics
let recoShown: Counter = noOpCounter;
let recoClicked: Counter = noOpCounter;
let recoFeedbackScore: Histogram = noOpHistogram;
let recoDiversityInjected: Counter = noOpCounter;

// Infrastructure state (updated by health checks)
let redisConnectionStatus = 1;
let postgresConnectionStatus = 1;
const circuitBreakerStates: Record<string, number> = {};

// ─── Initialization ─────────────────────────────────────────────────────────

/**
 * Initialize OpenTelemetry Metrics.
 * Call this after telemetry initialization.
 */
export async function initializeMetrics(): Promise<void> {
  const isEnabled = process.env.OTEL_ENABLED === 'true' && process.env.METRICS_ENABLED !== 'false';

  if (!isEnabled) {
    logger.debug({}, 'OpenTelemetry Metrics disabled');
    return;
  }

  try {
    const { MeterProvider, PeriodicExportingMetricReader } = await import('@opentelemetry/sdk-metrics');
    const { OTLPMetricExporter } = await import('@opentelemetry/exporter-metrics-otlp-http');
    const resourcesModule = await import('@opentelemetry/resources');
    
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Resource = (resourcesModule as any).Resource;

    const serviceName = process.env.OTEL_SERVICE_NAME || 'agentic-commerce';
    const prefix = process.env.METRICS_PREFIX || 'agentic';
    const exportIntervalMs = parseInt(process.env.METRICS_EXPORT_INTERVAL_MS || '60000', 10);

    // Configure OTLP exporter for metrics
    const exporter = new OTLPMetricExporter({
      url: `${process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318'}/v1/metrics`,
      headers: parseOtlpHeaders(),
    });

    // Create meter provider with standard semantic convention keys
    const meterProvider = new MeterProvider({
      resource: new Resource({
        'service.name': serviceName,
        'service.version': process.env.npm_package_version || '1.0.0',
        'deployment.environment': process.env.NODE_ENV || 'development',
      }),
      readers: [
        new PeriodicExportingMetricReader({
          exporter,
          exportIntervalMillis: exportIntervalMs,
        }),
      ],
    });

    meter = meterProvider.getMeter(serviceName);

    // ─── HTTP Metrics ─────────────────────────────────────────────────────
    httpRequestDuration = meter.createHistogram(`${prefix}_http_request_duration_seconds`, {
      description: 'HTTP request duration in seconds',
      unit: 's',
    });

    httpRequestsTotal = meter.createCounter(`${prefix}_http_requests_total`, {
      description: 'Total HTTP requests',
    });

    // ─── MCP Tool Metrics ─────────────────────────────────────────────────
    mcpToolCalls = meter.createCounter(`${prefix}_mcp_tool_calls_total`, {
      description: 'Total MCP tool invocations',
    });

    mcpToolDuration = meter.createHistogram(`${prefix}_mcp_tool_duration_seconds`, {
      description: 'MCP tool execution duration in seconds',
      unit: 's',
    });

    mcpToolErrors = meter.createCounter(`${prefix}_mcp_tool_errors_total`, {
      description: 'Total MCP tool errors',
    });

    // ─── Merchant Metrics ─────────────────────────────────────────────────
    merchantRequests = meter.createCounter(`${prefix}_merchant_requests_total`, {
      description: 'Total requests per merchant',
    });

    merchantErrors = meter.createCounter(`${prefix}_merchant_errors_total`, {
      description: 'Total errors per merchant',
    });

    merchantApiCalls = meter.createCounter(`${prefix}_merchant_api_calls_total`, {
      description: 'Shopify API calls per merchant',
    });

    merchantRequestDuration = meter.createHistogram(`${prefix}_merchant_request_duration_seconds`, {
      description: 'Request duration per merchant',
      unit: 's',
    });

    // ─── Business Metrics ─────────────────────────────────────────────────
    checkoutCreated = meter.createCounter(`${prefix}_checkout_created_total`, {
      description: 'Checkouts created',
    });

    checkoutCompleted = meter.createCounter(`${prefix}_checkout_completed_total`, {
      description: 'Checkouts completed',
    });

    checkoutAbandoned = meter.createCounter(`${prefix}_checkout_abandoned_total`, {
      description: 'Checkouts abandoned',
    });

    checkoutRevenue = meter.createCounter(`${prefix}_checkout_revenue_total`, {
      description: 'Total revenue from completed checkouts',
      unit: 'USD',
    });

    checkoutItems = meter.createCounter(`${prefix}_checkout_items_total`, {
      description: 'Total items in completed checkouts',
    });

    aiRecommendations = meter.createCounter(`${prefix}_ai_recommendations_total`, {
      description: 'AI recommendations made',
    });

    // ─── Checkout Funnel Metrics ─────────────────────────────────────────
    checkoutFunnelViewed = meter.createCounter(`${prefix}_checkout_funnel`, {
      description: 'Checkout funnel events by step',
    });

    checkoutFunnelAddedToCart = meter.createCounter(`${prefix}_checkout_funnel_added_to_cart`, {
      description: 'Items added to cart',
    });

    checkoutFunnelInitiated = meter.createCounter(`${prefix}_checkout_funnel_initiated`, {
      description: 'Checkout initiated',
    });

    checkoutFunnelPaymentEntered = meter.createCounter(`${prefix}_checkout_funnel_payment_entered`, {
      description: 'Payment information entered',
    });

    checkoutFunnelPurchased = meter.createCounter(`${prefix}_checkout_funnel_purchased`, {
      description: 'Purchase completed',
    });

    // ─── Revenue Metrics ─────────────────────────────────────────────────
    revenueUsd = meter.createCounter(`${prefix}_revenue_usd`, {
      description: 'Total revenue in USD',
      unit: 'USD',
    });

    // ─── A/B Testing Metrics ─────────────────────────────────────────────
    abTestShown = meter.createCounter(`${prefix}_ab_test_shown_total`, {
      description: 'A/B test impressions by group',
    });

    abTestCarted = meter.createCounter(`${prefix}_ab_test_carted_total`, {
      description: 'A/B test cart additions by group',
    });

    abTestConverted = meter.createCounter(`${prefix}_ab_test_converted_total`, {
      description: 'A/B test conversions by group',
    });

    abTestRevenue = meter.createCounter(`${prefix}_ab_test_revenue_total`, {
      description: 'A/B test revenue by group',
      unit: 'USD',
    });

    // ─── Recommendation Feedback Loop Metrics ─────────────────────────
    recoShown = meter.createCounter(`${prefix}_reco_shown_total`, {
      description: 'Total recommendations shown',
    });

    recoClicked = meter.createCounter(`${prefix}_reco_clicked_total`, {
      description: 'Total recommendations clicked (for CTR)',
    });

    recoFeedbackScore = meter.createHistogram(`${prefix}_reco_feedback_score`, {
      description: 'Average feedback score of served recommendations',
    });

    recoDiversityInjected = meter.createCounter(`${prefix}_reco_diversity_injected_total`, {
      description: 'New products injected for diversity',
    });

    // ─── Infrastructure Gauges ────────────────────────────────────────────
    const redisGauge = meter.createObservableGauge(`${prefix}_redis_connection_status`, {
      description: 'Redis connection status (1=connected, 0=disconnected)',
    });
    redisGauge.addCallback((result) => {
      result.observe(redisConnectionStatus, { service_name: serviceName });
    });

    const postgresGauge = meter.createObservableGauge(`${prefix}_postgres_connection_status`, {
      description: 'PostgreSQL connection status (1=connected, 0=disconnected)',
    });
    postgresGauge.addCallback((result) => {
      result.observe(postgresConnectionStatus, { service_name: serviceName });
    });

    const circuitBreakerGauge = meter.createObservableGauge(`${prefix}_circuit_breaker_state`, {
      description: 'Circuit breaker state (0=closed, 1=open, 2=half-open)',
    });
    circuitBreakerGauge.addCallback((result) => {
      for (const [name, state] of Object.entries(circuitBreakerStates)) {
        result.observe(state, { service_name: serviceName, name });
      }
    });

    isInitialized = true;
    logger.info({ prefix, exportIntervalMs }, 'OpenTelemetry Metrics initialized');
  } catch (err) {
    logger.warn({
      error: String(err),
    }, 'OpenTelemetry Metrics packages not installed — running in no-op mode');
  }
}

// ─── Helper Functions ───────────────────────────────────────────────────────

function parseOtlpHeaders(): Record<string, string> {
  const headersStr = process.env.OTEL_EXPORTER_OTLP_HEADERS || '';
  const headers: Record<string, string> = {};

  if (headersStr) {
    // Format: "key1=value1,key2=value2" or "Authorization=Basic xxx"
    const pairs = headersStr.split(',');
    for (const pair of pairs) {
      const [key, ...valueParts] = pair.split('=');
      if (key && valueParts.length > 0) {
        headers[key.trim()] = valueParts.join('=').trim();
      }
    }
  }

  return headers;
}

// ─── Public API ─────────────────────────────────────────────────────────────

export const metrics = {
  /**
   * Record an HTTP request
   */
  recordHttpRequest(
    route: string,
    method: string,
    statusCode: number,
    durationMs: number,
    shopDomain?: string
  ): void {
    const attrs: Record<string, string | number> = {
      http_route: route,
      http_method: method,
      http_status_code: statusCode,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };
    if (shopDomain) attrs.shop_domain = shopDomain;

    httpRequestDuration.record(durationMs / 1000, attrs);
    httpRequestsTotal.add(1, attrs);
  },

  /**
   * Record an MCP tool call
   */
  recordMcpToolCall(
    toolName: string,
    durationMs: number,
    isError: boolean,
    errorType?: string
  ): void {
    const attrs: Record<string, string> = {
      tool_name: toolName,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };

    mcpToolCalls.add(1, attrs);
    mcpToolDuration.record(durationMs / 1000, attrs);

    if (isError) {
      mcpToolErrors.add(1, { ...attrs, error_type: errorType || 'unknown' });
    }
  },

  /**
   * Record a merchant request
   */
  recordMerchantRequest(
    shopDomain: string,
    durationMs: number,
    isError: boolean,
    errorType?: string
  ): void {
    const attrs: Record<string, string> = {
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };

    merchantRequests.add(1, attrs);
    merchantRequestDuration.record(durationMs / 1000, attrs);

    if (isError) {
      merchantErrors.add(1, { ...attrs, error_type: errorType || 'unknown' });
    }
  },

  /**
   * Record a Shopify API call
   */
  recordShopifyApiCall(shopDomain: string, endpoint: string): void {
    merchantApiCalls.add(1, {
      shop_domain: shopDomain,
      endpoint,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    });
  },

  /**
   * Record checkout creation
   */
  recordCheckoutCreated(shopDomain: string): void {
    checkoutCreated.add(1, {
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    });
  },

  /**
   * Record checkout completion
   */
  recordCheckoutCompleted(
    shopDomain: string,
    revenue: number,
    itemCount: number,
    attributionSource?: string
  ): void {
    const attrs: Record<string, string> = {
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };
    if (attributionSource) attrs.attribution_source = attributionSource;

    checkoutCompleted.add(1, attrs);
    checkoutRevenue.add(revenue, attrs);
    checkoutItems.add(itemCount, attrs);
  },

  /**
   * Record checkout abandonment
   */
  recordCheckoutAbandoned(shopDomain: string): void {
    checkoutAbandoned.add(1, {
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    });
  },

  /**
   * Record AI recommendation
   */
  recordAiRecommendation(recommendationType: string, shopDomain: string): void {
    aiRecommendations.add(1, {
      recommendation_type: recommendationType,
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    });
  },

  /**
   * Record A/B test impression (shown)
   */
  recordABTestShown(group: 'treatment' | 'control', shopDomain?: string): void {
    const attrs: Record<string, string> = {
      ab_group: group,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };
    if (shopDomain) attrs.shop_domain = shopDomain;
    abTestShown.add(1, attrs);
  },

  /**
   * Record A/B test cart addition
   */
  recordABTestCarted(group: 'treatment' | 'control', shopDomain?: string): void {
    const attrs: Record<string, string> = {
      ab_group: group,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };
    if (shopDomain) attrs.shop_domain = shopDomain;
    abTestCarted.add(1, attrs);
  },

  /**
   * Record A/B test conversion
   */
  recordABTestConverted(group: 'treatment' | 'control', revenue: number, shopDomain?: string): void {
    const attrs: Record<string, string> = {
      ab_group: group,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };
    if (shopDomain) attrs.shop_domain = shopDomain;
    abTestConverted.add(1, attrs);
    abTestRevenue.add(revenue, attrs);
  },

  /**
   * Record checkout funnel event
   */
  recordCheckoutFunnel(
    step: 'viewed' | 'added_to_cart' | 'initiated' | 'payment_entered' | 'purchased',
    shopDomain: string,
    value?: number
  ): void {
    const attrs: Record<string, string | number> = {
      step,
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };

    // Record to the unified funnel counter with step label
    checkoutFunnelViewed.add(1, attrs);

    // Also record to specific step counters for backward compatibility
    switch (step) {
      case 'added_to_cart':
        checkoutFunnelAddedToCart.add(1, attrs);
        break;
      case 'initiated':
        checkoutFunnelInitiated.add(1, attrs);
        break;
      case 'payment_entered':
        checkoutFunnelPaymentEntered.add(1, attrs);
        break;
      case 'purchased':
        checkoutFunnelPurchased.add(1, attrs);
        if (value !== undefined) {
          revenueUsd.add(value, attrs);
        }
        break;
    }
  },

  /**
   * Record revenue in USD
   */
  recordRevenueUsd(amount: number, shopDomain: string, source?: string): void {
    const attrs: Record<string, string> = {
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };
    if (source) attrs.source = source;
    revenueUsd.add(amount, attrs);
  },

  /**
   * Update Redis connection status
   */
  setRedisStatus(isConnected: boolean): void {
    redisConnectionStatus = isConnected ? 1 : 0;
  },

  /**
   * Update PostgreSQL connection status
   */
  setPostgresStatus(isConnected: boolean): void {
    postgresConnectionStatus = isConnected ? 1 : 0;
  },

  /**
   * Update circuit breaker state
   * @param name Circuit breaker name
   * @param state 0=closed, 1=open, 2=half-open
   */
  setCircuitBreakerState(name: string, state: 'closed' | 'open' | 'half-open'): void {
    const stateValue = state === 'closed' ? 0 : state === 'open' ? 1 : 2;
    circuitBreakerStates[name] = stateValue;
  },

  /**
   * Check if metrics are initialized
   */
  isEnabled(): boolean {
    return isInitialized;
  },

  /**
   * Record recommendation shown (for CTR calculation)
   */
  recordRecoShown(shopDomain: string, count: number = 1): void {
    recoShown.add(count, {
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    });
  },

  /**
   * Record recommendation click (for CTR calculation)
   */
  recordRecoClicked(shopDomain: string, productId?: string): void {
    const attrs: Record<string, string> = {
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    };
    if (productId) attrs.product_id = productId;
    recoClicked.add(1, attrs);
  },

  /**
   * Record average feedback score of served recommendations
   */
  recordRecoFeedbackScore(shopDomain: string, avgScore: number): void {
    recoFeedbackScore.record(avgScore, {
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    });
  },

  /**
   * Record diversity injection count
   */
  recordRecoDiversityInjected(shopDomain: string, count: number): void {
    recoDiversityInjected.add(count, {
      shop_domain: shopDomain,
      service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
    });
  },

  /**
   * Record CTR (click-through rate) as a gauge value
   * Call this periodically with the computed CTR
   */
  recordRecoCtr(shopDomain: string, ctr: number): void {
    // CTR is recorded as shown/clicked ratio
    // For observability, we log it - Grafana can compute CTR from counters
    if (ctr > 0) {
      recoFeedbackScore.record(ctr * 100, {
        shop_domain: shopDomain,
        metric_type: 'ctr_percent',
        service_name: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
      });
    }
  },
};

export default metrics;
