/**
 * Shopify Client Module
 * Re-exports the ShopifyClient from the shopify directory for backward compatibility.
 * See src/shopify/ for individual module implementations.
 */

// Re-export everything from the modular shopify structure
export {
  // Types and constants
  DEFAULT_API_VERSION,
  MAX_RETRIES,
  INITIAL_RETRY_DELAY_MS,
  VARIANTS_PER_PAGE,
  PRODUCTS_PER_PAGE,
} from "./shopify/types.js";

export {
  // Queries
  PRODUCTS_QUERY,
  PRODUCT_VARIANTS_QUERY,
  SINGLE_PRODUCT_QUERY,
  CUSTOMER_QUERY,
  RECENT_ORDERS_QUERY,
  ACTIVE_SUBSCRIPTION_QUERY,
  getMetafieldIdentifiers,
} from "./shopify/queries.js";

export {
  // Mutations
  CART_CREATE_MUTATION,
  DRAFT_ORDER_COMPLETE_MUTATION,
  METAFIELDS_SET_MUTATION,
} from "./shopify/mutations.js";

export {
  // Client
  ShopifyClient,
  ShopifyHttpError,
  createShopifyClient,
} from "./shopify/client.js";

// Re-export for consumer convenience
export { CircuitOpenError } from "./lib/circuitBreaker.js";
