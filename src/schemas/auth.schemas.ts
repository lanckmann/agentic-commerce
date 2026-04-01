/**
 * Zod Validation Schemas for Authentication
 * 
 * Validates login, OAuth, and merchant authentication requests.
 */

import { z } from "zod";

// ── Shop Domain Validation ──────────────────────────────────────────
// Regex: ^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$

export const ShopifyDomainSchema = z
  .string()
  .min(1, "Shop domain is required")
  .max(255, "Shop domain is too long")
  .regex(
    /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/,
    "Invalid Shopify domain format. Must be like: your-store.myshopify.com"
  );

// ── Login Request Schema ──────────────────────────────────────────────

export const LoginRequestSchema = z.object({
  shop: ShopifyDomainSchema,
  auth_session: z.string().min(1, "Auth session is required").max(255),
});

// ── OAuth Session Query Schema ──────────────────────────────────────

export const OAuthSessionQuerySchema = z.object({
  auth_session: z.string().min(1, "Auth session parameter is required").max(255),
});

// ── Complete Auth Request Schema ──────────────────────────────────────

export const CompleteAuthRequestSchema = z.object({
  auth_session: z.string().min(1, "Auth session is required").max(255),
  customer_id: z.string().min(1).max(255).optional(),
  customer_token: z.string().min(1).max(2048).optional(),
  state: z.string().max(255).optional(),
});

// ── Login Response Types ──────────────────────────────────────────────

export interface LoginSessionResponse {
  session_id: string;
  shop: string;
  redirect_uri: string;
  scope: string;
  state?: string;
  code_challenge?: string;
  expires_at: string;
}

export interface LoginErrorResponse {
  error: string;
  error_description: string;
  error_code?: "INVALID_DOMAIN" | "RATE_LIMIT_EXCEEDED" | "SESSION_EXPIRED" | "SESSION_NOT_FOUND" | "INTERNAL_ERROR";
}

// ── Validation Helper ──────────────────────────────────────────────────

export function validateShopDomain(domain: string): { valid: boolean; error?: string } {
  const result = ShopifyDomainSchema.safeParse(domain);
  if (result.success) {
    return { valid: true };
  }
  return {
    valid: false,
    error: result.error.issues[0]?.message || "Invalid domain format",
  };
}

// ── PKCE Utilities ──────────────────────────────────────────────────────

export const PKCEChallengeSchema = z.object({
  code_verifier: z.string().min(43).max(128).regex(/^[A-Za-z0-9\-._~]+$/, "Invalid code_verifier format"),
  code_challenge: z.string().min(43).max(128),
  code_challenge_method: z.enum(["S256"]),
});

export const StateParameterSchema = z
  .string()
  .min(32, "State must be at least 32 characters")
  .max(512, "State is too long")
  .regex(/^[A-Za-z0-9\-._~]+$/, "Invalid state format");
