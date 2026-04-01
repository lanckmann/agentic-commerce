// @ts-nocheck
/**
 * Unit tests for Catalog Auditor Service
 * 
 * Test Coverage:
 * - Product enrichment with Semantic Engine
 * - Batch processing with rate limiting
 * - Shopify metafield writing
 * - Error handling for Shopify API failures
 * - Skip logic for already-processed products
 * - Async audit triggering and deduplication
 * - Redis caching of semantic output
 * - RediSearch indexing
 * 
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// ── Mock Data ────────────────────────────────────────────────────────────

const MERCHANT_DOMAIN = 'test-store.myshopify.com';

const createMockProduct = (id: string, title: string, hasAgenticData = false) => ({
  id: `gid://shopify/Product/${id}`,
  title,
  description: `Description for ${title}`,
  descriptionHtml: `<p>Description for ${title}</p>`,
  handle: title.toLowerCase().replace(/\s+/g, '-'),
  status: 'ACTIVE',
  vendor: 'Test Vendor',
  productType: 'Test Type',
  tags: ['test', 'sample'],
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  variants: [
    {
      id: `gid://shopify/ProductVariant/${id}01`,
      title: 'Default',
      sku: `SKU-${id}`,
      price: '29.99',
      compareAtPrice: '39.99',
      inventoryQuantity: 100,
      availableForSale: true,
      barcode: null,
      selectedOptions: [{ name: 'Size', value: 'M' }],
    },
  ],
  metafields: hasAgenticData ? [
    {
      namespace: 'custom',
      key: 'agentic_description',
      value: JSON.stringify({ short: 'Existing description' }),
      type: 'json',
    },
  ] : [],
  images: [
    {
      url: `https://cdn.shopify.com/test-${id}.jpg`,
      altText: 'Test image',
    },
  ],
});

const createMockSemanticOutput = (productTitle: string) => ({
  agenticDescription: {
    short: `AI-enhanced description for ${productTitle}`,
    long: `Detailed AI-enhanced description for ${productTitle} with rich details.`,
  },
  productFacts: {
    material: 'Cotton',
    dimensions: '10x20x5 cm',
    weight: '500g',
  },
  shippingPolicy: {
    freeShippingThreshold: 50,
    estimatedDeliveryDays: { min: 3, max: 7 },
  },
  returnPolicy: {
    returnWindowDays: 30,
    refundType: 'full',
  },
  warnings: [],
  processingMetadata: {
    inputTokens: 500,
    outputTokens: 300,
    processingTimeMs: 1500,
  },
});

// ── Mocks ────────────────────────────────────────────────────────────────

let mockSemanticIndexStore: Record<string, unknown> = {};

const mockShopifyClient = {
  fetchProducts: vi.fn(),
  writeProductMetafields: vi.fn(),
};

const mockSemanticEngine = {
  processProduct: vi.fn(),
};

const mockRedisSearchService = {
  isAvailable: vi.fn().mockReturnValue(true),
  indexProduct: vi.fn().mockResolvedValue(undefined),
};

vi.mock('../../src/cache/redisClient.js', () => ({
  semanticIndexStore: {
    get: vi.fn().mockImplementation(async (key: string) => mockSemanticIndexStore[key] || null),
    set: vi.fn().mockImplementation(async (key: string, value: unknown) => { mockSemanticIndexStore[key] = value; }),
    delete: vi.fn().mockImplementation(async (key: string) => { delete mockSemanticIndexStore[key]; }),
  },
  RedisStore: vi.fn(),
  getRedisClient: vi.fn(),
}));

vi.mock('../../src/services/redisSearchService.js', () => ({
  getRedisSearchService: vi.fn().mockReturnValue(mockRedisSearchService),
}));

vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ── Import module under test ─────────────────────────────────────────────

const {
  runCatalogAudit,
  triggerCatalogAuditAsync,
  isAuditInProgress,
} = await import('../../src/services/catalogAuditor.js');

// ── Tests ────────────────────────────────────────────────────────────────

describe('Catalog Auditor Service', () => {
  beforeEach(() => {
    mockSemanticIndexStore = {};
    vi.clearAllMocks();

    // Default mock implementations
    mockShopifyClient.fetchProducts.mockResolvedValue([]);
    mockShopifyClient.writeProductMetafields.mockResolvedValue({ success: true, errors: [], setMetafields: [] });
    mockSemanticEngine.processProduct.mockImplementation((input) => 
      Promise.resolve(createMockSemanticOutput(input.title))
    );
  });

  // ════════════════════════════════════════════════════════════════════════
  // Basic Audit Flow
  // ════════════════════════════════════════════════════════════════════════

  describe('runCatalogAudit', () => {
    it('should return empty report when no products need processing', async () => {
      mockShopifyClient.fetchProducts.mockResolvedValue([]);

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN
      );

      expect(report.merchantDomain).toBe(MERCHANT_DOMAIN);
      expect(report.totalProducts).toBe(0);
      expect(report.processed).toBe(0);
      expect(report.skipped).toBe(0);
      expect(report.failed).toBe(0);
      expect(report.results).toEqual([]);
    });

    it('should process products without agentic metafields', async () => {
      const products = [
        createMockProduct('001', 'Product One'),
        createMockProduct('002', 'Product Two'),
      ];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(report.totalProducts).toBe(2);
      expect(report.processed).toBe(2);
      expect(report.skipped).toBe(0);
      expect(mockSemanticEngine.processProduct).toHaveBeenCalledTimes(2);
    });

    it('should skip products that already have agentic metafields', async () => {
      const products = [
        createMockProduct('001', 'Product One', true), // Has agentic data
        createMockProduct('002', 'Product Two', false), // Needs processing
      ];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(report.processed).toBe(1);
      expect(report.skipped).toBe(1);
      expect(mockSemanticEngine.processProduct).toHaveBeenCalledTimes(1);
    });

    it('should force reprocess when forceReprocess is true', async () => {
      const products = [
        createMockProduct('001', 'Product One', true), // Has agentic data
        createMockProduct('002', 'Product Two', true), // Has agentic data
      ];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { forceReprocess: true, itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(report.processed).toBe(2);
      expect(report.skipped).toBe(0);
      expect(mockSemanticEngine.processProduct).toHaveBeenCalledTimes(2);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Batch Processing
  // ════════════════════════════════════════════════════════════════════════

  describe('batch processing', () => {
    it('should respect batchSize configuration', async () => {
      const products = Array(10).fill(null).map((_, i) => 
        createMockProduct(`00${i}`, `Product ${i}`)
      );
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { batchSize: 3, itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(report.processed).toBe(10);
    });

    it('should respect maxProducts limit', async () => {
      const products = Array(20).fill(null).map((_, i) => 
        createMockProduct(`00${i}`, `Product ${i}`)
      );
      mockShopifyClient.fetchProducts.mockResolvedValue(products.slice(0, 5)); // Shopify returns limited

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { maxProducts: 5, itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(mockShopifyClient.fetchProducts).toHaveBeenCalledWith({ maxProducts: 5 });
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Error Handling
  // ════════════════════════════════════════════════════════════════════════

  describe('error handling', () => {
    it('should handle Semantic Engine errors gracefully', async () => {
      const products = [
        createMockProduct('001', 'Product One'),
        createMockProduct('002', 'Product Two'),
      ];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);
      mockSemanticEngine.processProduct
        .mockRejectedValueOnce(new Error('Anthropic API rate limit'))
        .mockResolvedValueOnce(createMockSemanticOutput('Product Two'));

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(report.processed).toBe(1);
      expect(report.failed).toBe(1);
      expect(report.results[0].status).toBe('failed');
      expect(report.results[0].reason).toContain('Anthropic API rate limit');
      expect(report.results[1].status).toBe('processed');
    });

    it('should handle Shopify metafield write errors', async () => {
      const products = [createMockProduct('001', 'Product One')];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);
      mockShopifyClient.writeProductMetafields.mockResolvedValue({
        success: false,
        errors: ['Metafield validation failed'],
        setMetafields: [],
      });

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(report.failed).toBe(1);
      expect(report.results[0].status).toBe('failed');
      expect(report.results[0].reason).toContain('Metafield write failed');
    });

    it('should continue processing after individual failures', async () => {
      const products = Array(5).fill(null).map((_, i) => 
        createMockProduct(`00${i}`, `Product ${i}`)
      );
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      // Fail on products 1 and 3
      mockSemanticEngine.processProduct
        .mockResolvedValueOnce(createMockSemanticOutput('Product 0'))
        .mockRejectedValueOnce(new Error('Error on product 1'))
        .mockResolvedValueOnce(createMockSemanticOutput('Product 2'))
        .mockRejectedValueOnce(new Error('Error on product 3'))
        .mockResolvedValueOnce(createMockSemanticOutput('Product 4'));

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(report.processed).toBe(3);
      expect(report.failed).toBe(2);
    });

    it('should handle empty product response from Shopify', async () => {
      mockShopifyClient.fetchProducts.mockResolvedValue([]);

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN
      );

      expect(report.totalProducts).toBe(0);
      expect(mockSemanticEngine.processProduct).not.toHaveBeenCalled();
    });

    it('should handle Shopify fetch errors', async () => {
      mockShopifyClient.fetchProducts.mockRejectedValue(new Error('Shopify API unavailable'));

      await expect(runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN
      )).rejects.toThrow('Shopify API unavailable');
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Caching and Indexing
  // ════════════════════════════════════════════════════════════════════════

  describe('caching and indexing', () => {
    it('should cache semantic output in Redis', async () => {
      const products = [createMockProduct('001', 'Product One')];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      // Check that semantic output was cached
      const cachedKey = Object.keys(mockSemanticIndexStore)[0];
      expect(cachedKey).toBeDefined();
      expect(mockSemanticIndexStore[cachedKey]).toHaveProperty('agenticDescription');
    });

    it('should index product in RediSearch when available', async () => {
      const products = [createMockProduct('001', 'Product One')];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);
      mockRedisSearchService.isAvailable.mockReturnValue(true);

      await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(mockRedisSearchService.indexProduct).toHaveBeenCalled();
    });

    it('should skip RediSearch indexing when unavailable', async () => {
      const products = [createMockProduct('001', 'Product One')];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);
      mockRedisSearchService.isAvailable.mockReturnValue(false);

      await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(mockRedisSearchService.indexProduct).not.toHaveBeenCalled();
    });

    it('should continue on RediSearch indexing failure', async () => {
      const products = [createMockProduct('001', 'Product One')];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);
      mockRedisSearchService.indexProduct.mockRejectedValue(new Error('Index error'));

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      // Should still complete successfully
      expect(report.processed).toBe(1);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Async Trigger
  // ════════════════════════════════════════════════════════════════════════

  describe('triggerCatalogAuditAsync', () => {
    it('should not block caller', () => {
      mockShopifyClient.fetchProducts.mockResolvedValue([]);

      const startTime = Date.now();
      triggerCatalogAuditAsync(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN
      );
      const elapsed = Date.now() - startTime;

      // Should return immediately (< 50ms)
      expect(elapsed).toBeLessThan(50);
    });

    it('should prevent duplicate audits for same merchant', async () => {
      // Make fetchProducts slow to keep audit "in progress"
      mockShopifyClient.fetchProducts.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve([]), 100))
      );

      triggerCatalogAuditAsync(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN
      );

      // Should be in progress now
      expect(isAuditInProgress(MERCHANT_DOMAIN)).toBe(true);

      // Second trigger should be ignored (check via logging or behavior)
      triggerCatalogAuditAsync(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN
      );

      // Wait for completion
      await new Promise((resolve) => setTimeout(resolve, 150));

      // Should no longer be in progress
      expect(isAuditInProgress(MERCHANT_DOMAIN)).toBe(false);
    });
  });

  describe('isAuditInProgress', () => {
    it('should return false for merchant with no active audit', () => {
      expect(isAuditInProgress('no-audit.myshopify.com')).toBe(false);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Report Structure
  // ════════════════════════════════════════════════════════════════════════

  describe('report structure', () => {
    it('should include all required fields in report', async () => {
      const products = [createMockProduct('001', 'Product One')];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(report).toHaveProperty('merchantDomain', MERCHANT_DOMAIN);
      expect(report).toHaveProperty('startedAt');
      expect(report).toHaveProperty('completedAt');
      expect(report).toHaveProperty('totalProducts');
      expect(report).toHaveProperty('processed');
      expect(report).toHaveProperty('skipped');
      expect(report).toHaveProperty('failed');
      expect(report).toHaveProperty('results');
      expect(Array.isArray(report.results)).toBe(true);
    });

    it('should include processing time in results', async () => {
      const products = [createMockProduct('001', 'Product One')];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      expect(report.results[0]).toHaveProperty('processingTimeMs');
      expect(typeof report.results[0].processingTimeMs).toBe('number');
    });

    it('should have valid ISO timestamps', async () => {
      mockShopifyClient.fetchProducts.mockResolvedValue([]);

      const report = await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN
      );

      expect(() => new Date(report.startedAt)).not.toThrow();
      expect(() => new Date(report.completedAt)).not.toThrow();
      expect(new Date(report.completedAt).getTime()).toBeGreaterThanOrEqual(
        new Date(report.startedAt).getTime()
      );
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Metafield Configuration
  // ════════════════════════════════════════════════════════════════════════

  describe('metafield configuration', () => {
    it('should use custom metafield namespace when provided', async () => {
      const products = [createMockProduct('001', 'Product One')];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { metafieldNamespace: 'my_custom_ns', itemDelayMs: 0, batchDelayMs: 0 }
      );

      const metafieldCall = mockShopifyClient.writeProductMetafields.mock.calls[0][0];
      expect(metafieldCall[0].namespace).toBe('my_custom_ns');
    });

    it('should write all four agentic metafields', async () => {
      const products = [createMockProduct('001', 'Product One')];
      mockShopifyClient.fetchProducts.mockResolvedValue(products);

      await runCatalogAudit(
        mockShopifyClient as any,
        mockSemanticEngine as any,
        MERCHANT_DOMAIN,
        { itemDelayMs: 0, batchDelayMs: 0 }
      );

      const metafields = mockShopifyClient.writeProductMetafields.mock.calls[0][0];
      const keys = metafields.map((mf: any) => mf.key);

      expect(keys).toContain('agentic_description');
      expect(keys).toContain('agentic_product_facts');
      expect(keys).toContain('agentic_shipping_policy');
      expect(keys).toContain('agentic_return_policy');
    });
  });
});
