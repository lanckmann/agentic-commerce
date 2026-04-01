# CSRF Protection Implementation

This document describes the CSRF (Cross-Site Request Forgery) protection implemented in the Agentic Commerce Engine using the **double-submit cookie pattern**.

## Overview

The double-submit cookie pattern is ideal for SPAs (Single Page Applications) because:
- No server-side session storage required
- Works seamlessly with React frontends
- Compatible with stateless API architectures

## How It Works

1. **Cookie Generation**: On any request, if the `__csrf` cookie doesn't exist, the middleware generates a cryptographically secure token and sets it as a cookie
2. **Token Submission**: For state-changing requests (POST, PUT, DELETE, PATCH), the frontend reads the `__csrf` cookie and sends it in the `X-CSRF-Token` header
3. **Validation**: The middleware compares the cookie value with the header value using timing-safe comparison

## Cookie Configuration

| Property | Value | Reason |
|----------|-------|--------|
| `HttpOnly` | `false` | Frontend JS must read the cookie to send in header |
| `SameSite` | `Strict` | Prevents cross-site request sending |
| `Secure` | `true` (prod) / `false` (dev) | HTTPS only in production |
| `Path` | `/` | Available for all routes |
| `MaxAge` | 24 hours | Token refresh cycle |

## Protected Routes (CSRF Required)

All POST, PUT, DELETE, and PATCH requests to the following endpoints require CSRF token validation:

### Dashboard & Analytics
- `POST /api/notifications/mark-read`
- `POST /api/notifications/mark-all-read`

### Loyalty
- `PUT /api/loyalty/config`

### Developer API Keys
- `POST /api/developer/keys` - Create API key
- `DELETE /api/developer/keys/:id` - Revoke API key

### Exports
- `POST /api/exports` - Create export

### Rate Limiting
- `POST /api/rate-limit/flush`

### Admin Routes
- All POST/PUT/DELETE operations under `/api/admin/*`

### Login/Auth Routes
- `POST /api/login`
- `POST /api/logout`

## Excluded Routes (No CSRF Required)

These routes use alternative authentication mechanisms and are excluded from CSRF protection:

### Webhooks (`/api/webhooks/*`)
**Reason**: Shopify webhooks use HMAC signature verification
- `/api/webhooks` - Shopify webhook receiver
- `/api/webhooks/billing` - Billing webhook handler
- All other `/api/webhooks/*` endpoints

### MCP Protocol (`/mcp/*`)
**Reason**: MCP uses API key authentication via X-API-Key header
- `/mcp/sse` - Server-Sent Events endpoint
- `/mcp/message` - Message transport endpoint

### A2A Protocol (`/a2a/*`)
**Reason**: Agent-to-Agent uses bearer token or API key authentication
- `/a2a/inbox` - Incoming message handler
- `/a2a/capabilities` - Capability discovery

## Frontend Integration

The `apiClient.ts` automatically handles CSRF token submission:

```typescript
// Automatic CSRF token injection for state-changing requests
this.onRequest((url, options) => {
  const method = options.method?.toUpperCase() ?? 'GET';
  const stateChangingMethods = ['POST', 'PUT', 'DELETE', 'PATCH'];
  
  if (stateChangingMethods.includes(method)) {
    const csrfToken = getCsrfToken(); // Reads __csrf cookie
    if (csrfToken) {
      options.headers['X-CSRF-Token'] = csrfToken;
    }
  }
  return options;
});
```

## Error Responses

### 403 - CSRF Token Missing
```json
{
  "error": "CSRF token missing",
  "code": "CSRF_TOKEN_MISSING",
  "message": "Request must include X-CSRF-Token header"
}
```

### 403 - CSRF Token Invalid
```json
{
  "error": "CSRF token invalid",
  "code": "CSRF_TOKEN_INVALID",
  "message": "X-CSRF-Token header does not match cookie"
}
```

## Security Considerations

1. **Timing-Safe Comparison**: Token comparison uses `crypto.timingSafeEqual()` to prevent timing attacks
2. **Strong Entropy**: Tokens are 32 bytes (256 bits) of cryptographic randomness
3. **SameSite Cookie**: Prevents cross-origin cookie submission
4. **No Session Storage**: No server-side state required

## Testing

Run CSRF middleware tests:
```bash
npm run test:unit -- src/middleware/__tests__/csrf.test.ts
```

## Files

| File | Description |
|------|-------------|
| `src/middleware/csrf.ts` | CSRF middleware implementation |
| `src/middleware/__tests__/csrf.test.ts` | Unit tests |
| `frontend/src/apiClient.ts` | Frontend CSRF token handling |
| `src/app.ts` | Middleware registration |
