import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useFeatureFlags } from "../useFeatureFlags";

// Mock useApiClient
const mockGet = vi.fn();

vi.mock("../useApiClient", () => ({
  useApiClient: () => ({
    get: mockGet,
  }),
}));

describe("useFeatureFlags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Initial State", () => {
    it("starts with loading true", () => {
      mockGet.mockReturnValue(new Promise(() => {})); // Never resolves

      const { result } = renderHook(() => useFeatureFlags());

      expect(result.current.loading).toBe(true);
    });

    it("starts with null error", () => {
      mockGet.mockReturnValue(new Promise(() => {}));

      const { result } = renderHook(() => useFeatureFlags());

      expect(result.current.error).toBeNull();
    });

    it("starts with default flags", () => {
      mockGet.mockReturnValue(new Promise(() => {}));

      const { result } = renderHook(() => useFeatureFlags());

      // Default flags should have subscriptions enabled
      expect(result.current.flags.subscriptions).toBe(true);
      // Most page flags should be disabled by default
      expect(result.current.flags.page_api_keys).toBe(false);
    });
  });

  describe("Successful Fetch", () => {
    it("sets loading to false after fetch", async () => {
      mockGet.mockResolvedValue({
        ok: true,
        data: {
          subscriptions: { enabled: true },
          a2a_messaging: { enabled: true },
        },
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });
    });

    it("updates flags from API response", async () => {
      mockGet.mockResolvedValue({
        ok: true,
        data: {
          subscriptions: { enabled: true },
          a2a_messaging: { enabled: true },
          loyalty_program: { enabled: true },
          page_api_keys: { enabled: true },
          page_exports: { enabled: true },
        },
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.flags.a2a_messaging).toBe(true);
        expect(result.current.flags.loyalty_program).toBe(true);
        expect(result.current.flags.page_api_keys).toBe(true);
        expect(result.current.flags.page_exports).toBe(true);
      });
    });

    it("keeps default for flags not in response", async () => {
      mockGet.mockResolvedValue({
        ok: true,
        data: {
          subscriptions: { enabled: true },
        },
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      // Should keep default values for flags not in response
      expect(result.current.flags.advanced_analytics).toBe(true); // default true
      expect(result.current.flags.page_scheduler).toBe(false); // default false
    });
  });

  describe("isEnabled Helper", () => {
    it("returns true for enabled flags", async () => {
      mockGet.mockResolvedValue({
        ok: true,
        data: {
          subscriptions: { enabled: true },
          a2a_messaging: { enabled: true },
        },
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.isEnabled("subscriptions")).toBe(true);
      expect(result.current.isEnabled("a2a_messaging")).toBe(true);
    });

    it("returns false for disabled flags", async () => {
      mockGet.mockResolvedValue({
        ok: true,
        data: {
          subscriptions: { enabled: true },
          loyalty_program: { enabled: false },
        },
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.isEnabled("loyalty_program")).toBe(false);
    });

    it("returns false for unknown flags", async () => {
      mockGet.mockResolvedValue({
        ok: true,
        data: {},
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      // Use default value for flags not in response
      expect(result.current.isEnabled("page_scheduler")).toBe(false);
    });
  });

  describe("Error Handling", () => {
    it("sets error on API failure", async () => {
      mockGet.mockResolvedValue({
        ok: false,
        status: 500,
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.error).not.toBeNull();
      });
    });

    it("sets loading to false on error", async () => {
      mockGet.mockResolvedValue({
        ok: false,
        status: 500,
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });
    });

    it("falls back to default flags on error", async () => {
      mockGet.mockResolvedValue({
        ok: false,
        status: 500,
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      // Should use safe defaults
      expect(result.current.flags.subscriptions).toBe(true);
      expect(result.current.flags.a2a_messaging).toBe(false);
      expect(result.current.flags.page_api_keys).toBe(false);
    });

    it("handles network error", async () => {
      mockGet.mockRejectedValue(new Error("Network error"));

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.error).toBe("Network error");
      });
    });

    it("handles unknown error", async () => {
      mockGet.mockRejectedValue("Unknown error");

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.error).toBe("Unknown error");
      });
    });
  });

  describe("Feature Flag Types", () => {
    it("supports core features", async () => {
      mockGet.mockResolvedValue({
        ok: true,
        data: {
          subscriptions: { enabled: true },
          a2a_messaging: { enabled: true },
          loyalty_program: { enabled: true },
          advanced_analytics: { enabled: true },
          semantic_engine: { enabled: true },
          priority_support: { enabled: true },
        },
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.flags.subscriptions).toBe(true);
      expect(result.current.flags.a2a_messaging).toBe(true);
      expect(result.current.flags.loyalty_program).toBe(true);
      expect(result.current.flags.advanced_analytics).toBe(true);
      expect(result.current.flags.semantic_engine).toBe(true);
      expect(result.current.flags.priority_support).toBe(true);
    });

    it("supports page visibility flags", async () => {
      mockGet.mockResolvedValue({
        ok: true,
        data: {
          page_api_keys: { enabled: true },
          page_exports: { enabled: true },
          page_audit_logs: { enabled: true },
          page_rate_limit: { enabled: true },
          page_scheduler: { enabled: true },
          page_templates: { enabled: true },
          page_webhooks: { enabled: true },
        },
      });

      const { result } = renderHook(() => useFeatureFlags());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.flags.page_api_keys).toBe(true);
      expect(result.current.flags.page_exports).toBe(true);
      expect(result.current.flags.page_audit_logs).toBe(true);
      expect(result.current.flags.page_rate_limit).toBe(true);
      expect(result.current.flags.page_scheduler).toBe(true);
      expect(result.current.flags.page_templates).toBe(true);
      expect(result.current.flags.page_webhooks).toBe(true);
    });
  });
});
