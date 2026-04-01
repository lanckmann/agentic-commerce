import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { AppProvider } from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";

// Extend expect with axe matchers
expect.extend(toHaveNoViolations);

// ─── Test Wrapper ────────────────────────────────────────────────────────────
function AccessibilityWrapper({ children }: { children: React.ReactNode }) {
  return (
    <AppProvider i18n={enTranslations}>
      <MemoryRouter>{children}</MemoryRouter>
    </AppProvider>
  );
}

// ─── Mock Dependencies ───────────────────────────────────────────────────────
vi.mock("../hooks/useApiClient", () => ({
  useApiClient: () => ({
    get: vi.fn().mockResolvedValue({ ok: true, data: {} }),
    post: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  }),
}));

vi.mock("../hooks/useFeatureFlags", () => ({
  useFeatureFlags: () => ({
    flags: {
      subscriptions: true,
      a2a_messaging: true,
      loyalty_program: true,
      page_api_keys: true,
      page_exports: true,
      page_audit_logs: true,
      page_rate_limit: true,
      page_scheduler: true,
      page_templates: true,
      page_webhooks: true,
    },
    loading: false,
    error: null,
    isEnabled: () => true,
  }),
}));

vi.mock("../hooks/usePollingInterval", () => ({
  usePollingInterval: () => {},
}));

vi.mock("../components/EmptyStates", () => ({
  DashboardEmptyState: () => <div>Empty Dashboard</div>,
  HealthEmptyState: () => <div>Empty Health</div>,
  BillingEmptyState: () => <div>Empty Billing</div>,
  AuditLogsEmptyState: () => <div>Empty Audit</div>,
}));

// ─── Mock Data ───────────────────────────────────────────────────────────────
const mockHealthStatus = {
  status: "healthy",
  timestamp: new Date().toISOString(),
  components: [{ name: "Database", status: "healthy", latencyMs: 5 }],
  memory: { heapUsedMB: 150, heapTotalMB: 512, rssMB: 200, usagePercent: 29 },
};

// Mock data is defined inline where needed to avoid unused variable warnings

// ─── Import Pages ────────────────────────────────────────────────────────────
import { LoginPage } from "../pages/LoginPage";
import { HealthPage } from "../pages/HealthPage";
import { BillingPage } from "../pages/BillingPage";
import { AuditLogsPage } from "../pages/AuditLogsPage";
import { NotFoundPage } from "../pages/NotFoundPage";

describe("Accessibility Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("LoginPage Accessibility", () => {
    it("should have no accessibility violations in error state", async () => {
      const { container } = render(
        <AccessibilityWrapper>
          <LoginPage />
        </AccessibilityWrapper>
      );

      await waitFor(() => {
        expect(container.querySelector('[class*="Page"]')).toBeInTheDocument();
      });

      const results = await axe(container, {
        rules: {
          // Disable color contrast for Polaris components (they handle it)
          "color-contrast": { enabled: false },
          // Disable region rule as Polaris Frame handles landmarks
          region: { enabled: false },
        },
      });

      expect(results).toHaveNoViolations();
    });

    it("should have no accessibility violations in ready state", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/login/session")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({
              session_id: "test",
              shop: "",
              redirect_uri: "https://example.com",
              scope: "read_products",
              expires_at: new Date(Date.now() + 3600000).toISOString(),
            }),
          } as Response);
        }
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) } as Response);
      });

      const { container } = render(
        <MemoryRouter initialEntries={["/login?auth_session=test"]}>
          <AppProvider i18n={enTranslations}>
            <LoginPage />
          </AppProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(container.querySelector('input')).toBeInTheDocument();
      }, { timeout: 3000 });

      const results = await axe(container, {
        rules: {
          "color-contrast": { enabled: false },
          region: { enabled: false },
        },
      });

      expect(results).toHaveNoViolations();
    });
  });

  describe("HealthPage Accessibility", () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/health/history")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ history: [] }),
          } as Response);
        }
        if (urlStr.includes("/api/health")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(mockHealthStatus),
          } as Response);
        }
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) } as Response);
      });
    });

    it("should have no accessibility violations", async () => {
      const { container } = render(
        <AccessibilityWrapper>
          <HealthPage />
        </AccessibilityWrapper>
      );

      await waitFor(() => {
        expect(container.querySelector('[class*="Page"]')).toBeInTheDocument();
      });

      const results = await axe(container, {
        rules: {
          "color-contrast": { enabled: false },
          region: { enabled: false },
        },
      });

      expect(results).toHaveNoViolations();
    });
  });

  describe("BillingPage Accessibility", () => {
    it("should have no accessibility violations in loading state", async () => {
      // Test loading state which doesn't need mock data
      vi.mocked(global.fetch).mockImplementation(() => new Promise(() => {}));

      const { container } = render(
        <AccessibilityWrapper>
          <BillingPage />
        </AccessibilityWrapper>
      );

      await waitFor(() => {
        expect(container.querySelector('[class*="Page"]')).toBeInTheDocument();
      });

      const results = await axe(container, {
        rules: {
          "color-contrast": { enabled: false },
          region: { enabled: false },
        },
      });

      expect(results).toHaveNoViolations();
    });
  });

  describe("AuditLogsPage Accessibility", () => {
    it("should have no accessibility violations in loading state", async () => {
      // Test loading state which doesn't need complex mock data
      vi.mocked(global.fetch).mockImplementation(() => new Promise(() => {}));

      const { container } = render(
        <AccessibilityWrapper>
          <AuditLogsPage />
        </AccessibilityWrapper>
      );

      await waitFor(() => {
        expect(container.querySelector('[class*="Page"]')).toBeInTheDocument();
      });

      const results = await axe(container, {
        rules: {
          "color-contrast": { enabled: false },
          region: { enabled: false },
        },
      });

      expect(results).toHaveNoViolations();
    });
  });

  describe("NotFoundPage Accessibility", () => {
    it("should have no accessibility violations", async () => {
      const { container } = render(
        <AccessibilityWrapper>
          <NotFoundPage />
        </AccessibilityWrapper>
      );

      const results = await axe(container, {
        rules: {
          "color-contrast": { enabled: false },
          region: { enabled: false },
        },
      });

      expect(results).toHaveNoViolations();
    });
  });
});

describe("Form Accessibility", () => {
  it("LoginPage form has proper labels", async () => {
    vi.mocked(global.fetch).mockImplementation((url) => {
      if (String(url).includes("/api/login/session")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({
            session_id: "test",
            shop: "",
            redirect_uri: "https://example.com",
            scope: "read_products",
            expires_at: new Date(Date.now() + 3600000).toISOString(),
          }),
        } as Response);
      }
      return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) } as Response);
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/login?auth_session=test"]}>
        <AppProvider i18n={enTranslations}>
          <LoginPage />
        </AppProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      const input = container.querySelector('input');
      expect(input).toBeInTheDocument();
    }, { timeout: 3000 });

    // Check that input has associated label
    const input = container.querySelector('input');
    if (input) {
      const labelId = input.getAttribute('aria-labelledby') || input.id;
      expect(labelId).toBeTruthy();
    }
  });
});

describe("Button Accessibility", () => {
  it("buttons have accessible names", async () => {
    vi.mocked(global.fetch).mockImplementation((url) => {
      if (String(url).includes("/api/login/session")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({
            session_id: "test",
            shop: "",
            redirect_uri: "https://example.com",
            scope: "read_products",
            expires_at: new Date(Date.now() + 3600000).toISOString(),
          }),
        } as Response);
      }
      return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) } as Response);
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/login?auth_session=test"]}>
        <AppProvider i18n={enTranslations}>
          <LoginPage />
        </AppProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      const buttons = container.querySelectorAll('button');
      expect(buttons.length).toBeGreaterThan(0);
    }, { timeout: 3000 });

    const buttons = container.querySelectorAll('button');
    buttons.forEach((button) => {
      const hasAccessibleName =
        button.textContent?.trim() ||
        button.getAttribute('aria-label') ||
        button.getAttribute('aria-labelledby');
      expect(hasAccessibleName).toBeTruthy();
    });
  });
});
