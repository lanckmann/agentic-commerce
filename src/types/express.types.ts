/**
 * Express Type Extensions
 * 
 * Augments Express types with Shopify and merchant-specific locals.
 */

import type { Response } from "express";

/**
 * Shopify session data stored in res.locals by Shopify App middleware.
 */
export interface ShopifySession {
  shop: string;
  accessToken?: string;
  scope?: string;
  isOnline?: boolean;
  state?: string;
  expires?: Date;
}

/**
 * Shopify context stored in res.locals by @shopify/shopify-app-express.
 */
export interface ShopifyLocals {
  session?: ShopifySession;
}

/**
 * Extended res.locals with Shopify and merchant context.
 */
export interface MerchantLocals {
  shopify?: ShopifyLocals;
  merchantShop?: string;
}

/**
 * Type guard to check if locals has Shopify session.
 */
export function hasShopifySession(locals: unknown): locals is MerchantLocals & { shopify: { session: ShopifySession } } {
  return (
    typeof locals === "object" &&
    locals !== null &&
    "shopify" in locals &&
    typeof (locals as MerchantLocals).shopify === "object" &&
    (locals as MerchantLocals).shopify !== null &&
    "session" in (locals as MerchantLocals).shopify! &&
    typeof (locals as MerchantLocals).shopify!.session === "object"
  );
}

/**
 * Type guard to check if locals has merchantShop.
 */
export function hasMerchantShop(locals: unknown): locals is MerchantLocals & { merchantShop: string } {
  return (
    typeof locals === "object" &&
    locals !== null &&
    "merchantShop" in locals &&
    typeof (locals as MerchantLocals).merchantShop === "string"
  );
}

/**
 * Type-safe accessor for merchant shop from res.locals.
 * Returns undefined if not set.
 */
export function getMerchantShop(res: Response): string | undefined {
  const locals = res.locals as MerchantLocals;
  return locals.merchantShop;
}

/**
 * Type-safe accessor for Shopify session shop from res.locals.
 * Returns undefined if not set.
 */
export function getShopifySessionShop(res: Response): string | undefined {
  const locals = res.locals as MerchantLocals;
  return locals.shopify?.session?.shop;
}
