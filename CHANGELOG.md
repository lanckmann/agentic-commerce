# Changelog

All notable changes to the Agentic Commerce Engine will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-03-28

### Added
- **MCP Server** with 10 core tools for commerce operations:
  - `search_products` — Full-text and semantic product search
  - `get_product` — Retrieve detailed product information
  - `create_cart` — Initialize customer shopping carts
  - `complete_checkout` — Process purchase transactions
  - `write_metafields` — Manage custom product metadata
  - `get_shipping_policy` — Retrieve shipping information and rates
  - `get_return_policy` — Access return and refund policies
  - `search_by_intent` — Intent-driven product discovery
  - `get_product_facts` — Extract structured product facts
  - `get_order_status` — Track order fulfillment status

- **Shopify Admin GraphQL Integration**:
  - Automatic schema ingestion with pagination support
  - Rate limiting compliance (2 requests per second)
  - Webhook event processing for orders, products, and app events
  - Support for custom app installations

- **AI Semantic Engine**:
  - Anthropic Claude integration for product enrichment
  - Natural language query interpretation
  - Product metadata enhancement and vectorization
  - Context-aware recommendations

- **OAuth 2.0 Authorization**:
  - PKCE (Proof Key for Code Exchange) for enhanced security
  - Merchant and admin authentication flows
  - Token refresh and revocation support
  - Session management with configurable TTL

- **Agent-to-Agent (A2A) Messaging Protocol**:
  - Inter-agent communication framework
  - Message routing and queuing
  - Async task delegation
  - Response correlation and tracking

- **Caching Layer**:
  - Redis-backed distributed cache
  - Configurable TTL per entity type
  - Cache invalidation on webhook events
  - Improved API response times

- **Frontend Dashboard** (13 pages):
  - Dashboard with real-time stats and key metrics
  - Analytics with customizable date ranges and charts
  - Loyalty program configuration and management
  - API Keys management (create, view, revoke)
  - Template builder for dynamic product pages
  - A2A messaging console
  - Billing and subscription management
  - System health monitoring
  - Audit logging and trail visibility
  - Task scheduler for automation
  - Webhook management and testing
  - Rate limit monitoring and analytics
  - Data export functionality

- **Frontend Components**:
  - Error boundary with retry logic
  - Responsive design for all screen sizes
  - Real-time data refresh capabilities
  - Dark mode support

- **i18n Internationalization**:
  - Full support for French (FR) and English (EN)
  - Dynamic language switching
  - Translation management system

- **Development Tools**:
  - ESLint for code quality
  - Prettier for code formatting
  - Husky pre-commit hooks
  - npm scripts for build, test, and lint

- **Data Validation**:
  - Zod schema validation on all API inputs
  - Runtime type safety
  - Detailed error messages

- **Security Headers**:
  - Helmet.js integration for HTTP security headers
  - CORS configuration for API access control

### Security
- **Authentication & Authorization**:
  - OAuth 2.0 with PKCE for secure authorization code flow
  - Auth middleware protecting merchant and admin routes
  - Role-based access control (RBAC)

- **API Security**:
  - HMAC webhook signature verification
  - Rate limiting middleware (configurable per route)
  - Input validation with Zod schemas
  - Helmet security headers (CSP, X-Frame-Options, X-Content-Type-Options, etc.)
  - CORS whitelist configuration

- **Data Protection**:
  - Redis-backed idempotency tokens for payment operations
  - Encrypted token storage
  - Secure session management
  - No sensitive data in logs

- **Infrastructure**:
  - Environment-based configuration
  - Secret management via environment variables
  - API key rotation support

### Performance
- Response time optimized with Redis caching
- GraphQL query optimization for Shopify API calls
- Pagination support for large datasets
- Lazy loading of dashboard components

## [Unreleased]

- Planned features and improvements to be documented here

---

## How to Use This Changelog

- **Added** for new features.
- **Changed** for changes in existing functionality.
- **Deprecated** for soon-to-be removed features.
- **Removed** for now removed features.
- **Fixed** for any bug fixes.
- **Security** in case of vulnerabilities.
