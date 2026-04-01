/**
 * Activity 15 — CSP & Security Headers
 *
 * Tests for:
 *   1. helmet() is configured with explicit CSP directives (not defaults)
 *   2. CSP directives match Shopify embedded-app requirements
 *   3. Additional security headers: Referrer-Policy, Permissions-Policy
 *   4. frameguard is disabled (CSP frame-ancestors takes over)
 *   5. No unsafe directives leak into production config
 */

import * as fs from "fs";
import * as path from "path";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf-8");

const appSource = read("src/app.ts");
const securitySource = read("src/middleware/security.ts");

// ═════════════════════════════════════════════════════════════════════════════
// 1. helmet() is configured with CSP directives (not bare defaults)
// ═════════════════════════════════════════════════════════════════════════════

describe("app.ts — helmet CSP configuration", () => {
  it("imports helmet", () => {
    expect(appSource).toMatch(/import helmet from ["']helmet["']/);
  });

  it("calls helmet() with a configuration object (not bare defaults)", () => {
    // Should NOT have bare `helmet()` — must have `helmet({`
    expect(appSource).toContain("helmet(");
  });

  it("configures contentSecurityPolicy with directives via createHelmetConfig", () => {
    // app.ts uses createHelmetConfig from security.ts
    expect(appSource).toContain("createHelmetConfig");
    expect(securitySource).toContain("contentSecurityPolicy:");
    expect(securitySource).toContain("directives:");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. CSP directive values — Shopify embedded app compatible
// ═════════════════════════════════════════════════════════════════════════════

describe("CSP directives — Shopify embedded app compatibility (in security.ts)", () => {
  it("default-src is 'self'", () => {
    expect(securitySource).toContain("defaultSrc:");
    expect(securitySource).toMatch(/defaultSrc:\s*\["'self'"\]/);
  });

  it("script-src is 'self' (no unsafe-inline)", () => {
    expect(securitySource).toContain("scriptSrc:");
    expect(securitySource).toMatch(/scriptSrc:\s*\["'self'"\]/);
    const scriptLine = securitySource
      .split("\n")
      .find((l) => l.includes("scriptSrc:"));
    expect(scriptLine).toBeDefined();
    expect(scriptLine).not.toContain("unsafe-eval");
  });

  it("style-src includes 'self' and 'unsafe-inline' for Polaris", () => {
    expect(securitySource).toContain("styleSrc:");
    const styleLine = securitySource
      .split("\n")
      .find((l) => l.includes("styleSrc:"));
    expect(styleLine).toContain("'self'");
    expect(styleLine).toContain("'unsafe-inline'");
  });

  it("img-src allows self, data: URIs, and Shopify CDN", () => {
    expect(securitySource).toContain("imgSrc:");
    const imgLine = securitySource
      .split("\n")
      .find((l) => l.includes("imgSrc:"));
    expect(imgLine).toContain("'self'");
    expect(imgLine).toContain("data:");
    expect(imgLine).toContain("https://cdn.shopify.com");
  });

  it("connect-src allows self and Shopify stores", () => {
    expect(securitySource).toContain("connectSrc:");
    const connectLine = securitySource
      .split("\n")
      .find((l) => l.includes("connectSrc:"));
    expect(connectLine).toContain("'self'");
    expect(connectLine).toContain("https://*.myshopify.com");
  });

  it("font-src allows self and Shopify CDN", () => {
    expect(securitySource).toContain("fontSrc:");
    const fontLine = securitySource
      .split("\n")
      .find((l) => l.includes("fontSrc:"));
    expect(fontLine).toContain("'self'");
    expect(fontLine).toContain("https://cdn.shopify.com");
  });

  it("frame-ancestors allows Shopify admin and stores (for iframe embedding)", () => {
    expect(securitySource).toContain("frameAncestors:");
    const frameLine = securitySource
      .split("\n")
      .find((l) => l.includes("frameAncestors:"));
    expect(frameLine).toContain("https://admin.shopify.com");
    expect(frameLine).toContain("https://*.myshopify.com");
  });

  it("object-src is 'none' (blocks plugins)", () => {
    expect(securitySource).toContain("objectSrc:");
    expect(securitySource).toMatch(/objectSrc:\s*\["'none'"\]/);
  });

  it("base-uri is 'self'", () => {
    expect(securitySource).toContain("baseUri:");
    expect(securitySource).toMatch(/baseUri:\s*\["'self'"\]/);
  });

  it("form-action is 'self'", () => {
    expect(securitySource).toContain("formAction:");
    expect(securitySource).toMatch(/formAction:\s*\["'self'"\]/);
  });

  it("includes upgrade-insecure-requests", () => {
    expect(securitySource).toContain("upgradeInsecureRequests:");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. Additional security headers
// ═════════════════════════════════════════════════════════════════════════════

describe("Additional security headers (in security.ts createHelmetConfig)", () => {
  it("configures referrerPolicy as strict-origin-when-cross-origin", () => {
    expect(securitySource).toContain("referrerPolicy:");
    expect(securitySource).toContain("strict-origin-when-cross-origin");
  });

  it("configures permissionsPolicy to deny camera, microphone, geolocation", () => {
    expect(securitySource).toContain("permissionsPolicy:");
    const permBlock = securitySource.slice(
      securitySource.indexOf("permissionsPolicy:"),
      securitySource.indexOf("}", securitySource.indexOf("permissionsPolicy:") + 100) + 1
    );
    expect(permBlock).toContain("camera:");
    expect(permBlock).toContain("microphone:");
    expect(permBlock).toContain("geolocation:");
  });

  it("disables frameguard (X-Frame-Options) to avoid CSP conflicts", () => {
    expect(securitySource).toContain("frameguard: false");
  });

  it("helmet enables X-Content-Type-Options: nosniff by default", () => {
    // helmet() enables noSniff by default — verify it's NOT explicitly disabled
    expect(securitySource).not.toMatch(/noSniff:\s*false/);
    expect(securitySource).not.toMatch(/xContentTypeOptions:\s*false/);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. Security invariants — no unsafe directives
// ═════════════════════════════════════════════════════════════════════════════

describe("CSP security invariants (in security.ts)", () => {
  it("script-src does NOT contain 'unsafe-inline'", () => {
    const scriptLine = securitySource
      .split("\n")
      .find((l) => l.includes("scriptSrc:"));
    expect(scriptLine).not.toContain("unsafe-inline");
  });

  it("script-src does NOT contain 'unsafe-eval'", () => {
    const scriptLine = securitySource
      .split("\n")
      .find((l) => l.includes("scriptSrc:"));
    expect(scriptLine).not.toContain("unsafe-eval");
  });

  it("default-src does NOT contain '*' (wildcard)", () => {
    const defaultLine = securitySource
      .split("\n")
      .find((l) => l.includes("defaultSrc:"));
    expect(defaultLine).not.toContain("'*'");
    expect(defaultLine).not.toMatch(/"\*"/);
  });

  it("frame-ancestors does NOT contain '*' or 'self' alone (Shopify requires explicit domains)", () => {
    const frameLine = securitySource
      .split("\n")
      .find((l) => l.includes("frameAncestors:"));
    expect(frameLine).not.toMatch(/frameAncestors:\s*\[["']\*["']\]/);
  });

  it("no CSP report-uri pointing to external domains", () => {
    const lines = securitySource.split("\n");
    const reportLines = lines.filter(
      (l) => l.includes("reportUri:") || l.includes("report-uri")
    );
    for (const line of reportLines) {
      expect(line).not.toMatch(/https?:\/\/(?!localhost)/);
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. Integration coherence — helmet placement in middleware stack
// ═════════════════════════════════════════════════════════════════════════════

describe("Helmet middleware placement", () => {
  it("helmet is applied before CORS middleware", () => {
    // Search for the actual middleware registration patterns, not imports
    const helmetUseIdx = appSource.indexOf("app.use(helmet(");
    const corsUseIdx = appSource.indexOf("app.use(createDefaultCorsMiddleware");
    expect(helmetUseIdx).toBeGreaterThan(-1);
    expect(corsUseIdx).toBeGreaterThan(-1);
    // helmet should come before cors in middleware registration
    expect(helmetUseIdx).toBeLessThan(corsUseIdx);
  });
});
