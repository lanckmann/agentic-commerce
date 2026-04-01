import { describe, it, expect } from "vitest";
import { categorizeError } from "../utils/errorMessages";
import { getTranslations } from "../i18n";

const FR = getTranslations("fr");
const EN = getTranslations("en");

describe("categorizeError", () => {
  describe("5xx server errors", () => {
    for (const status of [500, 502, 503]) {
      it(`returns server error for status ${status}`, () => {
        const result = categorizeError(status, "DASHBOARD", FR);
        expect(result.title).toBe(FR.error_server_title);
        expect(result.description).toBe(FR.error_server_description);
        expect(result.canRetry).toBe(true);
        expect(result.actions).toHaveLength(2);
        expect(result.actions[0].type).toBe("retry");
        expect(result.actions[1].type).toBe("support");
      });
    }
  });

  describe("401/403 auth errors", () => {
    for (const status of [401, 403]) {
      it(`returns session expired for status ${status}`, () => {
        const result = categorizeError(status, "DASHBOARD", FR);
        expect(result.title).toBe(FR.error_session_expired_title);
        expect(result.description).toBe(FR.error_session_expired_description);
        expect(result.canRetry).toBe(false);
        expect(result.actions).toHaveLength(1);
        expect(result.actions[0].type).toBe("reauth");
      });
    }
  });

  describe("429 rate limit", () => {
    it("returns rate limit message", () => {
      const result = categorizeError(429, "API", FR);
      expect(result.title).toBe(FR.error_rate_limit_title);
      // categorizeError replaces {seconds} with the default delay (30)
      expect(result.description).toBe(
        FR.error_rate_limit_description.replace("{seconds}", "30")
      );
      expect(result.canRetry).toBe(true);
      expect(result.actions[0].type).toBe("retry");
    });

    it("uses custom retryAfterSeconds when provided", () => {
      const result = categorizeError(429, "API", FR, 60);
      expect(result.description).toBe(
        FR.error_rate_limit_description.replace("{seconds}", "60")
      );
      expect(result.retryDelaySeconds).toBe(60);
    });
  });

  describe("404 not found", () => {
    it("returns not found message", () => {
      const result = categorizeError(404, "PRODUCTS", FR);
      expect(result.title).toBe(FR.error_not_found_title);
      expect(result.description).toBe(FR.error_not_found_description);
      expect(result.canRetry).toBe(true);
    });
  });

  describe("default / unknown errors", () => {
    it("returns generic message for unknown status", () => {
      const result = categorizeError(418, "TEAPOT", FR);
      expect(result.title).toBe(FR.error);
      expect(result.description).toBe(FR.error_generic_description);
      expect(result.canRetry).toBe(true);
    });

    it("returns network error message for status 0", () => {
      const result = categorizeError(0, "DASHBOARD", FR);
      expect(result.title).toBe(FR.error_network_title);
      expect(result.description).toBe(FR.error_network_description);
      expect(result.canRetry).toBe(true);
      expect(result.errorCode).toBe("ERR_NETWORK_DASHBOARD");
    });
  });

  describe("error code format", () => {
    it("generates ERR_{status}_{CONTEXT} code", () => {
      const result = categorizeError(500, "dashboard_stats", FR);
      expect(result.errorCode).toBe("ERR_500_DASHBOARD_STATS");
    });

    it("uppercases context in error code", () => {
      const result = categorizeError(404, "products", FR);
      expect(result.errorCode).toBe("ERR_404_PRODUCTS");
    });
  });

  describe("i18n: works with EN translations", () => {
    it("returns English server error title", () => {
      const result = categorizeError(500, "DASH", EN);
      expect(result.title).toBe("Temporary server issue");
    });

    it("returns English session expired title", () => {
      const result = categorizeError(401, "AUTH", EN);
      expect(result.title).toBe("Session expired");
    });

    it("returns English rate limit title", () => {
      const result = categorizeError(429, "API", EN);
      expect(result.title).toBe("Too many requests");
    });

    it("returns English not found title", () => {
      const result = categorizeError(404, "RES", EN);
      expect(result.title).toBe("Data not found");
    });
  });
});
