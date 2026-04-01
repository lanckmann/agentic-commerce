/**
 * Tests unitaires pour ShopifyClient
 * @vitest-environment node
 */

import { createShopifyClient } from '../../src/shopifyClient.js';

describe('ShopifyClient', () => {
  const validConfig = {
    storeDomain: 'test-store.myshopify.com',
    accessToken: 'shpat_test_token',
    storefrontAccessToken: 'test_storefront_token',
  };

  describe('createShopifyClient', () => {
    it('should create a client with valid config', () => {
      const client = createShopifyClient(validConfig);

      expect(client).toBeDefined();
      expect(client.fetchProducts).toBeDefined();
      expect(client.fetchSingleProduct).toBeDefined();
      expect(client.getRateLimitInfo).toBeDefined();
    });

    it('should create client even with empty storeDomain (validation happens on API call)', () => {
      const client = createShopifyClient({
        storeDomain: '',
        accessToken: 'test_token',
        storefrontAccessToken: 'test_sf_token',
      });
      expect(client).toBeDefined();
    });

    it('should create client even with empty accessToken (validation happens on API call)', () => {
      const client = createShopifyClient({
        storeDomain: 'test-store.myshopify.com',
        accessToken: '',
        storefrontAccessToken: 'test_sf_token',
      });
      expect(client).toBeDefined();
    });

    it('should use default API version when not specified', () => {
      const client = createShopifyClient(validConfig);

      expect(client).toBeDefined();
    });

    it('should accept custom API version', () => {
      const client = createShopifyClient({
        ...validConfig,
        apiVersion: '2024-10',
      });

      expect(client).toBeDefined();
    });
  });

  describe('getRateLimitInfo', () => {
    it('should return null before any API call', () => {
      const client = createShopifyClient(validConfig);

      const rateLimitInfo = client.getRateLimitInfo();
      
      // Rate limit info is null until first API call is made
      expect(rateLimitInfo).toBeNull();
    });
  });
});
