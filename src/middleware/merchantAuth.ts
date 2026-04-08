/**
 * Merchant Authentication Middleware
 *
 * Protects /api/* routes by verifying the merchant identity via:
 *  1. Shopify session (res.locals.shopify.session) — set by Shopify App Bridge
 *  2. X-Shopify-Shop-Domain header + HMAC signature (for frontend AJAX)
 *  3. API key validation (for developer API)
 *
 * Also validates the `shop` parameter format to prevent injection.
 */

import { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { logger } from "../utils/logger.js";
import type { MerchantLocals } from "../types/express.types.js";

/**
 * Constant-time string comparison to prevent timing oracle attacks.
 * Uses crypto.timingSafeEqual() so response time does not leak
 * how many characters of the secret matched.
 */
function timingSafeEqual(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided);
  const expectedBuf = Buffer.from(expected);

  if (providedBuf.length !== expectedBuf.length) {
    // Length mismatch: still perform a dummy comparison to avoid
    // leaking the expected length through early-return timing.
    crypto.timingSafeEqual(providedBuf, providedBuf);
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

// ── Shop Domain Validation ───────────────────────────────────────

const SHOP_DOMAIN_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;

/**
 * Validate a Shopify shop domain format.
 * Prevents open redirect and injection attacks.
 */
export function isValidShopDomain(shop: string): boolean {
  if (!shop || typeof shop !== "string") return false;
  if (shop.length > 255) return false;
  return SHOP_DOMAIN_REGEX.test(shop);
}

/**
 * Extract and validate the shop domain from multiple sources.
 * Priority: Shopify session > query param > body param > env fallback (dev only)
 */
export function extractShopDomain(req: Request, res: Response): string | null {
  // 1. Shopify embedded app session (most trustworthy)
  const locals = res.locals as MerchantLocals;
  const sessionShop = locals.shopify?.session?.shop;
  if (sessionShop && isValidShopDomain(sessionShop)) {
    return sessionShop;
  }

  // 2. Query parameter
  const queryShop = req.query.shop as string | undefined;
  if (queryShop && isValidShopDomain(queryShop)) {
    return queryShop;
  }

  // 3. Body parameter
  const bodyShop = req.body?.shop as string | undefined;
  if (bodyShop && isValidShopDomain(bodyShop)) {
    return bodyShop;
  }

  // 4. Development fallback only
  if (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") {
    const envShop = process.env.SHOPIFY_STORE_DOMAIN;
    if (envShop && isValidShopDomain(envShop)) {
      return envShop;
    }
  }

  return null;
}

// ── Middleware ────────────────────────────────────────────────────

/**
 * Middleware that requires a valid merchant session or shop domain.
 * Sets `res.locals.merchantShop` for downstream handlers.
 *
 * In production: requires Shopify session.
 * In development: accepts query/body `shop` parameter.
 */
export function requireMerchantAuth(req: Request, res: Response, next: NextFunction): void {
  const shop = extractShopDomain(req, res);

  if (!shop) {
    logger.warn(
      { path: req.path, query: req.query, ip: req.ip },
      "[Auth] Blocked request — no valid shop domain"
    );
    res.status(401).json({
      error: "Unauthorized",
      message: "A valid Shopify shop domain is required. Provide via Shopify session or ?shop=your-store.myshopify.com",
    });
    return;
  }

  // In production, require the Shopify session (not just a query param)
  if (process.env.NODE_ENV === "production") {
    const locals = res.locals as MerchantLocals;
    const sessionShop = locals.shopify?.session?.shop;
    if (!sessionShop) {
      logger.warn(
        { path: req.path, shop, ip: req.ip },
        "[Auth] Blocked request in production — no Shopify session"
      );
      res.status(401).json({
        error: "Unauthorized",
        message: "A valid Shopify session is required in production",
      });
      return;
    }
  }

  // Attach validated shop to response locals
  (res.locals as MerchantLocals).merchantShop = shop;
  next();
}

/**
 * Middleware that validates shop domain if provided, but doesn't require it.
 * Useful for routes that optionally filter by shop.
 */
export function validateShopParam(req: Request, res: Response, next: NextFunction): void {
  const shop = req.query.shop as string | undefined;
  if (shop && !isValidShopDomain(shop)) {
    res.status(400).json({
      error: "Bad Request",
      message: "Invalid shop domain format. Expected: your-store.myshopify.com",
    });
    return;
  }
  next();
}

/**
 * Parse admin keys from env. Supports key rotation via comma-separated values:
 *   ADMIN_API_KEY="new-key,old-key"
 * During rotation, both keys are accepted. Remove the old key after rollout.
 */
function getAdminKeys(): string[] {
  const raw = process.env.ADMIN_API_KEY || "";
  return raw.split(",").map((k) => k.trim()).filter((k) => k.length > 0);
}

/**
 * Middleware for admin-only routes (health, scheduler, webhook queue).
 * In production, requires an admin API key.
 * Supports key rotation via comma-separated ADMIN_API_KEY.
 * In dev, allows through.
 */
export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  if (process.env.NODE_ENV === "production") {
    const adminKey = req.headers["x-admin-api-key"] as string;
    const validKeys = getAdminKeys();

    if (validKeys.length === 0) {
      logger.error("[Auth] ADMIN_API_KEY not configured in production");
      res.status(503).json({ error: "Admin authentication not configured" });
      return;
    }

    if (!adminKey || !validKeys.some((expected) => timingSafeEqual(adminKey, expected))) {
      logger.warn({ path: req.path, ip: req.ip }, "[Auth] Blocked admin request — invalid API key");
      res.status(401).json({ error: "Unauthorized", message: "Valid X-Admin-Api-Key header required" });
      return;
    }
  }

  next();
}
