// @ts-nocheck
/**
 * Unit tests for Merchant Authentication Middleware
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const {
  isValidShopDomain,
  extractShopDomain,
  requireMerchantAuth,
  validateShopParam,
  requireAdminAuth,
} = await import('../../src/middleware/merchantAuth.js');

// ── Helpers ──────────────────────────────────────────────────────

function mockReq(overrides: any = {}): any {
  return {
    path: '/api/test',
    ip: '127.0.0.1',
    query: {},
    body: {},
    headers: {},
    ...overrides,
  };
}

function mockRes(overrides: any = {}): any {
  const res: any = {
    locals: {},
    statusCode: 200,
    jsonBody: null,
    status(code: number) { res.statusCode = code; return res; },
    json(body: any) { res.jsonBody = body; return res; },
    ...overrides,
  };
  return res;
}

function mockNext(): any {
  return vi.fn();
}

// ── Tests ────────────────────────────────────────────────────────

describe('Merchant Auth Middleware', () => {
  const origEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = origEnv;
    delete process.env.SHOPIFY_STORE_DOMAIN;
    delete process.env.ADMIN_API_KEY;
  });

  describe('isValidShopDomain', () => {
    it('should accept valid Shopify domains', () => {
      expect(isValidShopDomain('my-store.myshopify.com')).toBe(true);
      expect(isValidShopDomain('store123.myshopify.com')).toBe(true);
      expect(isValidShopDomain('a.myshopify.com')).toBe(true);
    });

    it('should reject invalid domains', () => {
      expect(isValidShopDomain('')).toBe(false);
      expect(isValidShopDomain('evil.com')).toBe(false);
      expect(isValidShopDomain('my-store.myshopify.com.evil.com')).toBe(false);
      expect(isValidShopDomain('-bad.myshopify.com')).toBe(false);
      expect(isValidShopDomain('store.notshopify.com')).toBe(false);
    });

    it('should reject null/undefined/non-string', () => {
      expect(isValidShopDomain(null as any)).toBe(false);
      expect(isValidShopDomain(undefined as any)).toBe(false);
      expect(isValidShopDomain(123 as any)).toBe(false);
    });

    it('should reject very long domains', () => {
      const longDomain = 'a'.repeat(256) + '.myshopify.com';
      expect(isValidShopDomain(longDomain)).toBe(false);
    });
  });

  describe('extractShopDomain', () => {
    it('should extract from Shopify session (highest priority)', () => {
      const req = mockReq({ query: { shop: 'query-store.myshopify.com' } });
      const res = mockRes({
        locals: { shopify: { session: { shop: 'session-store.myshopify.com' } } },
      });

      expect(extractShopDomain(req, res)).toBe('session-store.myshopify.com');
    });

    it('should extract from query param', () => {
      const req = mockReq({ query: { shop: 'query-store.myshopify.com' } });
      const res = mockRes();

      expect(extractShopDomain(req, res)).toBe('query-store.myshopify.com');
    });

    it('should extract from body param', () => {
      const req = mockReq({ body: { shop: 'body-store.myshopify.com' } });
      const res = mockRes();

      expect(extractShopDomain(req, res)).toBe('body-store.myshopify.com');
    });

    it('should use env fallback in dev mode', () => {
      process.env.NODE_ENV = 'development';
      process.env.SHOPIFY_STORE_DOMAIN = 'env-store.myshopify.com';

      const req = mockReq();
      const res = mockRes();

      expect(extractShopDomain(req, res)).toBe('env-store.myshopify.com');
    });

    it('should NOT use env fallback in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.SHOPIFY_STORE_DOMAIN = 'env-store.myshopify.com';

      const req = mockReq();
      const res = mockRes();

      expect(extractShopDomain(req, res)).toBeNull();
    });

    it('should return null if no valid shop found', () => {
      process.env.NODE_ENV = 'production';
      const req = mockReq();
      const res = mockRes();

      expect(extractShopDomain(req, res)).toBeNull();
    });
  });

  describe('requireMerchantAuth middleware', () => {
    it('should set merchantShop and call next for valid shop', () => {
      process.env.NODE_ENV = 'development';
      const req = mockReq({ query: { shop: 'test-store.myshopify.com' } });
      const res = mockRes();
      const next = mockNext();

      requireMerchantAuth(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(res.locals.merchantShop).toBe('test-store.myshopify.com');
    });

    it('should return 401 when no valid shop', () => {
      process.env.NODE_ENV = 'production';
      const req = mockReq();
      const res = mockRes();
      const next = mockNext();

      requireMerchantAuth(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(401);
      expect(res.jsonBody.error).toBe('Unauthorized');
    });

    it('should require Shopify session in production', () => {
      process.env.NODE_ENV = 'production';
      const req = mockReq({ query: { shop: 'store.myshopify.com' } });
      const res = mockRes();
      const next = mockNext();

      requireMerchantAuth(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(401);
    });
  });

  describe('validateShopParam middleware', () => {
    it('should call next when no shop param', () => {
      const req = mockReq();
      const res = mockRes();
      const next = mockNext();

      validateShopParam(req, res, next);
      expect(next).toHaveBeenCalled();
    });

    it('should call next for valid shop param', () => {
      const req = mockReq({ query: { shop: 'valid.myshopify.com' } });
      const res = mockRes();
      const next = mockNext();

      validateShopParam(req, res, next);
      expect(next).toHaveBeenCalled();
    });

    it('should return 400 for invalid shop param', () => {
      const req = mockReq({ query: { shop: 'evil.com' } });
      const res = mockRes();
      const next = mockNext();

      validateShopParam(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(400);
    });
  });

  describe('requireAdminAuth middleware', () => {
    it('should pass through in development', () => {
      process.env.NODE_ENV = 'development';
      const req = mockReq();
      const res = mockRes();
      const next = mockNext();

      requireAdminAuth(req, res, next);
      expect(next).toHaveBeenCalled();
    });

    it('should require admin key in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.ADMIN_API_KEY = 'secret-admin-key';
      const req = mockReq({ headers: {} });
      const res = mockRes();
      const next = mockNext();

      requireAdminAuth(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(401);
    });

    it('should accept correct admin key in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.ADMIN_API_KEY = 'secret-admin-key';
      const req = mockReq({ headers: { 'x-admin-api-key': 'secret-admin-key' } });
      const res = mockRes();
      const next = mockNext();

      requireAdminAuth(req, res, next);
      expect(next).toHaveBeenCalled();
    });

    it('should reject wrong admin key in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.ADMIN_API_KEY = 'secret-admin-key';
      const req = mockReq({ headers: { 'x-admin-api-key': 'wrong-key' } });
      const res = mockRes();
      const next = mockNext();

      requireAdminAuth(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(401);
    });

    it('should return 503 when ADMIN_API_KEY not configured in production', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.ADMIN_API_KEY;
      const req = mockReq({ headers: { 'x-admin-api-key': 'some-key' } });
      const res = mockRes();
      const next = mockNext();

      requireAdminAuth(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(503);
    });
  });
});
