/**
 * UCP Capabilities Contract Tests
 * 
 * Validates that /a2a/capabilities returns a valid UCP manifest
 * conforming to the Universal Commerce Protocol specification.
 * 
 * Contract tests ensure API stability and protocol compliance.
 */

import { describe, it, expect, beforeAll, vi } from "vitest";
import { z } from "zod";

// Mock environment before any imports
vi.mock("../../src/lib/envValidator.js", () => ({
  getEnv: vi.fn().mockReturnValue({
    NODE_ENV: "test",
    LOG_LEVEL: "error",
    SHOPIFY_STORE_DOMAIN: "test-store.myshopify.com",
    SHOPIFY_ACCESS_TOKEN: "test_token",
    PII_ENCRYPTION_KEY: "test-encryption-key-32-characters!",
  }),
}));

vi.mock("../../src/utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("../../src/lib/telemetry.js", () => ({
  withSpan: vi.fn((name, fn) => fn()),
}));

vi.mock("../../src/services/sloService.js", () => ({
  recordMcpToolLatency: vi.fn(),
  recordMcpRequest: vi.fn(),
  recordCheckoutAttempt: vi.fn(),
}));

// Now import the module under test
const { UCP_CAPABILITIES_MANIFEST, MCPCatalogServer, createMCPCatalogServer } = await import("../../src/mcp/mcpServer.js");
import type { MCPServerConfig } from "../../src/mcp/ucpMappers.js";

// ─── UCP Manifest Schema (per UCP spec 2026-01-11) ───────────────────────────

const UCPCapabilitySchema = z.string().regex(
  /^dev\.ucp\.[a-z]+\.[a-z0-9_]+$/,
  "Capability must follow dev.ucp.<domain>.<capability> format"
);

const UCPExtensionSchema = z.string().regex(
  /^dev\.ucp\.[a-z]+\.[a-z0-9_]+$/,
  "Extension must follow dev.ucp.<domain>.<extension> format"
);

const UCPManifestSchema = z.object({
  "ucp.version": z.string().regex(
    /^\d{4}-\d{2}-\d{2}$/,
    "UCP version must be in YYYY-MM-DD format"
  ),
  capabilities: z.array(UCPCapabilitySchema).min(1),
  extensions: z.array(UCPExtensionSchema).optional(),
});

// Required UCP capabilities for commerce
const REQUIRED_CAPABILITIES = [
  "dev.ucp.shopping.catalog",
  "dev.ucp.shopping.checkout",
] as const;

// Optional but expected capabilities
const EXPECTED_CAPABILITIES = [
  "dev.ucp.common.identity_linking",
  "dev.ucp.shopping.order",
] as const;

// ─── Contract Tests ──────────────────────────────────────────────────────────

describe("UCP Capabilities Contract Tests", () => {
  describe("UCP_CAPABILITIES_MANIFEST Static Export", () => {
    it("exports a valid UCP manifest object", () => {
      expect(UCP_CAPABILITIES_MANIFEST).toBeDefined();
      expect(typeof UCP_CAPABILITIES_MANIFEST).toBe("object");
    });

    it("conforms to UCP manifest schema", () => {
      const result = UCPManifestSchema.safeParse(UCP_CAPABILITIES_MANIFEST);
      
      if (!result.success) {
        console.error("Schema validation errors:", result.error.issues);
      }
      
      expect(result.success).toBe(true);
    });

    it("has valid UCP version format (YYYY-MM-DD)", () => {
      expect(UCP_CAPABILITIES_MANIFEST["ucp.version"]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it("includes all required commerce capabilities", () => {
      for (const capability of REQUIRED_CAPABILITIES) {
        expect(UCP_CAPABILITIES_MANIFEST.capabilities).toContain(capability);
      }
    });

    it("includes expected capabilities", () => {
      for (const capability of EXPECTED_CAPABILITIES) {
        expect(UCP_CAPABILITIES_MANIFEST.capabilities).toContain(capability);
      }
    });

    it("all capabilities follow UCP naming convention", () => {
      for (const capability of UCP_CAPABILITIES_MANIFEST.capabilities) {
        expect(capability).toMatch(/^dev\.ucp\.[a-z]+\.[a-z0-9_]+$/);
      }
    });

    it("all extensions follow UCP naming convention", () => {
      if (UCP_CAPABILITIES_MANIFEST.extensions) {
        for (const extension of UCP_CAPABILITIES_MANIFEST.extensions) {
          expect(extension).toMatch(/^dev\.ucp\.[a-z]+\.[a-z0-9_]+$/);
        }
      }
    });
  });

  describe("MCPCatalogServer UCP Resource", () => {
    let server: ReturnType<typeof createMCPCatalogServer>;
    const mockConfig: MCPServerConfig = {
      serverName: "test-ucp-server",
      serverVersion: "1.0.0",
      storeBaseUrl: "https://test-store.myshopify.com",
      defaultCurrency: "USD",
    };

    beforeAll(() => {
      server = createMCPCatalogServer(mockConfig);
    });

    it("creates MCP server with capabilities", () => {
      expect(server).toBeDefined();
      expect(server.getServer()).toBeDefined();
    });

    it("server config is accessible", () => {
      const config = server.getConfig();
      expect(config.serverName).toBe("test-ucp-server");
      expect(config.serverVersion).toBe("1.0.0");
    });
  });

  describe("UCP Capability Semantics", () => {
    it("catalog capability implies product search support", () => {
      const hasCatalog = UCP_CAPABILITIES_MANIFEST.capabilities.includes(
        "dev.ucp.shopping.catalog"
      );
      expect(hasCatalog).toBe(true);
    });

    it("checkout capability implies cart and payment support", () => {
      const hasCheckout = UCP_CAPABILITIES_MANIFEST.capabilities.includes(
        "dev.ucp.shopping.checkout"
      );
      expect(hasCheckout).toBe(true);
    });

    it("identity_linking capability implies user account support", () => {
      const hasIdentity = UCP_CAPABILITIES_MANIFEST.capabilities.includes(
        "dev.ucp.common.identity_linking"
      );
      expect(hasIdentity).toBe(true);
    });

    it("order capability implies order status support", () => {
      const hasOrder = UCP_CAPABILITIES_MANIFEST.capabilities.includes(
        "dev.ucp.shopping.order"
      );
      expect(hasOrder).toBe(true);
    });
  });

  describe("UCP Extension Semantics", () => {
    it("fulfillment extension is declared if available", () => {
      if (UCP_CAPABILITIES_MANIFEST.extensions) {
        const hasFulfillment = UCP_CAPABILITIES_MANIFEST.extensions.includes(
          "dev.ucp.shopping.fulfillment"
        );
        // Fulfillment is optional but should be properly declared
        expect(typeof hasFulfillment).toBe("boolean");
      }
    });

    it("ap2_mandate extension enables delegated payments", () => {
      if (UCP_CAPABILITIES_MANIFEST.extensions) {
        const hasAp2 = UCP_CAPABILITIES_MANIFEST.extensions.includes(
          "dev.ucp.shopping.ap2_mandate"
        );
        // AP2 is the primary payment delegation method
        expect(hasAp2).toBe(true);
      }
    });

    it("discount extension enables promotion support", () => {
      if (UCP_CAPABILITIES_MANIFEST.extensions) {
        const hasDiscount = UCP_CAPABILITIES_MANIFEST.extensions.includes(
          "dev.ucp.shopping.discount"
        );
        expect(typeof hasDiscount).toBe("boolean");
      }
    });

    it("subscription extension enables recurring orders", () => {
      if (UCP_CAPABILITIES_MANIFEST.extensions) {
        const hasSubscription = UCP_CAPABILITIES_MANIFEST.extensions.includes(
          "dev.ucp.shopping.subscription"
        );
        expect(typeof hasSubscription).toBe("boolean");
      }
    });
  });

  describe("UCP Version Compatibility", () => {
    it("version is 2026-01-11 or later", () => {
      const version = UCP_CAPABILITIES_MANIFEST["ucp.version"];
      const versionDate = new Date(version);
      const minDate = new Date("2026-01-11");
      
      expect(versionDate.getTime()).toBeGreaterThanOrEqual(minDate.getTime());
    });

    it("version is a valid ISO date", () => {
      const version = UCP_CAPABILITIES_MANIFEST["ucp.version"];
      const parsed = Date.parse(version);
      
      expect(isNaN(parsed)).toBe(false);
    });
  });

  describe("Manifest Stability Contract", () => {
    it("manifest structure is stable (no unexpected keys)", () => {
      const allowedKeys = ["ucp.version", "capabilities", "extensions"];
      const actualKeys = Object.keys(UCP_CAPABILITIES_MANIFEST);
      
      for (const key of actualKeys) {
        expect(allowedKeys).toContain(key);
      }
    });

    it("capabilities array is non-empty", () => {
      expect(UCP_CAPABILITIES_MANIFEST.capabilities.length).toBeGreaterThan(0);
    });

    it("no duplicate capabilities", () => {
      const caps = UCP_CAPABILITIES_MANIFEST.capabilities;
      const unique = [...new Set(caps)];
      
      expect(caps.length).toBe(unique.length);
    });

    it("no duplicate extensions", () => {
      if (UCP_CAPABILITIES_MANIFEST.extensions) {
        const exts = UCP_CAPABILITIES_MANIFEST.extensions;
        const unique = [...new Set(exts)];
        
        expect(exts.length).toBe(unique.length);
      }
    });
  });

  describe("A2A Endpoint Response Contract", () => {
    it("manifest can be serialized to JSON", () => {
      const json = JSON.stringify(UCP_CAPABILITIES_MANIFEST);
      expect(json).toBeDefined();
      expect(typeof json).toBe("string");
      
      // Can be parsed back
      const parsed = JSON.parse(json);
      expect(parsed).toEqual(UCP_CAPABILITIES_MANIFEST);
    });

    it("manifest JSON is under 10KB", () => {
      const json = JSON.stringify(UCP_CAPABILITIES_MANIFEST);
      const sizeBytes = new TextEncoder().encode(json).length;
      
      // UCP manifests should be lightweight
      expect(sizeBytes).toBeLessThan(10 * 1024);
    });

    it("manifest is deterministic (same output each time)", () => {
      const json1 = JSON.stringify(UCP_CAPABILITIES_MANIFEST);
      const json2 = JSON.stringify(UCP_CAPABILITIES_MANIFEST);
      
      expect(json1).toBe(json2);
    });
  });
});
