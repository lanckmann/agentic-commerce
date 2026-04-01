/**
 * Shopify Module Index
 * Single Responsibility: Re-export all Shopify modules
 */

// Types
export * from "./types.js";

// Queries
export * from "./queries.js";

// Mutations
export * from "./mutations.js";

// Client
export { ShopifyClient, ShopifyHttpError, createShopifyClient } from "./client.js";

// Re-export CircuitOpenError for consumer convenience
export { CircuitOpenError } from "../lib/circuitBreaker.js";
