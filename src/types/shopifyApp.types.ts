/**
 * Shopify App Type Definitions
 * 
 * Types for Shopify App SDK integration, session storage, and billing.
 */

/**
 * Shopify API version string literal type.
 * Update this when upgrading Shopify API versions.
 */
export type ShopifyApiVersion = 
  | "2024-01" | "2024-04" | "2024-07" | "2024-10"
  | "2025-01" | "2025-04" | "2025-07" | "2025-10";

/**
 * Billing interval for Shopify app subscriptions.
 */
export type BillingInterval = "EVERY_30_DAYS" | "ANNUAL";

/**
 * Billing plan configuration.
 */
export interface BillingPlan {
  amount: number;
  currencyCode: string;
  interval: BillingInterval;
  usageTerms?: string;
}

/**
 * Billing configuration map.
 */
export type BillingConfig = Record<string, BillingPlan>;

/**
 * Shopify session data structure.
 * This interface matches what the Shopify SDK expects.
 */
export interface ShopifySessionData {
  id: string;
  shop: string;
  state: string;
  isOnline: boolean;
  scope?: string;
  expires?: Date;
  accessToken?: string;
  onlineAccessInfo?: unknown;
}

/**
 * Session storage interface expected by Shopify App SDK.
 * Implementations must provide these methods.
 */
export interface ShopifySessionStorage {
  storeSession(session: ShopifySessionData): Promise<boolean>;
  loadSession(id: string): Promise<ShopifySessionData | undefined>;
  deleteSession(id: string): Promise<boolean>;
  deleteSessions(ids: string[]): Promise<boolean>;
  findSessionsByShop(shop: string): Promise<ShopifySessionData[]>;
}
