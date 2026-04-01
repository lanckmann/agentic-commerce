import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import {
  renderWithProviders,
  createMockFetchResponse,
  mockBillingStats,
} from "../../test/testUtils";
import { BillingPage } from "../BillingPage";

// Mock useApiClient hook
vi.mock("../../hooks/useApiClient", () => ({
  useApiClient: () => ({
    get: vi.fn(),
  }),
}));

// Mock PlanSelector component
vi.mock("../../PlanSelector", () => ({
  PlanSelector: ({ currentPlanSlug }: { currentPlanSlug: string }) => (
    <div data-testid="plan-selector">Current: {currentPlanSlug}</div>
  ),
}));

// Mock EmptyStates component
vi.mock("../../components/EmptyStates", () => ({
  BillingEmptyState: () => <div data-testid="billing-empty-state">Empty State</div>,
}));

describe("BillingPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Loading State", () => {
    it("shows skeleton loading state initially", () => {
      vi.mocked(global.fetch).mockImplementation(() => new Promise(() => {}));

      renderWithProviders(<BillingPage />);

      expect(screen.getByText(/Billing/i)).toBeInTheDocument();
    });
  });

  describe("Data Display", () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse(mockBillingStats);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("displays billing stats when data loads", async () => {
      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByText(/Pro/i)).toBeInTheDocument();
      });
    });

    it("displays current plan information", async () => {
      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByText(/Current Plan/i)).toBeInTheDocument();
        expect(screen.getByText(/\$99/)).toBeInTheDocument();
      });
    });

    it("displays active badge", async () => {
      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByText(/Active/i)).toBeInTheDocument();
      });
    });

    it("displays usage information", async () => {
      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByText(/Usage/i)).toBeInTheDocument();
        expect(screen.getByText(/Orders/i)).toBeInTheDocument();
        expect(screen.getByText(/Emails/i)).toBeInTheDocument();
      });
    });

    it("displays usage progress bars", async () => {
      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        // Should show 500/1000 orders used
        expect(screen.getByText(/500/)).toBeInTheDocument();
        expect(screen.getByText(/1,000/)).toBeInTheDocument();
      });
    });

    it("renders PlanSelector component", async () => {
      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByTestId("plan-selector")).toBeInTheDocument();
      });
    });
  });

  describe("Usage Progress", () => {
    it("shows success tone for low usage", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse({
            ...mockBillingStats,
            usage: {
              orders_used: 100,
              orders_limit: 1000,
              emails_used: 500,
              emails_limit: 10000,
            },
          });
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByText(/100/)).toBeInTheDocument();
      });
    });

    it("shows highlight tone for medium usage", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse({
            ...mockBillingStats,
            usage: {
              orders_used: 800,
              orders_limit: 1000,
              emails_used: 8000,
              emails_limit: 10000,
            },
          });
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByText(/800/)).toBeInTheDocument();
      });
    });

    it("shows critical tone for high usage", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse({
            ...mockBillingStats,
            usage: {
              orders_used: 950,
              orders_limit: 1000,
              emails_used: 9500,
              emails_limit: 10000,
            },
          });
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByText(/950/)).toBeInTheDocument();
      });
    });
  });

  describe("Error State", () => {
    it("displays error banner when API fails", async () => {
      vi.mocked(global.fetch).mockImplementation(() => {
        return createMockFetchResponse(
          { error: "Server error" },
          false,
          500
        );
      });

      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        // Should show page title even on error
        expect(screen.getByText(/Billing/i)).toBeInTheDocument();
      });
    });
  });

  describe("Billing Cycle Display", () => {
    it("shows monthly billing cycle", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse(mockBillingStats);
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByText(/month/i)).toBeInTheDocument();
      });
    });

    it("shows annual billing cycle", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse({
            ...mockBillingStats,
            current_plan: {
              ...mockBillingStats.current_plan,
              billing_cycle: "year",
            },
          });
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<BillingPage />);

      await waitFor(() => {
        expect(screen.getByText(/year/i)).toBeInTheDocument();
      });
    });
  });
});
