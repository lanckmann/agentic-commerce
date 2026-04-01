/**
 * Shopify Types Module
 * Single Responsibility: Shopify-specific type definitions for the client
 */

// Re-export core types from the main types file
export type {
  ShopifyConfig,
  Product,
  ProductVariant,
  Metafield,
  GraphQLResponse,
  RateLimitInfo,
  RawVariantNode,
  ProductsQueryResponse,
  ProductVariantsQueryResponse,
  SingleProductQueryResponse,
  CartLineInput,
  CartResponse,
  CartCreateResponse,
  CheckoutCompleteInput,
  MetafieldInput,
  MetafieldsSetResponse,
} from "../types/shopify.types.js";

// Client-specific types
export const DEFAULT_API_VERSION = "2025-01";
export const MAX_RETRIES = 5;
export const INITIAL_RETRY_DELAY_MS = 1000;
export const VARIANTS_PER_PAGE = 250;
export const PRODUCTS_PER_PAGE = 50;
