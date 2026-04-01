import { describe, it, expect } from "vitest";
import {
  ShopifyDomainSchema,
  LoginRequestSchema,
  OAuthSessionQuerySchema,
  CompleteAuthRequestSchema,
  validateShopDomain,
  PKCEChallengeSchema,
  StateParameterSchema,
} from "../auth.schemas.js";

describe("Auth Schemas", () => {
  describe("ShopifyDomainSchema", () => {
    it("accepts valid Shopify domains", () => {
      const validDomains = [
        "my-store.myshopify.com",
        "store123.myshopify.com",
        "a.myshopify.com",
        "test-shop-name.myshopify.com",
        "UPPERCASE.myshopify.com",
        "Mixed-Case123.myshopify.com",
        "a1b2c3.myshopify.com",
      ];

      validDomains.forEach((domain) => {
        const result = ShopifyDomainSchema.safeParse(domain);
        expect(result.success).toBe(true);
      });
    });

    it("rejects invalid Shopify domains", () => {
      const invalidDomains = [
        "my-store.shopify.com",
        "-my-store.myshopify.com",
        "my_store.myshopify.com",
        "my store.myshopify.com",
        "mystore.myshopify.com.extra",
        ".myshopify.com",
        "myshopify.com",
        "store@123.myshopify.com",
        "",
        "a".repeat(300) + ".myshopify.com",
      ];

      invalidDomains.forEach((domain) => {
        const result = ShopifyDomainSchema.safeParse(domain);
        expect(result.success).toBe(false);
      });
    });

    it("provides descriptive error message for invalid domains", () => {
      const result = ShopifyDomainSchema.safeParse("invalid-domain.com");
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain("your-store.myshopify.com");
      }
    });
  });

  describe("validateShopDomain helper", () => {
    it("returns valid: true for valid domains", () => {
      const result = validateShopDomain("valid-store.myshopify.com");
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("returns valid: false with error for invalid domains", () => {
      const result = validateShopDomain("invalid-domain.com");
      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe("LoginRequestSchema", () => {
    it("accepts valid login request", () => {
      const validRequest = {
        shop: "test-store.myshopify.com",
        auth_session: "abc123xyz",
      };
      const result = LoginRequestSchema.safeParse(validRequest);
      expect(result.success).toBe(true);
    });

    it("rejects missing shop domain", () => {
      const invalidRequest = {
        auth_session: "abc123xyz",
      };
      const result = LoginRequestSchema.safeParse(invalidRequest);
      expect(result.success).toBe(false);
    });

    it("rejects missing auth_session", () => {
      const invalidRequest = {
        shop: "test-store.myshopify.com",
      };
      const result = LoginRequestSchema.safeParse(invalidRequest);
      expect(result.success).toBe(false);
    });

    it("rejects empty auth_session", () => {
      const invalidRequest = {
        shop: "test-store.myshopify.com",
        auth_session: "",
      };
      const result = LoginRequestSchema.safeParse(invalidRequest);
      expect(result.success).toBe(false);
    });
  });

  describe("OAuthSessionQuerySchema", () => {
    it("accepts valid auth_session query parameter", () => {
      const validQuery = { auth_session: "session-id-123" };
      const result = OAuthSessionQuerySchema.safeParse(validQuery);
      expect(result.success).toBe(true);
    });

    it("rejects missing auth_session", () => {
      const invalidQuery = {};
      const result = OAuthSessionQuerySchema.safeParse(invalidQuery);
      expect(result.success).toBe(false);
    });

    it("rejects auth_session exceeding max length", () => {
      const invalidQuery = { auth_session: "a".repeat(300) };
      const result = OAuthSessionQuerySchema.safeParse(invalidQuery);
      expect(result.success).toBe(false);
    });
  });

  describe("CompleteAuthRequestSchema", () => {
    it("accepts valid complete auth request with customer_id", () => {
      const validRequest = {
        auth_session: "session-123",
        customer_id: "customer-456",
      };
      const result = CompleteAuthRequestSchema.safeParse(validRequest);
      expect(result.success).toBe(true);
    });

    it("accepts valid complete auth request with customer_token", () => {
      const validRequest = {
        auth_session: "session-123",
        customer_token: "token-789",
      };
      const result = CompleteAuthRequestSchema.safeParse(validRequest);
      expect(result.success).toBe(true);
    });

    it("accepts complete auth request with state parameter", () => {
      const validRequest = {
        auth_session: "session-123",
        customer_id: "customer-456",
        state: "state-abc",
      };
      const result = CompleteAuthRequestSchema.safeParse(validRequest);
      expect(result.success).toBe(true);
    });

    it("rejects missing auth_session", () => {
      const invalidRequest = {
        customer_id: "customer-456",
      };
      const result = CompleteAuthRequestSchema.safeParse(invalidRequest);
      expect(result.success).toBe(false);
    });
  });

  describe("PKCEChallengeSchema", () => {
    it("accepts valid PKCE challenge", () => {
      const validPKCE = {
        code_verifier: "a".repeat(43),
        code_challenge: "b".repeat(43),
        code_challenge_method: "S256",
      };
      const result = PKCEChallengeSchema.safeParse(validPKCE);
      expect(result.success).toBe(true);
    });

    it("rejects code_verifier shorter than 43 characters", () => {
      const invalidPKCE = {
        code_verifier: "short",
        code_challenge: "b".repeat(43),
        code_challenge_method: "S256",
      };
      const result = PKCEChallengeSchema.safeParse(invalidPKCE);
      expect(result.success).toBe(false);
    });

    it("rejects invalid code_challenge_method", () => {
      const invalidPKCE = {
        code_verifier: "a".repeat(43),
        code_challenge: "b".repeat(43),
        code_challenge_method: "plain",
      };
      const result = PKCEChallengeSchema.safeParse(invalidPKCE);
      expect(result.success).toBe(false);
    });

    it("only accepts S256 code_challenge_method", () => {
      const validPKCE = {
        code_verifier: "a".repeat(43),
        code_challenge: "b".repeat(43),
        code_challenge_method: "S256",
      };
      const result = PKCEChallengeSchema.safeParse(validPKCE);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.code_challenge_method).toBe("S256");
      }
    });
  });

  describe("StateParameterSchema", () => {
    it("accepts valid state parameter", () => {
      const validState = "a".repeat(32);
      const result = StateParameterSchema.safeParse(validState);
      expect(result.success).toBe(true);
    });

    it("rejects state shorter than 32 characters", () => {
      const shortState = "abc";
      const result = StateParameterSchema.safeParse(shortState);
      expect(result.success).toBe(false);
    });

    it("rejects state exceeding 512 characters", () => {
      const longState = "a".repeat(600);
      const result = StateParameterSchema.safeParse(longState);
      expect(result.success).toBe(false);
    });

    it("accepts URL-safe characters", () => {
      const validState = "abcABC123-._~" + "a".repeat(20);
      const result = StateParameterSchema.safeParse(validState);
      expect(result.success).toBe(true);
    });
  });
});
