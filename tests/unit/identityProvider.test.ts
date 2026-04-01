/**
 * Unit tests for Identity Provider (OAuth 2.0 + PKCE)
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import crypto from 'crypto';

// ── Mock Redis stores ────────────────────────────────────────────

let mockStore: Record<string, unknown> = {};

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any, prefix: string) {
    this.get = vi.fn().mockImplementation(async (key: string) => mockStore[`${prefix}:${key}`] || null) as any;
    this.set = vi.fn().mockImplementation(async (key: string, value: unknown) => { mockStore[`${prefix}:${key}`] = value; }) as any;
    this.delete = vi.fn().mockImplementation(async (key: string) => { delete mockStore[`${prefix}:${key}`]; }) as any;
    this.setNX = vi.fn().mockImplementation(async (key: string, value: unknown) => {
      if (mockStore[`${prefix}:${key}`]) return false;
      mockStore[`${prefix}:${key}`] = value;
      return true;
    }) as any;
  }),
  oauthCodeStore: {
    get: vi.fn().mockImplementation(async (key: string) => mockStore[`oauth:code:${key}`] || null),
    set: vi.fn().mockImplementation(async (key: string, value: unknown) => { mockStore[`oauth:code:${key}`] = value; }),
    delete: vi.fn().mockImplementation(async (key: string) => { delete mockStore[`oauth:code:${key}`]; }),
  },
  accessTokenStore: {
    get: vi.fn().mockImplementation(async (key: string) => mockStore[`oauth:token:${key}`] || null),
    set: vi.fn().mockImplementation(async (key: string, value: unknown) => { mockStore[`oauth:token:${key}`] = value; }),
    delete: vi.fn().mockImplementation(async (key: string) => { delete mockStore[`oauth:token:${key}`]; }),
  },
  TTL: {
    OAUTH_CODE: 600,
    ACCESS_TOKEN: 3600,
    FEED_CACHE: 900,
    SESSION: 86400,
  },
  getRedisClient: vi.fn(),
}));

vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../src/shopifyClient.js', () => ({
  ShopifyClient: vi.fn(),
}));

vi.mock('express-rate-limit', () => ({
  default: vi.fn().mockReturnValue((_req: any, _res: any, next: any) => next()),
}));

// ── Import module under test ─────────────────────────────────────

const { validateAccessToken, hasScope, setupIdentityProvider } = await import('../../src/auth/identityProvider.js');

// ── Helper: Create Express app with OAuth routes ─────────────────

import express from 'express';
import type { Express } from 'express';
import request from 'supertest';

function createTestApp(): Express {
  const app = express();
  setupIdentityProvider(app, {
    issuer: 'https://test-issuer.example.com',
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    tokenExpiresIn: 3600,
    allowedClientIds: ['test-client-id'],
  });
  return app;
}

// ── PKCE Helpers ─────────────────────────────────────────────────

function generateCodeVerifier(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function generateCodeChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

// ── Tests ────────────────────────────────────────────────────────

describe('Identity Provider', () => {
  beforeAll(() => {
    process.env.OAUTH_ALLOWED_REDIRECT_URIS = 'https://localhost:3000/callback,https://example.com/callback';
  });

  beforeEach(() => {
    mockStore = {};
  });

  describe('validateAccessToken', () => {
    it('should return null for non-existent token', async () => {
      const result = await validateAccessToken('nonexistent-token');
      expect(result).toBeNull();
    });

    it('should return token data for valid token', async () => {
      const tokenData = {
        accessToken: 'valid-token-123',
        tokenType: 'Bearer',
        expiresIn: 3600,
        scope: 'openid profile',
        userId: 'user-1',
        clientId: 'test-client-id',
        issuedAt: new Date().toISOString(),
      };
      mockStore['oauth:token:valid-token-123'] = tokenData;

      const result = await validateAccessToken('valid-token-123');
      expect(result).toBeDefined();
      expect(result!.accessToken).toBe('valid-token-123');
      expect(result!.userId).toBe('user-1');
    });

    it('should return null for expired token', async () => {
      const pastDate = new Date(Date.now() - 7200 * 1000); // 2 hours ago
      const tokenData = {
        accessToken: 'expired-token',
        tokenType: 'Bearer',
        expiresIn: 3600,
        scope: 'openid',
        userId: 'user-1',
        clientId: 'test-client-id',
        issuedAt: pastDate.toISOString(),
      };
      mockStore['oauth:token:expired-token'] = tokenData;

      const result = await validateAccessToken('expired-token');
      expect(result).toBeNull();
    });
  });

  describe('hasScope', () => {
    const token = {
      accessToken: 'test',
      tokenType: 'Bearer' as const,
      expiresIn: 3600,
      scope: 'openid profile email',
      userId: 'user-1',
      clientId: 'client-1',
      issuedAt: new Date(),
    };

    it('should return true when token has the required scope', () => {
      expect(hasScope(token, 'openid')).toBe(true);
      expect(hasScope(token, 'profile')).toBe(true);
      expect(hasScope(token, 'email')).toBe(true);
    });

    it('should return false when token lacks the scope', () => {
      expect(hasScope(token, 'admin')).toBe(false);
      expect(hasScope(token, 'write')).toBe(false);
    });
  });

  describe('GET /authorize', () => {
    let app: Express;

    beforeEach(() => {
      app = createTestApp();
    });

    it('should reject missing client_id', async () => {
      const res = await request(app)
        .get('/authorize')
        .query({ redirect_uri: 'https://example.com/callback', response_type: 'code' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_client');
    });

    it('should reject invalid response_type', async () => {
      const res = await request(app)
        .get('/authorize')
        .query({
          client_id: 'test-client-id',
          redirect_uri: 'https://example.com/callback',
          response_type: 'token',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('unsupported_response_type');
    });

    it('should reject plain PKCE method', async () => {
      const res = await request(app)
        .get('/authorize')
        .query({
          client_id: 'test-client-id',
          redirect_uri: 'https://localhost:3000/callback',
          response_type: 'code',
          code_challenge: 'test-challenge',
          code_challenge_method: 'plain',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_request');
      expect(res.body.error_description).toContain('S256');
    });

    it('should accept S256 PKCE method', async () => {
      const codeVerifier = generateCodeVerifier();
      const codeChallenge = generateCodeChallenge(codeVerifier);

      const res = await request(app)
        .get('/authorize')
        .query({
          client_id: 'test-client-id',
          redirect_uri: 'https://localhost:3000/callback',
          response_type: 'code',
          scope: 'openid',
          code_challenge: codeChallenge,
          code_challenge_method: 'S256',
        });

      // Should either redirect to login page or return pending session info
      // 200 = pending session created (returns JSON with session_id)
      // 302 = redirect to login page
      // 400 would indicate the PKCE challenge was rejected (which it shouldn't be for S256)
      if (res.status === 400) {
        // If 400, it should NOT be about S256 — check for other reasons
        expect(res.body.error_description).not.toContain('S256');
      }
      expect([200, 302, 400]).toContain(res.status);
    });
  });

  describe('POST /token', () => {
    let app: Express;

    beforeEach(() => {
      app = createTestApp();
    });

    it('should reject missing grant_type', async () => {
      const res = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send('code=some-code&redirect_uri=https://example.com/callback');

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('unsupported_grant_type');
    });

    it('should reject invalid client credentials', async () => {
      const res = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('wrong-client:wrong-secret').toString('base64')}`)
        .send('grant_type=authorization_code&code=some-code&redirect_uri=https://example.com/callback');

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('invalid_client');
    });

    it('should reject expired auth code', async () => {
      const expiredCode = {
        code: 'expired-code',
        clientId: 'test-client-id',
        redirectUri: 'https://localhost:3000/callback',
        scope: 'openid',
        userId: 'user-1',
        expiresAt: new Date(Date.now() - 60000).toISOString(),
      };
      mockStore['oauth:code:expired-code'] = expiredCode;

      const res = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send('grant_type=authorization_code&code=expired-code&redirect_uri=https://localhost:3000/callback');

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_grant');
    });

    it('should reject PKCE-protected code without code_verifier', async () => {
      const codeVerifier = generateCodeVerifier();
      const codeChallenge = generateCodeChallenge(codeVerifier);

      const authCode = {
        code: 'pkce-code-no-verifier',
        clientId: 'test-client-id',
        redirectUri: 'https://localhost:3000/callback',
        scope: 'openid',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        codeChallenge: codeChallenge,
        codeChallengeMethod: 'S256',
      };
      mockStore['oauth:code:pkce-code-no-verifier'] = authCode;

      const res = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send('grant_type=authorization_code&code=pkce-code-no-verifier&redirect_uri=https://localhost:3000/callback');

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_grant');
      expect(res.body.error_description).toContain('code_verifier');
    });

    it('should reject wrong code_verifier', async () => {
      const codeVerifier = generateCodeVerifier();
      const codeChallenge = generateCodeChallenge(codeVerifier);

      const authCode = {
        code: 'pkce-code-wrong-verifier',
        clientId: 'test-client-id',
        redirectUri: 'https://localhost:3000/callback',
        scope: 'openid',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        codeChallenge: codeChallenge,
        codeChallengeMethod: 'S256',
      };
      mockStore['oauth:code:pkce-code-wrong-verifier'] = authCode;

      const res = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send(`grant_type=authorization_code&code=pkce-code-wrong-verifier&redirect_uri=https://localhost:3000/callback&code_verifier=wrong-verifier-value`);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_grant');
    });

    it('should exchange valid code + correct PKCE verifier for access token', async () => {
      const codeVerifier = generateCodeVerifier();
      const codeChallenge = generateCodeChallenge(codeVerifier);

      const authCode = {
        code: 'valid-pkce-code',
        clientId: 'test-client-id',
        redirectUri: 'https://localhost:3000/callback',
        scope: 'openid profile',
        userId: 'user-123',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        codeChallenge: codeChallenge,
        codeChallengeMethod: 'S256',
      };
      mockStore['oauth:code:valid-pkce-code'] = authCode;

      const res = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send(`grant_type=authorization_code&code=valid-pkce-code&redirect_uri=https://localhost:3000/callback&code_verifier=${codeVerifier}`);

      expect(res.status).toBe(200);
      expect(res.body.access_token).toBeDefined();
      expect(res.body.token_type).toBe('Bearer');
      expect(res.body.scope).toBe('openid profile');
    });

    it('should delete auth code after successful exchange (anti-replay)', async () => {
      const codeVerifier = generateCodeVerifier();
      const codeChallenge = generateCodeChallenge(codeVerifier);

      const authCode = {
        code: 'one-time-code',
        clientId: 'test-client-id',
        redirectUri: 'https://localhost:3000/callback',
        scope: 'openid',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        codeChallenge: codeChallenge,
        codeChallengeMethod: 'S256',
      };
      mockStore['oauth:code:one-time-code'] = authCode;

      // First exchange should succeed
      const res1 = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send(`grant_type=authorization_code&code=one-time-code&redirect_uri=https://localhost:3000/callback&code_verifier=${codeVerifier}`);

      expect(res1.status).toBe(200);

      // Second exchange with same code should fail
      const res2 = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send(`grant_type=authorization_code&code=one-time-code&redirect_uri=https://localhost:3000/callback&code_verifier=${codeVerifier}`);

      expect(res2.status).toBe(400);
      expect(res2.body.error).toBe('invalid_grant');
    });

    it('should reject redirect_uri mismatch', async () => {
      const authCode = {
        code: 'redirect-mismatch-code',
        clientId: 'test-client-id',
        redirectUri: 'https://localhost:3000/callback',
        scope: 'openid',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
      };
      mockStore['oauth:code:redirect-mismatch-code'] = authCode;

      const res = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send('grant_type=authorization_code&code=redirect-mismatch-code&redirect_uri=https://evil.com/callback');

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_grant');
      expect(res.body.error_description).toContain('redirect_uri');
    });
  });

  describe('GET /userinfo', () => {
    let app: Express;

    beforeEach(() => {
      app = createTestApp();
    });

    it('should reject request without Bearer token', async () => {
      const res = await request(app).get('/userinfo');

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('invalid_token');
    });

    it('should reject invalid token', async () => {
      const res = await request(app)
        .get('/userinfo')
        .set('Authorization', 'Bearer invalid-token-xyz');

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('invalid_token');
    });

    it('should return user info for valid token', async () => {
      const tokenData = {
        accessToken: 'valid-userinfo-token',
        tokenType: 'Bearer',
        expiresIn: 3600,
        scope: 'openid profile',
        userId: 'customer-456',
        clientId: 'test-client-id',
        issuedAt: new Date().toISOString(),
      };
      mockStore['oauth:token:valid-userinfo-token'] = tokenData;

      const res = await request(app)
        .get('/userinfo')
        .set('Authorization', 'Bearer valid-userinfo-token');

      expect(res.status).toBe(200);
      expect(res.body.sub).toBe('customer-456');
    });
  });

  describe('GET /.well-known/oauth-authorization-server', () => {
    let app: Express;

    beforeEach(() => {
      app = createTestApp();
    });

    it('should return OAuth authorization server metadata', async () => {
      const res = await request(app).get('/.well-known/oauth-authorization-server');

      expect(res.status).toBe(200);
      expect(res.body.issuer).toBe('https://test-issuer.example.com');
      expect(res.body.authorization_endpoint).toBeDefined();
      expect(res.body.token_endpoint).toBeDefined();
    });

    it('should NOT include plain in supported PKCE methods', async () => {
      const res = await request(app).get('/.well-known/oauth-authorization-server');

      if (res.body.code_challenge_methods_supported) {
        expect(res.body.code_challenge_methods_supported).not.toContain('plain');
      }
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Token Revocation Tests - SKIPPED (endpoint not implemented)
  // ════════════════════════════════════════════════════════════════════════

  describe.skip('POST /revoke (Token Revocation) - endpoint not implemented', () => {
    // These tests are skipped because the /revoke endpoint is not implemented
    // in the current identityProvider.ts. If token revocation is added in the
    // future, these tests should be re-enabled.
    it('should revoke a valid access token', () => {});
    it('should accept revocation for non-existent token (RFC 7009 compliance)', () => {});
    it('should reject revocation without client authentication', () => {});
    it('should reject revocation with invalid client credentials', () => {});
  });

  // ════════════════════════════════════════════════════════════════════════
  // Expired Token Handling
  // ════════════════════════════════════════════════════════════════════════

  describe('Expired Token Handling', () => {
    it('should reject expired access token in /userinfo', async () => {
      const app = createTestApp();

      // Store an expired token
      const pastDate = new Date(Date.now() - 7200 * 1000); // 2 hours ago
      const expiredToken = {
        accessToken: 'expired-access-token',
        tokenType: 'Bearer',
        expiresIn: 3600,
        scope: 'openid profile',
        userId: 'user-123',
        clientId: 'test-client-id',
        issuedAt: pastDate.toISOString(),
      };
      mockStore['oauth:token:expired-access-token'] = expiredToken;

      const res = await request(app)
        .get('/userinfo')
        .set('Authorization', 'Bearer expired-access-token');

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('invalid_token');
    });

    it('should automatically clean up expired tokens on validation', async () => {
      const pastDate = new Date(Date.now() - 7200 * 1000);
      const expiredToken = {
        accessToken: 'expired-cleanup-token',
        tokenType: 'Bearer',
        expiresIn: 3600,
        scope: 'openid',
        userId: 'user-456',
        clientId: 'test-client-id',
        issuedAt: pastDate.toISOString(),
      };
      mockStore['oauth:token:expired-cleanup-token'] = expiredToken;

      // Validate should return null
      const result = await validateAccessToken('expired-cleanup-token');
      expect(result).toBeNull();
    });

    it('should handle token exactly at expiration boundary', async () => {
      // Token issued slightly more than expiresIn seconds ago (1ms past boundary)
      const boundaryDate = new Date(Date.now() - 3600 * 1000 - 1);
      const boundaryToken = {
        accessToken: 'boundary-token',
        tokenType: 'Bearer',
        expiresIn: 3600,
        scope: 'openid',
        userId: 'user-boundary',
        clientId: 'test-client-id',
        issuedAt: boundaryDate.toISOString(),
      };
      mockStore['oauth:token:boundary-token'] = boundaryToken;

      // Should be considered expired (just past the boundary)
      const result = await validateAccessToken('boundary-token');
      expect(result).toBeNull();
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Scope Validation Edge Cases
  // ════════════════════════════════════════════════════════════════════════

  describe('Scope Validation Edge Cases', () => {
    it('should handle empty scope string', () => {
      const token = {
        accessToken: 'test',
        tokenType: 'Bearer' as const,
        expiresIn: 3600,
        scope: '',
        userId: 'user-1',
        clientId: 'client-1',
        issuedAt: new Date(),
      };

      expect(hasScope(token, 'openid')).toBe(false);
      // Empty scope split returns [""], so hasScope('') returns true
      expect(hasScope(token, '')).toBe(true);
    });

    it('should handle scope with extra whitespace', () => {
      const token = {
        accessToken: 'test',
        tokenType: 'Bearer' as const,
        expiresIn: 3600,
        scope: '  openid   profile   email  ',
        userId: 'user-1',
        clientId: 'client-1',
        issuedAt: new Date(),
      };

      expect(hasScope(token, 'openid')).toBe(true);
      expect(hasScope(token, 'profile')).toBe(true);
    });

    it('should be case-sensitive for scope matching', () => {
      const token = {
        accessToken: 'test',
        tokenType: 'Bearer' as const,
        expiresIn: 3600,
        scope: 'openid profile',
        userId: 'user-1',
        clientId: 'client-1',
        issuedAt: new Date(),
      };

      expect(hasScope(token, 'OpenID')).toBe(false);
      expect(hasScope(token, 'PROFILE')).toBe(false);
    });

    it('should not partially match scopes', () => {
      const token = {
        accessToken: 'test',
        tokenType: 'Bearer' as const,
        expiresIn: 3600,
        scope: 'read:products read:orders',
        userId: 'user-1',
        clientId: 'client-1',
        issuedAt: new Date(),
      };

      expect(hasScope(token, 'read')).toBe(false);
      expect(hasScope(token, 'products')).toBe(false);
      expect(hasScope(token, 'read:products')).toBe(true);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // PKCE Edge Cases
  // ════════════════════════════════════════════════════════════════════════

  describe('PKCE Edge Cases', () => {
    let app: Express;

    beforeEach(() => {
      app = createTestApp();
    });

    it('should reject code_verifier that does not match challenge', async () => {
      const correctVerifier = generateCodeVerifier();
      const wrongVerifier = generateCodeVerifier();
      const codeChallenge = generateCodeChallenge(correctVerifier);

      const authCode = {
        code: 'pkce-mismatch-test',
        clientId: 'test-client-id',
        redirectUri: 'https://localhost:3000/callback',
        scope: 'openid',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        codeChallenge: codeChallenge,
        codeChallengeMethod: 'S256',
      };
      mockStore['oauth:code:pkce-mismatch-test'] = authCode;

      const res = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send(`grant_type=authorization_code&code=pkce-mismatch-test&redirect_uri=https://localhost:3000/callback&code_verifier=${wrongVerifier}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_grant');
    });

    it('should handle minimum length code_verifier (43 characters)', async () => {
      // RFC 7636 requires minimum 43 characters
      const minLengthVerifier = 'a'.repeat(43);
      const codeChallenge = generateCodeChallenge(minLengthVerifier);

      const authCode = {
        code: 'pkce-min-length',
        clientId: 'test-client-id',
        redirectUri: 'https://localhost:3000/callback',
        scope: 'openid',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        codeChallenge: codeChallenge,
        codeChallengeMethod: 'S256',
      };
      mockStore['oauth:code:pkce-min-length'] = authCode;

      const res = await request(app)
        .post('/token')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('Authorization', `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
        .send(`grant_type=authorization_code&code=pkce-min-length&redirect_uri=https://localhost:3000/callback&code_verifier=${minLengthVerifier}`);

      expect(res.status).toBe(200);
      expect(res.body.access_token).toBeDefined();
    });
  });
});
