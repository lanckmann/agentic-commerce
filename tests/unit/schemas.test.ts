/**
 * Tests unitaires pour les schémas Zod (MCP + A2A)
 *
 * Valide que les schémas acceptent les données correctes
 * et rejettent les données invalides.
 * @vitest-environment node
 */

import {
  SearchCatalogInputSchema,
  CreateCheckoutSessionInputSchema,
  CompleteCheckoutInputSchema,
  PaymentCredentialSchema,
  ListActivePromotionsInputSchema,
} from '../../src/schemas/mcp.schemas.js';

import {
  A2AMessageSchema,
  A2AResponseSchema,
  A2AIntentSchema,
} from '../../src/schemas/a2a.schemas.js';

// ============================================================
// MCP Schemas
// ============================================================

describe('MCP Schemas', () => {
  describe('SearchCatalogInputSchema', () => {
    it('should accept valid search params', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: 'test-store.myshopify.com',
        query: 'blue sneakers',
        max_results: 10,
      });
      expect(result.success).toBe(true);
    });

    it('should reject missing merchant_domain', () => {
      const result = SearchCatalogInputSchema.safeParse({
        query: 'blue sneakers',
      });
      expect(result.success).toBe(false);
    });

    it('should reject empty merchant_domain', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: '',
        query: 'shoes',
      });
      expect(result.success).toBe(false);
    });

    it('should reject empty query', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        query: '',
      });
      expect(result.success).toBe(false);
    });

    it('should reject max_results > 50', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        query: 'shoes',
        max_results: 100,
      });
      expect(result.success).toBe(false);
    });

    it('should reject max_results < 1', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        query: 'shoes',
        max_results: 0,
      });
      expect(result.success).toBe(false);
    });

    it('should default max_results to 10', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        query: 'shoes',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.max_results).toBe(10);
      }
    });

    it('should accept optional price filters', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        query: 'shoes',
        price_min: 10,
        price_max: 100,
      });
      expect(result.success).toBe(true);
    });

    it('should reject negative price_min', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        query: 'shoes',
        price_min: -5,
      });
      expect(result.success).toBe(false);
    });

    it('should default currency to USD', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        query: 'shoes',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.currency).toBe('USD');
      }
    });

    it('should reject invalid currency code length', () => {
      const result = SearchCatalogInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        query: 'shoes',
        currency: 'EURO',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('CreateCheckoutSessionInputSchema', () => {
    const validCheckout = {
      merchant_domain: 'test.myshopify.com',
      line_items: [
        { variant_id: 'gid://shopify/ProductVariant/123', quantity: 2 },
      ],
    };

    it('should accept valid checkout params', () => {
      const result = CreateCheckoutSessionInputSchema.safeParse(validCheckout);
      expect(result.success).toBe(true);
    });

    it('should reject empty line_items', () => {
      const result = CreateCheckoutSessionInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        line_items: [],
      });
      expect(result.success).toBe(false);
    });

    it('should reject quantity < 1', () => {
      const result = CreateCheckoutSessionInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        line_items: [
          { variant_id: 'gid://shopify/ProductVariant/123', quantity: 0 },
        ],
      });
      expect(result.success).toBe(false);
    });

    it('should reject quantity > 100', () => {
      const result = CreateCheckoutSessionInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        line_items: [
          { variant_id: 'gid://shopify/ProductVariant/123', quantity: 101 },
        ],
      });
      expect(result.success).toBe(false);
    });

    it('should accept multiple line items', () => {
      const result = CreateCheckoutSessionInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        line_items: [
          { variant_id: 'gid://shopify/ProductVariant/123', quantity: 1 },
          { variant_id: 'gid://shopify/ProductVariant/456', quantity: 3 },
        ],
      });
      expect(result.success).toBe(true);
    });

    it('should accept optional discount_codes', () => {
      const result = CreateCheckoutSessionInputSchema.safeParse({
        ...validCheckout,
        discount_codes: ['SAVE10', 'WELCOME'],
      });
      expect(result.success).toBe(true);
    });

    it('should reject more than 10 discount codes', () => {
      const result = CreateCheckoutSessionInputSchema.safeParse({
        ...validCheckout,
        discount_codes: Array(11).fill('CODE'),
      });
      expect(result.success).toBe(false);
    });

    it('should accept optional selling_plan_id on line items', () => {
      const result = CreateCheckoutSessionInputSchema.safeParse({
        merchant_domain: 'test.myshopify.com',
        line_items: [
          {
            variant_id: 'gid://shopify/ProductVariant/123',
            quantity: 1,
            selling_plan_id: 'gid://shopify/SellingPlan/1',
          },
        ],
      });
      expect(result.success).toBe(true);
    });
  });

  describe('PaymentCredentialSchema', () => {
    it('should accept valid shopify_payments credential', () => {
      const result = PaymentCredentialSchema.safeParse({
        token: 'pm_abc123',
        token_type: 'shopify_payments',
      });
      expect(result.success).toBe(true);
    });

    it('should accept valid ap2_mandate credential', () => {
      const result = PaymentCredentialSchema.safeParse({
        token: 'mandate_xyz',
        token_type: 'ap2_mandate',
        mandate_id: 'mandate-001',
      });
      expect(result.success).toBe(true);
    });

    it('should accept delegated credential', () => {
      const result = PaymentCredentialSchema.safeParse({
        token: 'del_token',
        token_type: 'delegated',
      });
      expect(result.success).toBe(true);
    });

    it('should reject empty token', () => {
      const result = PaymentCredentialSchema.safeParse({
        token: '',
        token_type: 'shopify_payments',
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid token_type', () => {
      const result = PaymentCredentialSchema.safeParse({
        token: 'abc',
        token_type: 'invalid_provider',
      });
      expect(result.success).toBe(false);
    });

    it('should reject token > 500 chars', () => {
      const result = PaymentCredentialSchema.safeParse({
        token: 'x'.repeat(501),
        token_type: 'shopify_payments',
      });
      expect(result.success).toBe(false);
    });

    it('should default token_type to ap2_mandate', () => {
      const result = PaymentCredentialSchema.safeParse({
        token: 'abc123',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.token_type).toBe('ap2_mandate');
      }
    });
  });

  describe('CompleteCheckoutInputSchema', () => {
    const validComplete = {
      merchant_domain: 'test.myshopify.com',
      checkout_id: 'gid://shopify/DraftOrder/456',
      credential: { token: 'pm_abc', token_type: 'shopify_payments' as const },
      idempotency_key: 'unique-key-123',
    };

    it('should accept valid complete checkout params', () => {
      const result = CompleteCheckoutInputSchema.safeParse(validComplete);
      expect(result.success).toBe(true);
    });

    it('should reject missing idempotency_key', () => {
      const { idempotency_key, ...noKey } = validComplete;
      const result = CompleteCheckoutInputSchema.safeParse(noKey);
      expect(result.success).toBe(false);
    });

    it('should reject empty idempotency_key', () => {
      const result = CompleteCheckoutInputSchema.safeParse({
        ...validComplete,
        idempotency_key: '',
      });
      expect(result.success).toBe(false);
    });

    it('should reject idempotency_key > 256 chars', () => {
      const result = CompleteCheckoutInputSchema.safeParse({
        ...validComplete,
        idempotency_key: 'x'.repeat(257),
      });
      expect(result.success).toBe(false);
    });

    it('should reject missing credential', () => {
      const { credential, ...noCred } = validComplete;
      const result = CompleteCheckoutInputSchema.safeParse(noCred);
      expect(result.success).toBe(false);
    });

    it('should reject missing checkout_id', () => {
      const { checkout_id, ...noId } = validComplete;
      const result = CompleteCheckoutInputSchema.safeParse(noId);
      expect(result.success).toBe(false);
    });
  });

  describe('ListActivePromotionsInputSchema', () => {
    it('should accept valid merchant_domain', () => {
      const result = ListActivePromotionsInputSchema.safeParse({
        merchant_domain: 'store.myshopify.com',
      });
      expect(result.success).toBe(true);
    });

    it('should reject empty merchant_domain', () => {
      const result = ListActivePromotionsInputSchema.safeParse({
        merchant_domain: '',
      });
      expect(result.success).toBe(false);
    });

    it('should reject missing merchant_domain', () => {
      const result = ListActivePromotionsInputSchema.safeParse({});
      expect(result.success).toBe(false);
    });
  });
});

// ============================================================
// A2A Schemas
// ============================================================

describe('A2A Schemas', () => {
  describe('A2AIntentSchema', () => {
    it('should accept VERIFY_COMPATIBILITY', () => {
      const result = A2AIntentSchema.safeParse('VERIFY_COMPATIBILITY');
      expect(result.success).toBe(true);
    });

    it('should accept REQUEST_HUMAN_HANDOFF', () => {
      const result = A2AIntentSchema.safeParse('REQUEST_HUMAN_HANDOFF');
      expect(result.success).toBe(true);
    });

    it('should reject unknown intent', () => {
      const result = A2AIntentSchema.safeParse('UNKNOWN_INTENT');
      expect(result.success).toBe(false);
    });
  });

  describe('A2AMessageSchema', () => {
    const validMessage = {
      message_id: 'msg-001',
      sender_agent_id: 'chatgpt-shopping-agent',
      intent: 'VERIFY_COMPATIBILITY' as const,
      payload: { product_id: 'prod-123' },
    };

    it('should accept valid A2A message', () => {
      const result = A2AMessageSchema.safeParse(validMessage);
      expect(result.success).toBe(true);
    });

    it('should accept message with optional timestamp', () => {
      const result = A2AMessageSchema.safeParse({
        ...validMessage,
        timestamp: '2026-03-27T10:00:00Z',
      });
      expect(result.success).toBe(true);
    });

    it('should accept message with correlation_id', () => {
      const result = A2AMessageSchema.safeParse({
        ...validMessage,
        correlation_id: 'corr-abc',
      });
      expect(result.success).toBe(true);
    });

    it('should reject missing message_id', () => {
      const { message_id, ...noId } = validMessage;
      const result = A2AMessageSchema.safeParse(noId);
      expect(result.success).toBe(false);
    });

    it('should reject empty sender_agent_id', () => {
      const result = A2AMessageSchema.safeParse({
        ...validMessage,
        sender_agent_id: '',
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid intent', () => {
      const result = A2AMessageSchema.safeParse({
        ...validMessage,
        intent: 'INVALID',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('A2AResponseSchema', () => {
    const validResponse = {
      message_id: 'resp-001',
      in_reply_to: 'msg-001',
      status: 'success' as const,
      intent: 'VERIFY_COMPATIBILITY' as const,
      result: { compatible: true, confidence: 0.95, reason: 'Same product line' },
      timestamp: '2026-03-27T10:00:00Z',
    };

    it('should accept valid A2A response', () => {
      const result = A2AResponseSchema.safeParse(validResponse);
      expect(result.success).toBe(true);
    });

    it('should accept error status', () => {
      const result = A2AResponseSchema.safeParse({
        ...validResponse,
        status: 'error',
      });
      expect(result.success).toBe(true);
    });

    it('should accept not_supported status', () => {
      const result = A2AResponseSchema.safeParse({
        ...validResponse,
        status: 'not_supported',
      });
      expect(result.success).toBe(true);
    });

    it('should reject invalid status', () => {
      const result = A2AResponseSchema.safeParse({
        ...validResponse,
        status: 'unknown',
      });
      expect(result.success).toBe(false);
    });

    it('should reject missing in_reply_to', () => {
      const { in_reply_to, ...noReply } = validResponse;
      const result = A2AResponseSchema.safeParse(noReply);
      expect(result.success).toBe(false);
    });
  });
});
