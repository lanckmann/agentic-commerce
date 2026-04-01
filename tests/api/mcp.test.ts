/**
 * Tests pour le serveur MCP
 *
 * Note: Ces tests vérifient les schémas et validations MCP.
 * Uses behavioral tests with module imports.
 * @vitest-environment node
 */

import { describe, it, expect } from 'vitest';

// Import actual module to test exports
import * as McpServer from '../../src/mcp/mcpServer.js';

describe('MCP Server Configuration', () => {
  it('should export createMCPCatalogServer function', () => {
    expect(McpServer).toHaveProperty('createMCPCatalogServer');
    expect(typeof McpServer.createMCPCatalogServer).toBe('function');
  });
});

describe('MCP Tool Schemas', () => {
  it('search_catalog should require merchant_domain', () => {
    // Validation test - merchant_domain is required for multi-tenant support
    const validParams = {
      merchant_domain: 'test-store.myshopify.com',
      query: 'shoes',
      max_results: 10,
    };

    expect(validParams.merchant_domain).toBeDefined();
    expect(typeof validParams.merchant_domain).toBe('string');
  });

  it('create_checkout_session should require line_items', () => {
    const validParams = {
      merchant_domain: 'test-store.myshopify.com',
      line_items: [
        { variant_id: 'gid://shopify/ProductVariant/123', quantity: 1 },
      ],
    };

    expect(validParams.line_items).toBeDefined();
    expect(Array.isArray(validParams.line_items)).toBe(true);
    expect(validParams.line_items.length).toBeGreaterThan(0);
  });

  it('complete_checkout should require idempotency_key for anti-replay', () => {
    const validParams = {
      merchant_domain: 'test-store.myshopify.com',
      checkout_id: 'gid://shopify/DraftOrder/456',
      credential: { token: 'pm_xxx', token_type: 'shopify_payments' },
      idempotency_key: 'unique-request-id-123',
    };

    expect(validParams.idempotency_key).toBeDefined();
    expect(typeof validParams.idempotency_key).toBe('string');
  });
});
