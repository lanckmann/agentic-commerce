# API Documentation

Complete API reference for the Agentic Commerce Engine, including MCP Tools, REST endpoints, and OAuth flows.

## Table of Contents

- [Overview](#overview)
- [Authentication](#authentication)
- [MCP Tools](#mcp-tools)
- [REST API Endpoints](#rest-api-endpoints)
- [OAuth 2.0 Endpoints](#oauth-20-endpoints)
- [Rate Limiting](#rate-limiting)
- [Error Handling](#error-handling)
- [Examples](#examples)

## Overview

The Agentic Commerce Engine provides:

1. **10 MCP Tools** for commerce operations (tool use protocol)
2. **REST API** for merchant and admin operations
3. **OAuth 2.0** authorization with PKCE
4. **Webhook Management** for event processing

**Base URL**: `http://localhost:3000` (development) or `https://api.your-org.com` (production)

**API Version**: 1.0.0

## Authentication

### Merchant Authentication

Merchants authenticate using OAuth 2.0 tokens.

```bash
Authorization: Bearer {access_token}
```

**Obtained via**: OAuth 2.0 authorization code flow

### Admin Authentication

Admins authenticate using OAuth 2.0 tokens with admin scope.

```bash
Authorization: Bearer {access_token}
```

**Required scope**: `admin`

### API Key Authentication

Some endpoints support API key authentication:

```bash
Authorization: Bearer {api_key}
X-API-Key: {api_key}
```

**Token Expiration**:
- Access tokens: 1 hour
- Refresh tokens: 30 days
- API keys: No expiration (can be revoked)

## MCP Tools

The MCP Server exposes 10 core tools for commerce operations.

### 1. search_products

Search for products by text or semantic query.

**Parameters**:
```typescript
{
  query: string;           // Search query (required)
  limit?: number;          // Results limit (default: 10, max: 100)
  offset?: number;         // Results offset (default: 0)
  filters?: {
    minPrice?: number;
    maxPrice?: number;
    tags?: string[];
    status?: 'active' | 'archived';
  };
}
```

**Response**:
```typescript
{
  products: Array<{
    id: string;
    title: string;
    description: string;
    price: number;
    image: string;
    tags: string[];
  }>;
  total: number;
  hasMore: boolean;
}
```

**Example**:
```bash
POST /mcp/search_products
Content-Type: application/json

{
  "query": "winter jacket",
  "limit": 20,
  "filters": {
    "minPrice": 50,
    "maxPrice": 200,
    "tags": ["outerwear"]
  }
}
```

### 2. get_product

Retrieve detailed information about a specific product.

**Parameters**:
```typescript
{
  productId: string;  // Product ID (required)
}
```

**Response**:
```typescript
{
  id: string;
  title: string;
  description: string;
  longDescription: string;
  price: number;
  compareAtPrice?: number;
  currency: string;
  images: string[];
  variants: Array<{
    id: string;
    title: string;
    price: number;
    sku: string;
    inventory: number;
  }>;
  tags: string[];
  vendor: string;
  createdAt: string;
  updatedAt: string;
}
```

### 3. create_cart

Initialize a new shopping cart.

**Parameters**:
```typescript
{
  customerId?: string;    // Customer ID (optional)
  lineItems: Array<{
    productId: string;
    variantId: string;
    quantity: number;
  }>;
}
```

**Response**:
```typescript
{
  cartId: string;
  lineItems: Array<{
    productId: string;
    variantId: string;
    quantity: number;
    price: number;
    subtotal: number;
  }>;
  subtotal: number;
  tax: number;
  shipping: number;
  total: number;
  expiresAt: string;
}
```

### 4. complete_checkout

Process a cart to completion.

**Parameters**:
```typescript
{
  cartId: string;
  email: string;
  shippingAddress: {
    firstName: string;
    lastName: string;
    address1: string;
    address2?: string;
    city: string;
    province: string;
    postalCode: string;
    country: string;
  };
  billingAddress?: {
    // Same structure as shippingAddress
  };
  paymentMethod: {
    type: 'card' | 'wallet';
    token: string;
  };
  couponCode?: string;
}
```

**Response**:
```typescript
{
  orderId: string;
  orderNumber: string;
  status: 'pending' | 'paid' | 'failed';
  total: number;
  createdAt: string;
  confirmationUrl: string;
}
```

### 5. write_metafields

Write custom metadata to products.

**Parameters**:
```typescript
{
  productId: string;
  metafields: Array<{
    namespace: string;      // e.g., "custom"
    key: string;            // e.g., "recommendation_reason"
    value: string | number | boolean | object;
    type: 'string' | 'integer' | 'json';
  }>;
}
```

**Response**:
```typescript
{
  productId: string;
  metafields: Array<{
    id: string;
    namespace: string;
    key: string;
    value: any;
    updatedAt: string;
  }>;
}
```

### 6. get_shipping_policy

Retrieve shipping rates and policies.

**Parameters**:
```typescript
{
  origin?: string;              // Postal code (optional)
  destination: string;          // Destination postal code (required)
  weight?: number;              // Weight in kg (optional)
  shippingLines?: Array<{
    title: string;
    code: string;
  }>;
}
```

**Response**:
```typescript
{
  rates: Array<{
    title: string;
    price: number;
    currency: string;
    estimatedDeliveryDays: {
      min: number;
      max: number;
    };
  }>;
  policy: {
    freeShippingThreshold?: number;
    returnsAccepted: boolean;
    returnsDays: number;
  };
}
```

### 7. get_return_policy

Access return and refund policies.

**Parameters**:
```typescript
{
  productId?: string;   // Product ID (optional, for product-specific policy)
}
```

**Response**:
```typescript
{
  policy: {
    returnsAccepted: boolean;
    returnsDays: number;
    refundType: 'full' | 'partial' | 'store_credit';
    conditionRequired: 'unopened' | 'unused' | 'any';
    shippingCost: 'free' | 'customer' | 'seller';
  };
  instructions: string;
  contactEmail: string;
}
```

### 8. search_by_intent

Discover products based on customer intent.

**Parameters**:
```typescript
{
  intent: string;       // Customer intent (e.g., "gift for teenager")
  budget?: {
    min: number;
    max: number;
  };
  occasion?: string;    // e.g., "birthday", "holiday"
  recipient?: string;   // e.g., "friend", "spouse"
}
```

**Response**:
```typescript
{
  products: Array<{
    id: string;
    title: string;
    price: number;
    matchScore: number;  // 0-100
    reason: string;      // Why it matches the intent
  }>;
  recommendations: string[];
}
```

### 9. get_product_facts

Extract structured facts from product information.

**Parameters**:
```typescript
{
  productId: string;
}
```

**Response**:
```typescript
{
  productId: string;
  facts: {
    material?: string[];
    dimensions?: {
      height: string;
      width: string;
      depth: string;
      weight: string;
    };
    colors?: string[];
    sizes?: string[];
    careInstructions?: string[];
    certifications?: string[];
    warranty?: string;
    origin?: string;
  };
}
```

### 10. get_order_status

Track order fulfillment status.

**Parameters**:
```typescript
{
  orderId: string;
}
```

**Response**:
```typescript
{
  orderId: string;
  orderNumber: string;
  status: 'pending' | 'processing' | 'shipped' | 'delivered' | 'canceled' | 'refunded';
  items: Array<{
    productId: string;
    quantity: number;
    status: string;
  }>;
  tracking: {
    carrier: string;
    trackingNumber: string;
    estimatedDelivery?: string;
  };
  timeline: Array<{
    status: string;
    timestamp: string;
    message: string;
  }>;
}
```

## REST API Endpoints

### Merchant Endpoints

All merchant endpoints require `Authorization: Bearer {access_token}` header.

#### GET /api/merchant/dashboard-stats

Retrieve real-time dashboard statistics.

**Query Parameters**:
- `period`: 'day' | 'week' | 'month' (default: 'week')
- `startDate`: ISO 8601 date (optional)
- `endDate`: ISO 8601 date (optional)

**Response**:
```json
{
  "totalRevenue": 15234.50,
  "totalOrders": 342,
  "conversionRate": 3.2,
  "avgOrderValue": 44.56,
  "topProducts": [
    {
      "productId": "prod_123",
      "title": "Product Title",
      "sales": 45,
      "revenue": 2250.00
    }
  ],
  "period": "week",
  "generatedAt": "2026-03-28T10:30:00Z"
}
```

#### GET /api/merchant/analytics

Retrieve detailed analytics.

**Query Parameters**:
- `metric`: 'revenue' | 'orders' | 'traffic' | 'conversion'
- `period`: 'day' | 'week' | 'month' | 'year'
- `startDate`: ISO 8601 date
- `endDate`: ISO 8601 date

**Response**:
```json
{
  "metric": "revenue",
  "period": "month",
  "data": [
    {
      "date": "2026-03-01",
      "value": 450.25,
      "trend": 5.2
    }
  ],
  "summary": {
    "total": 12345.67,
    "average": 398.25,
    "highest": 523.40,
    "lowest": 250.15
  }
}
```

#### GET /api/merchant/loyalty

Retrieve loyalty program data.

**Response**:
```json
{
  "program": {
    "name": "Rewards Program",
    "status": "active",
    "pointsPerDollar": 1,
    "tiers": [
      {
        "name": "Silver",
        "minPoints": 0,
        "benefits": ["Free shipping", "10% discount"]
      }
    ]
  },
  "customers": {
    "total": 1250,
    "active": 890,
    "totalPoints": 45000
  }
}
```

#### POST /api/merchant/loyalty/config

Configure loyalty program settings.

**Request Body**:
```json
{
  "name": "VIP Rewards",
  "pointsPerDollar": 1.5,
  "tiers": [
    {
      "name": "Gold",
      "minPoints": 500,
      "benefits": ["Free shipping", "15% discount", "Early access"]
    }
  ],
  "expirationDays": 365
}
```

**Response**:
```json
{
  "id": "loyalty_123",
  "programName": "VIP Rewards",
  "status": "active",
  "updatedAt": "2026-03-28T10:30:00Z"
}
```

#### GET /api/merchant/api-keys

List API keys.

**Response**:
```json
{
  "keys": [
    {
      "id": "key_123",
      "name": "Production API Key",
      "prefix": "sk_live_****",
      "scopes": ["products:read", "orders:read"],
      "createdAt": "2026-01-15T00:00:00Z",
      "lastUsed": "2026-03-28T09:45:00Z"
    }
  ]
}
```

#### POST /api/merchant/api-keys

Create a new API key.

**Request Body**:
```json
{
  "name": "Mobile App Key",
  "scopes": ["products:read", "cart:write", "orders:read"],
  "expiresIn": 7776000
}
```

**Response**:
```json
{
  "id": "key_456",
  "key": "sk_live_abc123def456",
  "name": "Mobile App Key",
  "scopes": ["products:read", "cart:write", "orders:read"],
  "createdAt": "2026-03-28T10:30:00Z",
  "expiresAt": "2026-04-27T10:30:00Z"
}
```

**Note**: The `key` is only displayed once at creation. Store it securely.

#### DELETE /api/merchant/api-keys/:id

Revoke an API key.

**Response**:
```json
{
  "success": true,
  "message": "API key revoked"
}
```

### Admin Endpoints

All admin endpoints require `Authorization: Bearer {access_token}` with `admin` scope.

#### GET /api/admin/health

System health check.

**Response**:
```json
{
  "status": "healthy",
  "components": {
    "redis": "connected",
    "database": "connected",
    "shopify": "connected"
  },
  "uptime": 86400,
  "timestamp": "2026-03-28T10:30:00Z"
}
```

#### GET /api/admin/audit-logs

Retrieve audit logs.

**Query Parameters**:
- `limit`: number (default: 50, max: 500)
- `offset`: number (default: 0)
- `action`: string (optional, e.g., "api_key_created")
- `userId`: string (optional)
- `startDate`: ISO 8601 date (optional)
- `endDate`: ISO 8601 date (optional)

**Response**:
```json
{
  "logs": [
    {
      "id": "log_123",
      "timestamp": "2026-03-28T10:30:00Z",
      "userId": "user_456",
      "action": "api_key_created",
      "resource": "api_key_123",
      "changes": {
        "name": "New API Key",
        "scopes": ["products:read"]
      },
      "ipAddress": "192.168.1.1",
      "userAgent": "Mozilla/5.0..."
    }
  ],
  "total": 1523,
  "hasMore": true
}
```

#### GET /api/admin/webhooks

List configured webhooks.

**Response**:
```json
{
  "webhooks": [
    {
      "id": "hook_123",
      "url": "https://your-app.com/webhooks/orders",
      "events": ["orders/created", "orders/updated"],
      "status": "active",
      "createdAt": "2026-03-15T00:00:00Z",
      "lastTrigger": "2026-03-28T10:25:00Z",
      "deliveryCount": 342,
      "failureCount": 2
    }
  ]
}
```

#### GET /api/admin/rate-limits

Retrieve rate limit statistics.

**Query Parameters**:
- `period`: 'hour' | 'day' (default: 'hour')

**Response**:
```json
{
  "period": "hour",
  "limits": [
    {
      "endpoint": "GET /api/merchant/dashboard-stats",
      "limit": 1000,
      "remaining": 847,
      "reset": "2026-03-28T11:00:00Z"
    }
  ],
  "topConsumers": [
    {
      "clientId": "client_123",
      "requests": 876,
      "percentOfLimit": 87.6
    }
  ]
}
```

#### GET /api/admin/scheduler

View scheduled tasks.

**Response**:
```json
{
  "tasks": [
    {
      "id": "task_123",
      "name": "Daily digest email",
      "schedule": "0 9 * * *",
      "status": "active",
      "lastRun": "2026-03-28T09:00:00Z",
      "nextRun": "2026-03-29T09:00:00Z",
      "successCount": 45,
      "failureCount": 1
    }
  ]
}
```

#### POST /api/admin/exports

Initiate data export.

**Request Body**:
```json
{
  "dataType": "orders",
  "format": "csv",
  "filters": {
    "startDate": "2026-03-01",
    "endDate": "2026-03-28"
  }
}
```

**Response**:
```json
{
  "exportId": "export_123",
  "status": "processing",
  "dataType": "orders",
  "format": "csv",
  "estimatedSize": "15.2MB",
  "estimatedTime": "5 minutes",
  "createdAt": "2026-03-28T10:30:00Z"
}
```

#### GET /api/admin/exports/:id/download

Download export file.

**Response**: File download (CSV, JSON, or Excel)

## OAuth 2.0 Endpoints

### GET /oauth/authorize

Initiate the authorization code flow.

**Query Parameters**:
- `client_id`: string (required)
- `redirect_uri`: string (required)
- `response_type`: 'code' (required)
- `scope`: string (space-separated, e.g., "products:read orders:read")
- `state`: string (required, recommended)
- `code_challenge`: string (required for PKCE)
- `code_challenge_method`: 'S256' (required for PKCE)

**Response**: Redirects to login form

### POST /oauth/token

Exchange authorization code for access token.

**Request Body**:
```json
{
  "grant_type": "authorization_code",
  "code": "auth_code_xyz",
  "client_id": "your_client_id",
  "client_secret": "your_client_secret",
  "redirect_uri": "https://your-app.com/callback",
  "code_verifier": "pkce_verifier"
}
```

**Response**:
```json
{
  "access_token": "eyJhbGc...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "refresh_token_xyz",
  "scope": "products:read orders:read"
}
```

### POST /oauth/token (Refresh)

Refresh an expired access token.

**Request Body**:
```json
{
  "grant_type": "refresh_token",
  "refresh_token": "refresh_token_xyz",
  "client_id": "your_client_id",
  "client_secret": "your_client_secret"
}
```

**Response**: Same as authorization code token response

### GET /oauth/userinfo

Get current user information.

**Headers**:
```
Authorization: Bearer {access_token}
```

**Response**:
```json
{
  "id": "user_123",
  "email": "merchant@example.com",
  "name": "John Merchant",
  "shop": "example-shop",
  "scopes": ["products:read", "orders:read"],
  "role": "merchant"
}
```

## Rate Limiting

Rate limits are enforced per endpoint and per client.

### Standard Limits

| Endpoint Type | Limit | Window |
|---------------|-------|--------|
| Public | 100 requests | 15 minutes |
| Authenticated | 1000 requests | 15 minutes |
| Admin | 500 requests | 15 minutes |
| MCP Tools | 2000 requests | 15 minutes |

### Headers

All responses include rate limit headers:

```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 847
X-RateLimit-Reset: 1711610400
```

`X-RateLimit-Reset` is a Unix timestamp of when the limit resets.

### Rate Limit Exceeded

When rate limit is exceeded, the API returns:

```json
HTTP/429 Too Many Requests

{
  "error": "rate_limit_exceeded",
  "message": "Rate limit exceeded: 1000 requests per 15 minutes",
  "retryAfter": 45
}
```

**Retry-After** header indicates seconds to wait before retrying.

## Error Handling

### Standard Error Response

All errors follow this format:

```json
{
  "error": "error_code",
  "message": "Human-readable error message",
  "code": 400,
  "details": {
    "field": "email",
    "reason": "Invalid format"
  }
}
```

### Common Error Codes

| HTTP Code | Error Code | Description |
|-----------|-----------|-------------|
| 400 | `validation_error` | Invalid input parameters |
| 401 | `unauthorized` | Missing or invalid authentication |
| 403 | `forbidden` | Insufficient permissions |
| 404 | `not_found` | Resource not found |
| 409 | `conflict` | Resource already exists |
| 429 | `rate_limit_exceeded` | Rate limit exceeded |
| 500 | `internal_error` | Server error |
| 503 | `service_unavailable` | Service temporarily unavailable |

### Validation Errors

When input validation fails:

```json
{
  "error": "validation_error",
  "message": "Request validation failed",
  "details": [
    {
      "field": "email",
      "message": "Invalid email format",
      "code": "invalid_format"
    },
    {
      "field": "price",
      "message": "Must be greater than 0",
      "code": "range_error"
    }
  ]
}
```

## Examples

### Search Products Example

```bash
curl -X POST http://localhost:3000/mcp/search_products \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_access_token" \
  -d '{
    "query": "nike running shoes",
    "limit": 20,
    "filters": {
      "minPrice": 80,
      "maxPrice": 200
    }
  }'
```

### Create Cart Example

```bash
curl -X POST http://localhost:3000/mcp/create_cart \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_access_token" \
  -d '{
    "customerId": "cust_123",
    "lineItems": [
      {
        "productId": "prod_456",
        "variantId": "var_789",
        "quantity": 2
      }
    ]
  }'
```

### Complete Checkout Example

```bash
curl -X POST http://localhost:3000/mcp/complete_checkout \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_access_token" \
  -d '{
    "cartId": "cart_123",
    "email": "customer@example.com",
    "shippingAddress": {
      "firstName": "John",
      "lastName": "Doe",
      "address1": "123 Main St",
      "city": "New York",
      "province": "NY",
      "postalCode": "10001",
      "country": "US"
    },
    "paymentMethod": {
      "type": "card",
      "token": "payment_token_xyz"
    }
  }'
```

### OAuth 2.0 Flow Example

**Step 1: Initiate authorization**

```bash
https://api.your-org.com/oauth/authorize?
  client_id=your_client_id&
  redirect_uri=https://your-app.com/callback&
  response_type=code&
  scope=products:read+orders:read&
  state=random_state_123&
  code_challenge=E9Mrozoa2owUednMCNLtWuMVmlazjI72K9SfKaAlzFI&
  code_challenge_method=S256
```

**Step 2: User authorizes and is redirected**

```
https://your-app.com/callback?
  code=auth_code_xyz&
  state=random_state_123
```

**Step 3: Exchange code for token**

```bash
curl -X POST https://api.your-org.com/oauth/token \
  -H "Content-Type: application/json" \
  -d '{
    "grant_type": "authorization_code",
    "code": "auth_code_xyz",
    "client_id": "your_client_id",
    "client_secret": "your_client_secret",
    "redirect_uri": "https://your-app.com/callback",
    "code_verifier": "a48c65b9c36c6e3cf97a38a3e181cc1c0e2bdce4e4f3e0f3"
  }'
```

---

**Last Updated**: 2026-03-28
**Version**: 1.0.0
