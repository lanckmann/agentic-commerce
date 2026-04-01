# PostHog Analytics Integration

> **Agentic Commerce Engine** — Product Analytics with PostHog

## Overview

This document describes the PostHog analytics integration for tracking user behavior, product usage, and business metrics. PostHog is an open-source product analytics platform that can be self-hosted for GDPR compliance.

## Installation

### 1. Install Dependencies

```bash
# Backend (Node.js)
npm install posthog-node

# Frontend (React)
cd frontend && npm install posthog-js
```

### 2. Configure Environment Variables

Add to your `.env` file:

```bash
# Backend
POSTHOG_API_KEY=phc_your_project_api_key
POSTHOG_HOST=https://eu.posthog.com  # or https://app.posthog.com for US
POSTHOG_ENABLED=true

# Frontend (Vite requires VITE_ prefix)
VITE_POSTHOG_API_KEY=phc_your_project_api_key
VITE_POSTHOG_HOST=https://eu.posthog.com
VITE_POSTHOG_ENABLED=true
```

### 3. Self-Hosting (Optional)

For GDPR compliance, you can self-host PostHog:
- Docker: https://posthog.com/docs/self-host/deploy/docker
- Kubernetes: https://posthog.com/docs/self-host/deploy/kubernetes

---

## GDPR Compliance

The integration includes built-in GDPR compliance features:

### Consent Management

```typescript
import { grantAnalyticsConsent, revokeAnalyticsConsent, hasAnalyticsConsent } from './lib/analytics';

// Check consent status
if (!hasAnalyticsConsent()) {
  // Show consent banner
}

// User grants consent
grantAnalyticsConsent();

// User revokes consent
revokeAnalyticsConsent();
```

### Privacy Features

- **Opt-out by default**: Tracking is disabled until consent is granted
- **Memory-only persistence**: Before consent, no cookies or localStorage are used
- **Data deletion**: `revokeConsent()` clears all stored identifiers
- **EU hosting**: Default configuration uses `eu.posthog.com`

---

## 15 Most Important Events to Track

### 1. `app_installed`
**When**: App installed via Shopify App Store  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `plan` | string | Initial plan (usually "free") |
| `referrer` | string | Installation source |
| `timestamp` | ISO 8601 | Event timestamp |

### 2. `onboarding_started`
**When**: Merchant clicks "Start Setup" in onboarding wizard  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `timestamp` | ISO 8601 | Event timestamp |

### 3. `onboarding_completed`
**When**: All onboarding steps completed successfully  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `duration_seconds` | number | Total time to complete |
| `steps_completed` | number | Number of steps (usually 3) |

### 4. `first_mcp_connection`
**When**: First AI agent connects via MCP protocol  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `agent_id` | string | AI agent identifier |
| `session_id` | string | MCP session ID |

### 5. `mcp_tool_called`
**When**: AI agent calls any MCP tool  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `tool_name` | string | Tool name (search_catalog, create_checkout, etc.) |
| `execution_time_ms` | number | Tool execution duration |
| `success` | boolean | Whether call succeeded |
| `session_id` | string | MCP session ID |
| `agent_id` | string | AI agent identifier |

### 6. `checkout_created`
**When**: AI agent creates a checkout session  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `checkout_id` | string | Shopify cart/checkout ID |
| `line_items_count` | number | Number of items |
| `total` | number | Cart total value |
| `currency` | string | Currency code (USD, EUR, etc.) |

### 7. `checkout_completed`
**When**: Checkout successfully completed with payment  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `checkout_id` | string | Shopify cart/checkout ID |
| `order_id` | string | Resulting order ID |
| `total` | number | Order total |
| `currency` | string | Currency code |

### 8. `first_ai_order`
**When**: Merchant receives their first AI-attributed order  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `order_id` | string | Shopify order ID |
| `order_total` | number | Order value |
| `currency` | string | Currency code |

### 9. `ai_attribution_recorded`
**When**: An order is attributed to AI agent  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `order_id` | string | Shopify order ID |
| `order_total` | number | Order value |
| `currency` | string | Currency code |
| `attribution_source` | string | "mcp", "utm", "session" |

### 10. `plan_upgraded`
**When**: Merchant upgrades to a higher plan  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `from_plan` | string | Previous plan slug |
| `to_plan` | string | New plan slug |
| `plan_price` | number | New monthly price |

### 11. `plan_downgraded`
**When**: Merchant downgrades to a lower plan  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `from_plan` | string | Previous plan slug |
| `to_plan` | string | New plan slug |
| `plan_price` | number | New monthly price |

### 12. `feature_used`
**When**: Merchant uses a specific feature  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `feature_name` | string | Feature identifier |
| `page_name` | string | Page where feature was used |

### 13. `page_viewed`
**When**: Merchant views a dashboard page  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `page_name` | string | Page name |
| `page_path` | string | URL path |
| `referrer` | string | Previous page |

### 14. `mcp_session_started`
**When**: New MCP SSE connection established  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `session_id` | string | MCP session ID |
| `agent_id` | string | AI agent identifier |

### 15. `webhook_processed`
**When**: Shopify webhook processed successfully  
**Properties**:
| Property | Type | Description |
|----------|------|-------------|
| `shop_domain` | string | Merchant's Shopify domain |
| `webhook_topic` | string | Webhook topic (orders/create, etc.) |
| `processing_time_ms` | number | Processing duration |

---

## Usage Examples

### Frontend (React)

```typescript
import { useAnalytics, AnalyticsEvents } from './lib/analytics';

function OnboardingPage() {
  const { track } = useAnalytics();

  const handleStart = () => {
    AnalyticsEvents.onboardingStarted('my-store.myshopify.com');
    // ... start onboarding
  };

  return <Button onClick={handleStart}>Start Setup</Button>;
}
```

### Backend (Node.js)

```typescript
import { ServerAnalyticsEvents, trackServerEvent } from './lib/analytics';

// Using predefined event
ServerAnalyticsEvents.mcpToolCalled(
  'my-store.myshopify.com',
  'search_catalog',
  150, // execution time ms
  true, // success
  'session_123',
  'claude-agent'
);

// Using generic tracker
trackServerEvent('custom_event', 'my-store.myshopify.com', {
  custom_property: 'value',
});
```

---

## Key Metrics & Funnels

### Activation Funnel
1. `app_installed` → Installed
2. `onboarding_started` → Started setup
3. `onboarding_completed` → Completed setup
4. `first_mcp_connection` → Connected AI agent
5. `first_ai_order` → Received first AI order

### Revenue Attribution
- Track `checkout_created` → `checkout_completed` conversion
- Measure AI-attributed revenue via `ai_attribution_recorded`
- Monitor plan upgrades/downgrades

### Engagement Metrics
- Daily/Weekly Active Users via `page_viewed`
- Feature adoption via `feature_used`
- MCP usage via `mcp_tool_called`

---

## PostHog Dashboard Recommendations

### Essential Dashboards

1. **Activation Dashboard**
   - Onboarding completion rate
   - Time to first MCP connection
   - Time to first AI order

2. **Revenue Dashboard**
   - AI-attributed GMV
   - Checkout conversion rate
   - Revenue by plan tier

3. **Engagement Dashboard**
   - DAU/WAU/MAU
   - Feature usage heatmap
   - MCP tool popularity

4. **Retention Dashboard**
   - Weekly cohort retention
   - Churn by plan
   - Feature stickiness

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        PostHog Cloud/Self-Hosted                │
│                      (eu.posthog.com or self-hosted)            │
└─────────────────────────────────────────────────────────────────┘
                              ▲
                              │ HTTPS
          ┌───────────────────┴───────────────────┐
          │                                       │
┌─────────────────────┐               ┌─────────────────────┐
│   Frontend (React)  │               │  Backend (Node.js)  │
│                     │               │                     │
│  posthog-js SDK     │               │  posthog-node SDK   │
│                     │               │                     │
│  Events:            │               │  Events:            │
│  - page_viewed      │               │  - mcp_tool_called  │
│  - onboarding_*     │               │  - checkout_*       │
│  - plan_*           │               │  - ai_attribution_* │
│  - feature_used     │               │  - webhook_*        │
└─────────────────────┘               └─────────────────────┘
```

---

## Troubleshooting

### Events not appearing in PostHog

1. Check `POSTHOG_ENABLED=true`
2. Verify API key is correct
3. Check browser console for errors
4. Ensure consent has been granted (GDPR)

### High event volume

1. Reduce sampling rate in PostHog project settings
2. Disable `autocapture` (already disabled by default)
3. Batch events with `flushInterval` setting

### Self-hosted issues

1. Verify PostHog instance is accessible
2. Check `POSTHOG_HOST` URL is correct
3. Ensure TLS certificates are valid
