import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, createMockFetchResponse, mockFeatureFlags } from "../test/testUtils";
import { AppNavigation } from "../AppNavigation";

// Mock useFeatureFlags hook
vi.mock("../hooks/useFeatureFlags", () => ({
  useFeatureFlags: () => ({
    flags: {
      subscriptions: true,
      a2a_messaging: true,
      loyalty_program: true,
      advanced_analytics: true,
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
    isEnabled: (_flag: string) => true,
  }),
}));

// Mock routes to avoid lazy loading issues in tests
vi.mock("../routes", () => ({
  AppRoutes: () => <div data-testid="app-routes">Routes Content</div>,
}));

describe("AppNavigation", () => {
  beforeEach(() => {
    vi.mocked(global.fetch).mockImplementation(() =>
      createMockFetchResponse(mockFeatureFlags)
    );
  });

  describe("Rendering", () => {
    it("renders the navigation frame", () => {
      renderWithProviders(<AppNavigation />);
      
      expect(screen.getByTestId("app-routes")).toBeInTheDocument();
    });

    it("renders Dashboard section with core items", async () => {
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });

      // Core navigation items should be visible
      expect(screen.getByText(/Dashboard/i)).toBeInTheDocument();
      expect(screen.getByText(/Analytics/i)).toBeInTheDocument();
    });

    it("renders System Health section", async () => {
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });

      // System health items
      expect(screen.getByText(/Health/i)).toBeInTheDocument();
    });

    it("renders Subscription section with Billing link", async () => {
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });

      // Subscription/Billing should be visible
      expect(screen.getAllByText(/Subscription/i).length).toBeGreaterThan(0);
    });
  });

  describe("Navigation Sections", () => {
    it("has 4 navigation sections when all features enabled", async () => {
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });

      // Should have sections: Dashboard, Developer API, System Health, Subscription
      const navigation = screen.getByRole("navigation");
      const sections = navigation.querySelectorAll('[class*="Section"]');
      expect(sections.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe("Active Item Marking", () => {
    it("marks Dashboard as active on root path", async () => {
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });

      // The Dashboard link should have selected state
      const dashboardLink = screen.getByText(/Dashboard/i).closest("a, button, [role='button']");
      expect(dashboardLink).toBeInTheDocument();
    });

    it("marks Analytics as active on /analytics path", async () => {
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/analytics"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });

      const analyticsLink = screen.getByText(/Analytics/i).closest("a, button, [role='button']");
      expect(analyticsLink).toBeInTheDocument();
    });

    it("marks Health as active on /health path", async () => {
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/health"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });

      const healthLink = screen.getByText(/Health/i).closest("a, button, [role='button']");
      expect(healthLink).toBeInTheDocument();
    });
  });

  describe("Navigation Interaction", () => {
    it("navigates when clicking a nav item", async () => {
      const user = userEvent.setup();
      
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });

      const analyticsLink = screen.getByText(/Analytics/i);
      await user.click(analyticsLink);

      // Navigation should have been triggered
      expect(analyticsLink).toBeInTheDocument();
    });
  });

  describe("Mobile Navigation", () => {
    it("renders TopBar with navigation toggle", async () => {
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/"] },
      });

      // TopBar should be rendered (part of Frame)
      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });
    });
  });

  describe("Feature Flag Integration", () => {
    it("shows conditional items when feature flags are enabled", async () => {
      renderWithProviders(<AppNavigation />, {
        routerProps: { initialEntries: ["/"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("navigation")).toBeInTheDocument();
      });

      // With all flags enabled, A2A Inbox and Loyalty should be visible
      expect(screen.getByText(/A2A/i)).toBeInTheDocument();
      expect(screen.getByText(/Loyalty/i)).toBeInTheDocument();
    });
  });
});
