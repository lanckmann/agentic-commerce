/**
 * Test Setup (Vitest)
 * 
 * Configure mocks and environment for testing
 */

import { vi } from "vitest";

// Make vi available globally for compatibility
(globalThis as Record<string, unknown>).vi = vi;

// Mock environment variables
process.env.SHOPIFY_STORE_DOMAIN = 'test-store.myshopify.com';
process.env.SHOPIFY_ACCESS_TOKEN = 'shpat_test_token';
process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN = 'test_storefront_token';
process.env.SHOPIFY_STOREFRONT_TOKEN = 'test_storefront_token';
process.env.SHOPIFY_API_KEY = 'test_api_key';
process.env.SHOPIFY_API_SECRET = 'test_api_secret';
process.env.REDIS_HOST = 'localhost';
process.env.REDIS_PORT = '6379';
process.env.ANTHROPIC_API_KEY = 'test_anthropic_key';
process.env.OAUTH_APPROVED_CLIENT_IDS = 'chatgpt,claude,gemini';
process.env.OAUTH_ALLOWED_REDIRECT_URIS = 'https://chatgpt.com/callback';
process.env.ALLOWED_ORIGINS = 'https://chatgpt.com,https://claude.ai';
process.env.LOG_LEVEL = 'error';
process.env.NODE_ENV = 'test';
process.env.PII_ENCRYPTION_KEY = 'test-encryption-secret-for-unit-tests-only-32ch';
process.env.AUDIT_HMAC_SECRET = 'test-audit-hmac-secret-for-unit-tests-32ch';

// Global test utilities
export const mockShopifyProduct = {
  id: 'gid://shopify/Product/123456',
  title: 'Test Product',
  description: 'A test product for unit testing',
  handle: 'test-product',
  status: 'ACTIVE',
  vendor: 'Test Vendor',
  productType: 'Test Type',
  tags: ['test', 'sample'],
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  variants: [
    {
      id: 'gid://shopify/ProductVariant/789',
      title: 'Default',
      sku: 'TEST-001',
      price: '29.99',
      compareAtPrice: '39.99',
      inventoryQuantity: 100,
      availableForSale: true,
      selectedOptions: [{ name: 'Size', value: 'M' }],
    },
  ],
  metafields: [
    {
      namespace: 'custom',
      key: 'material',
      value: 'Cotton',
      type: 'single_line_text_field',
    },
  ],
  images: [
    {
      url: 'https://cdn.shopify.com/test-image.jpg',
      altText: 'Test image',
    },
  ],
};

export const mockMerchantDomain = 'test-store.myshopify.com';

// Note: Timeout is configured in vitest.config.ts
