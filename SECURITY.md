# Security Policy

This document outlines the security practices and vulnerability reporting procedures for the Agentic Commerce Engine project.

## Table of Contents

- [Supported Versions](#supported-versions)
- [Reporting a Vulnerability](#reporting-a-vulnerability)
- [Security Measures](#security-measures)
- [Best Practices](#best-practices)
- [Responsible Disclosure](#responsible-disclosure)

## Supported Versions

| Version | Release Date | End of Support | Security Updates |
|---------|--------------|----------------|------------------|
| 1.0.x   | 2026-03-28   | 2027-03-28     | ✅ Yes           |
| 0.9.x   | 2025-12-15   | 2026-03-28     | ⚠️ Critical only |
| < 0.9   | N/A          | 2025-12-15     | ❌ No            |

- **Current version**: 1.0.0
- **Maintenance window**: 12 months from release
- **Critical security patches**: Applied to the latest two minor versions

## Reporting a Vulnerability

### How to Report

If you discover a security vulnerability, please **do not** open a public GitHub issue. Instead:

1. **Email**: Send a detailed report to `security@agenticcommerce.com`
2. **Subject line**: Use the format `[SECURITY] Brief description of vulnerability`
3. **Include**:
   - Detailed description of the vulnerability
   - Steps to reproduce
   - Affected components and versions
   - Potential impact assessment
   - Proof of concept (if applicable, without exposing sensitive data)

### Example Report

```
Subject: [SECURITY] SQL Injection in product search endpoint

Description:
The /api/merchant/products endpoint does not properly sanitize the 'query' parameter,
allowing SQL injection attacks.

Steps to Reproduce:
1. Send GET /api/merchant/products?query=' OR '1'='1
2. Observe that the endpoint returns all products regardless of search criteria

Affected Versions:
- 1.0.0
- 1.0.1

Impact:
- Unauthorized data access
- Potential data modification
- Database compromise

PoC:
curl "http://localhost:3000/api/merchant/products?query='\%20OR\%20'1'='1"
```

### Response Timeline

| Event | Timeline |
|-------|----------|
| Initial acknowledgment | Within 24 hours |
| Severity assessment | Within 48 hours |
| Fix development | Depends on severity (see below) |
| Security advisory | Before public disclosure |
| Patch release | ASAP after fix completion |

### Severity Levels

| Severity | Description | Response Time | Example |
|----------|-------------|----------------|---------|
| **Critical** | System compromise, data breach risk, RCE | 24-48 hours | Authentication bypass, SQL injection |
| **High** | Significant security flaw, unauthorized access | 3-5 days | CSRF without token validation |
| **Medium** | Moderate impact, local attack vector | 1-2 weeks | Weak password policies |
| **Low** | Minimal impact, requires specific conditions | 30 days | Information disclosure |

### Disclosure Process

1. **Day 1**: Vulnerability received and acknowledged
2. **Day 2-3**: Severity assessment and initial triage
3. **Day 3-7**: Fix development and testing
4. **Day 7-10**: Prepare security advisory
5. **Day 10**: Release patch version
6. **Day 10+**: Public disclosure after patch availability

We request a 90-day embargo before public disclosure to allow users time to update.

## Security Measures

### Authentication & Authorization

- **OAuth 2.0 with PKCE** (Proof Key for Code Exchange)
  - Protects against authorization code interception
  - Mandatory for all client types
  - Refresh token rotation enabled

- **Auth Middleware**
  - Validates tokens on every request
  - Enforces role-based access control (RBAC)
  - Session timeout: 24 hours
  - Token expiration: 1 hour (refresh tokens: 30 days)

- **Multi-level Access Control**:
  - Merchant routes: Require valid merchant token
  - Admin routes: Require valid admin token
  - API routes: Require API key or OAuth token

### API Security

- **HMAC Webhook Verification**
  - All incoming webhooks validated with HMAC-SHA256
  - Timestamp validation to prevent replay attacks
  - Webhook signature header: `X-Shopify-Hmac-SHA256`

- **Input Validation**
  - Zod schema validation on all API inputs
  - Type coercion and sanitization
  - File upload restrictions (size, type, content)
  - Query parameter filtering

- **Rate Limiting**
  - Express rate limiting middleware
  - Per-IP rate limits:
    - Public endpoints: 100 requests/15 minutes
    - Authenticated endpoints: 1000 requests/15 minutes
    - Admin endpoints: 500 requests/15 minutes
  - Configurable burst limits

- **Output Encoding**
  - JSON responses properly encoded
  - HTML content escaped to prevent XSS
  - SQL query parameterization for all database queries

### Data Protection

- **In Transit**
  - HTTPS/TLS 1.2+ mandatory
  - HSTS headers enabled
  - Perfect Forward Secrecy (PFS) via ephemeral keys

- **At Rest**
  - Sensitive fields encrypted with AES-256-GCM
  - API keys hashed with bcrypt (cost factor: 12)
  - Database credentials in environment variables only
  - Redis data: Non-persistent (memory-only) by default

- **Idempotency & Payment Security**
  - Redis-backed idempotency tokens for payment operations
  - Token TTL: 24 hours
  - Prevents duplicate charge protection
  - Distributed transaction tracking

### Infrastructure Security

- **HTTP Security Headers** (via Helmet.js):
  ```
  Content-Security-Policy: default-src 'self'
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  X-XSS-Protection: 1; mode=block
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Referrer-Policy: strict-origin-when-cross-origin
  ```

- **CORS Configuration**
  - Whitelist of allowed origins
  - Explicit allowed HTTP methods
  - Credential support disabled by default
  - Preflight request caching: 86400 seconds

- **Environment Isolation**
  - Development, staging, production configurations separated
  - API keys and secrets never in logs
  - Sensitive data masked in error responses
  - Debug mode disabled in production

### Dependency Security

- **Dependency Scanning**
  - Weekly automated vulnerability scans via npm audit
  - All critical vulnerabilities addressed within 48 hours
  - Regular dependency updates (monthly)
  - Locked dependency versions in package-lock.json

- **Supply Chain Protection**
  - Only published packages from npm registry
  - Dependency verification for new packages
  - Integrity checks via checksums
  - License compliance review

## Best Practices

### For Developers

- **Code Review**
  - All code changes require peer review before merge
  - Security-focused review checklist:
    - Input validation present?
    - Authentication/authorization enforced?
    - Sensitive data logged or exposed?
    - Error messages reveal system info?

- **Secret Management**
  - Never commit secrets to version control
  - Use `.env.local` for local development
  - Use environment variables in production
  - Rotate secrets on employee departure

- **Logging & Monitoring**
  - Log all authentication events
  - Log API errors and exceptions
  - Never log sensitive data (passwords, tokens, PII)
  - Implement alerting for suspicious activity

### For Operators

- **Access Control**
  - Implement SSH key authentication (no passwords)
  - Use VPN for accessing production systems
  - Enable MFA for all admin accounts
  - Regular access audits (quarterly)

- **Infrastructure Hardening**
  - Keep OS and packages updated
  - Disable unnecessary services
  - Configure firewall rules (deny by default)
  - Use security groups for network isolation

- **Monitoring & Incident Response**
  - Real-time log aggregation and alerting
  - Rate limit monitoring for DDoS detection
  - Database activity monitoring
  - Incident response playbook maintained

- **Backup & Disaster Recovery**
  - Daily database backups
  - Test restore procedures (weekly)
  - Off-site backup copies (encrypted)
  - RTO: 4 hours, RPO: 1 hour

### For Users

- **API Key Management**
  - Regenerate keys periodically (every 90 days)
  - Use separate keys for different environments
  - Immediately revoke compromised keys
  - Store keys securely (password managers, vaults)

- **Authentication**
  - Use strong, unique passwords
  - Enable MFA on account
  - Protect OAuth authorization tokens
  - Logout from unused sessions

## Responsible Disclosure

We commit to:

1. **Transparent Communication**
   - Security advisories published on GitHub Releases
   - Email notifications to affected organizations
   - Public acknowledgment of security researchers

2. **Timely Fixes**
   - Critical vulnerabilities: Fixed within 48 hours
   - High severity: Fixed within 5 days
   - Medium severity: Fixed within 2 weeks

3. **Researcher Recognition**
   - Credit researchers in security advisory
   - Optional swag and hall of fame entry
   - Annual security researcher appreciation

4. **Coordinated Disclosure**
   - 90-day embargo before public disclosure
   - Researchers encouraged to test in staging
   - Pre-release coordination with major users

## Security Advisories

Past security advisories are published at:
- GitHub: https://github.com/your-org/agentic-commerce-engine/security/advisories
- Website: https://your-org.com/security/advisories

Subscribe to updates:
- GitHub Watch: Click "Watch" on the repository
- RSS Feed: Add `/security/advisories.atom` to your reader
- Email: Contact security@agenticcommerce.com to join mailing list

## Third-Party Security Audits

- **Annual Security Audit**: Conducted by external firm
- **Penetration Testing**: Quarterly (Q1, Q3)
- **Code Review**: By security team (ongoing)

Latest audit report: [Link to public audit summary]

## Contact

For security-related inquiries:

- **Email**: security@agenticcommerce.com
- **Response Time**: Within 24 hours
- **PGP Key**: [Link to public key]

---

**Last Updated**: 2026-03-28
**Version**: 1.0.0
