# Cloudflare WAF Configuration Guide

## Overview

This document provides the recommended Cloudflare Web Application Firewall (WAF) configuration for the Agentic Commerce Engine. The WAF acts as the primary security layer, complementing the application-level protections (CORS, CSP, injection detection).

## Prerequisites

- Cloudflare Pro plan or higher (required for WAF rules)
- Domain proxied through Cloudflare (orange cloud enabled)
- SSL/TLS set to "Full (strict)" mode

---

## 1. OWASP Core Rule Set (CRS)

### Enable Managed Rules

Navigate to **Security > WAF > Managed rules** and enable:

```
✅ Cloudflare OWASP Core Ruleset
✅ Cloudflare Managed Ruleset
✅ Cloudflare Leaked Credentials Detection
```

### OWASP Paranoia Level Configuration

| Route Pattern | Paranoia Level | Rationale |
|---------------|----------------|-----------|
| `/api/dashboard/*` | PL2 (Medium) | User-facing, strict validation |
| `/api/admin/*` | PL3 (High) | Admin operations, maximum protection |
| `/mcp/*` | PL1 (Low) | Server-to-server, may contain complex payloads |
| `/a2a/*` | PL1 (Low) | Agent-to-agent, structured JSON |
| `/feeds/*` | PL1 (Low) | Read-only product feeds |

### Custom Rule Overrides

Create exceptions for legitimate MCP/A2A payloads:

```json
{
  "description": "Allow complex JSON in MCP endpoints",
  "expression": "(http.request.uri.path matches \"^/mcp/.*\" or http.request.uri.path matches \"^/a2a/.*\") and cf.waf.score < 50",
  "action": "skip",
  "action_parameters": {
    "ruleset": "owasp"
  }
}
```

---

## 2. Rate Limiting (Layer 7)

### Dashboard Protection

```yaml
Rule Name: Dashboard Rate Limit
Expression: (http.request.uri.path matches "^/api/dashboard/.*")
Characteristics:
  - IP address
  - Headers: Authorization
Threshold: 100 requests per minute
Action: Challenge (CAPTCHA)
Duration: 10 minutes
```

### Authentication Endpoints

```yaml
Rule Name: Auth Brute Force Protection
Expression: (http.request.uri.path matches "^/api/auth.*")
Characteristics:
  - IP address
Threshold: 10 requests per minute
Action: Block
Duration: 1 hour
```

### MCP/A2A Endpoints

```yaml
Rule Name: MCP Rate Limit
Expression: (http.request.uri.path matches "^/mcp/.*" or http.request.uri.path matches "^/a2a/.*")
Characteristics:
  - IP address
  - Headers: X-Request-Id
Threshold: 200 requests per minute
Action: Challenge
Duration: 5 minutes
```

### API General Rate Limit

```yaml
Rule Name: API General Rate Limit
Expression: (http.request.uri.path matches "^/api/.*")
Characteristics:
  - IP address
Threshold: 500 requests per minute
Action: Log (monitor first, then Challenge)
Duration: 5 minutes
```

---

## 3. Bot Management

### Bot Score Configuration

Navigate to **Security > Bots** and configure:

```yaml
Super Bot Fight Mode: ON

Definitely Automated:
  Action: Block
  Exception: /mcp/*, /a2a/*, /feeds/*, /.well-known/*

Likely Automated:
  Action: Challenge
  Exception: /mcp/*, /a2a/*

Verified Bots:
  Action: Allow (Googlebot, Bingbot, etc.)
```

### Custom Bot Rules

```json
{
  "description": "Allow known AI agent user-agents for MCP",
  "expression": "(http.request.uri.path matches \"^/mcp/.*\" or http.request.uri.path matches \"^/a2a/.*\") and (http.user_agent contains \"Claude\" or http.user_agent contains \"GPT\" or http.user_agent contains \"Anthropic\" or http.user_agent contains \"OpenAI\")",
  "action": "allow"
}
```

### API Token Verification

For server-to-server requests, verify custom headers:

```json
{
  "description": "Require API key for MCP endpoints from unknown sources",
  "expression": "(http.request.uri.path matches \"^/mcp/message$\") and not (any(http.request.headers[\"authorization\"][*] contains \"Bearer\")) and cf.bot_management.score < 30",
  "action": "challenge"
}
```

---

## 4. Custom Firewall Rules

### Block Common Attack Vectors

```yaml
Rule 1: Block SQL Injection Signatures
Expression: |
  (http.request.uri.query contains "UNION" and http.request.uri.query contains "SELECT") or
  (http.request.uri.query contains "DROP" and http.request.uri.query contains "TABLE") or
  (http.request.uri.query contains "INSERT" and http.request.uri.query contains "INTO") or
  (http.request.uri.query contains "--" or http.request.uri.query contains "/*")
Action: Block
```

```yaml
Rule 2: Block XSS Attempts
Expression: |
  (http.request.uri contains "<script") or
  (http.request.uri contains "javascript:") or
  (http.request.uri contains "onerror=") or
  (http.request.uri contains "onload=")
Action: Block
```

```yaml
Rule 3: Block Path Traversal
Expression: |
  (http.request.uri contains "../") or
  (http.request.uri contains "..%2f") or
  (http.request.uri contains "..\\")
Action: Block
```

### Geo-Blocking (Optional)

```yaml
Rule: Block High-Risk Countries
Expression: (ip.geoip.country in {"RU" "CN" "KP" "IR"}) and not (http.request.uri.path matches "^/feeds/.*")
Action: Challenge
Note: Adjust based on your business requirements
```

---

## 5. Security Headers via Transform Rules

Navigate to **Rules > Transform Rules > Modify Response Header**:

```yaml
Rule Name: Security Headers
Expression: (http.response.code ge 200)
Headers to Set:
  - X-Content-Type-Options: nosniff
  - X-Frame-Options: SAMEORIGIN
  - X-XSS-Protection: 1; mode=block
  - Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
  - Permissions-Policy: camera=(), microphone=(), geolocation=()
```

---

## 6. CSP Reporting Endpoint

### Configure CSP Report Collection

1. Create a Cloudflare Worker for CSP report collection:

```javascript
// csp-report-worker.js
export default {
  async fetch(request, env) {
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    try {
      const report = await request.json();
      
      // Log to Cloudflare Analytics
      console.log('CSP Violation:', JSON.stringify(report));
      
      // Optionally forward to your logging service
      // await fetch('https://your-logging-service.com/csp', {
      //   method: 'POST',
      //   body: JSON.stringify(report),
      //   headers: { 'Content-Type': 'application/json' }
      // });

      return new Response('OK', { status: 200 });
    } catch (error) {
      return new Response('Bad Request', { status: 400 });
    }
  }
};
```

2. Deploy the worker and set the route:
   - Route: `yourdomain.com/csp-report`

3. Update your application's CSP_REPORT_URI environment variable:
   ```
   CSP_REPORT_URI=https://yourdomain.com/csp-report
   ```

---

## 7. IP Access Rules

### Whitelist Known Services

```yaml
Shopify Webhook IPs:
  - 23.227.38.0/24
  - 104.16.0.0/12
  Action: Allow

Your Internal Services:
  - [Your CI/CD IP ranges]
  - [Your monitoring service IPs]
  Action: Allow
```

### Block Known Bad Actors

Enable automatic threat intelligence blocking:

```
Security Level: High
Challenge Passage: 30 minutes
Browser Integrity Check: ON
```

---

## 8. Page Rules (Performance + Security)

```yaml
Rule 1: API Caching
URL: *yourdomain.com/api/features*
Settings:
  - Cache Level: Bypass
  - Browser Cache TTL: Respect Existing Headers
  - Security Level: High

Rule 2: Feed Caching
URL: *yourdomain.com/feeds/*
Settings:
  - Cache Level: Cache Everything
  - Edge Cache TTL: 1 hour
  - Security Level: Medium

Rule 3: Static Assets
URL: *yourdomain.com/assets/*
Settings:
  - Cache Level: Cache Everything
  - Edge Cache TTL: 1 month
  - Security Level: Low
```

---

## 9. Monitoring & Alerting

### Configure Notifications

Navigate to **Notifications** and enable:

- ✅ WAF Attack Notifications (High volume)
- ✅ DDoS Attack Alerting
- ✅ Rate Limiting Triggers
- ✅ Bot Management Events

### Log Retention

Enable **Logpush** to forward security events:

```yaml
Destination: Your SIEM (Splunk, Datadog, etc.)
Events:
  - Firewall Events
  - HTTP Requests (sampled)
  - Rate Limiting Events
  - Bot Management Events
```

---

## 10. Deployment Checklist

Before going to production:

- [ ] Enable Cloudflare proxy (orange cloud) for all DNS records
- [ ] Set SSL/TLS to "Full (strict)"
- [ ] Enable OWASP Core Ruleset
- [ ] Configure rate limiting rules
- [ ] Enable Bot Fight Mode with exceptions
- [ ] Add custom firewall rules
- [ ] Configure security transform rules
- [ ] Set up CSP reporting worker
- [ ] Whitelist Shopify webhook IPs
- [ ] Enable notifications
- [ ] Configure Logpush to your SIEM
- [ ] Test all endpoints with WAF enabled
- [ ] Monitor for false positives for 24-48 hours
- [ ] Adjust paranoia levels as needed

---

## Environment Variables

Add these to your `.env.production`:

```bash
# CSP Report URI (Cloudflare Worker endpoint)
CSP_REPORT_URI=https://yourdomain.com/csp-report

# Cloudflare verification (optional, for webhook verification)
CF_WEBHOOK_SECRET=your-webhook-secret
```

---

## Troubleshooting

### False Positives

If legitimate requests are being blocked:

1. Check **Security > Events** for the specific rule that triggered
2. Create an exception rule for that specific path/pattern
3. Adjust paranoia level for the affected endpoint

### MCP/A2A Connectivity Issues

If AI agents cannot connect:

1. Verify the User-Agent allowlist includes the agent
2. Check rate limiting thresholds
3. Ensure Bot Management exceptions are in place
4. Review firewall events for blocked requests

### Performance Issues

If latency increases after WAF enablement:

1. Review rule complexity
2. Consider using "Log" action instead of "Block" for complex rules
3. Enable Argo Smart Routing for improved latency

---

## References

- [Cloudflare WAF Documentation](https://developers.cloudflare.com/waf/)
- [OWASP Core Rule Set](https://owasp.org/www-project-modsecurity-core-rule-set/)
- [Cloudflare Rate Limiting](https://developers.cloudflare.com/waf/rate-limiting-rules/)
- [Bot Management](https://developers.cloudflare.com/bots/)
