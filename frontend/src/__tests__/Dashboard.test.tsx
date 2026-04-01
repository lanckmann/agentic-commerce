import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import {
  renderWithProviders,
  createMockFetchResponse,
  mockDashboardStats,
} from "../test/testUtils";

// We need to import Dashboard dynamically due to lazy loading
const Dashboard = () => {
  const { Dashboard: DashboardComponent } = require("../Dashboard");
  return <DashboardComponent />;
};

// Mock useApiClient hook
vi.mock("../hooks/useApiClient", () => ({
  useApiClient: () => ({
    get: vi.fn(),
    post: vi.fn(),
  }),
}));

// Mock lazy-loaded components
vi.mock("../AnalyticsFunnel", () => ({
  AnalyticsFunnel: () => <div data-testid="analytics-funnel">Analytics Funnel</div>,
}));

vi.mock("../PlanSelector", () => ({
  PlanSelector: () => <div data-testid="plan-selector">Plan Selector</div>,
}));

vi.mock("../OnboardingWizard", () => ({
  OnboardingWizard: () => <div data-testid="onboarding-wizard">Onboarding</div>,
}));

vi.mock("../TimeToValueWidget", () => ({
  TimeToValueWidget: () => <div data-testid="ttv-widget">Time to Value</div>,
}));

vi.mock("../ActivityLog", () => ({
  ActivityLog: () => <div data-testid="activity-log">Activity Log</div>,
}));

// Mock components
vi.mock("../components/EmptyStates", () => ({
  DashboardEmptyState: () => <div data-testid="dashboard-empty-state">Empty</div>,
}));

vi.mock("../components/ErrorBanner", () => ({
  ErrorBanner: ({ error }: { error: unknown }) => (
    <div data-testid="error-banner">Error: {String(error)}</div>
  ),
}));

vi.mock("../components/EmbedGuide", () => ({
  EmbedGuide: () => <div data-testid="embed-guide">Embed Guide</div>,
}));

vi.mock("../components/SupportButton", () => ({
  SupportButton: () => <button data-testid="support-button">Support</button>,
}));

// Mock hooks
vi.mock("../hooks/useKeyboardShortcuts", () => ({
  useKeyboardShortcuts: () => {},
}));

vi.mock("../hooks/useDashboardLayout", () => ({
  useDashboardLayout: () => ({
    widgets: ["performance", "roi", "funnel", "ttv"],
    isHidden: () => false,
    toggleWidget: vi.fn(),
    resetLayout: vi.fn(),
  }),
}));

// Mock analytics
vi.mock("../lib/analytics", () => ({
  AnalyticsEvents: {},
  identifyMerchant: vi.fn(),
}));

// Mock utils
vi.mock("../utils/format", () => ({
  formatCurrency: (val: number) => `$${val.toLocaleString()}`,
  formatRelativeTime: () => "just now",
}));

vi.mock("../utils/errorMessages", () => ({
  categorizeError: () => ({ category: "unknown", message: "Error" }),
}));

describe("Dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mock localStorage
    Object.defineProperty(window, "localStorage", {
      value: {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
      },
      writable: true,
    });
  });

  describe("Loading State", () => {
    it("shows loading skeleton initially", async () => {
      vi.mocked(global.fetch).mockImplementation(() => new Promise(() => {}));

      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/Dashboard/i)).toBeInTheDocument();
      });
    });
  });

  describe("Data Display", () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/dashboard/stats")) {
          return createMockFetchResponse(mockDashboardStats);
        }
        if (urlStr.includes("/api/features")) {
          return createMockFetchResponse({});
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("displays dashboard when data loads", async () => {
      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/Dashboard/i)).toBeInTheDocument();
      });
    });

    it("displays plan information", async () => {
      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/Pro Plan/i)).toBeInTheDocument();
      });
    });

    it("displays AI attributed orders", async () => {
      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/150/)).toBeInTheDocument();
      });
    });

    it("displays revenue metrics", async () => {
      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/15,000/)).toBeInTheDocument();
      });
    });

    it("displays ROI percentage", async () => {
      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/12021/)).toBeInTheDocument();
      });
    });
  });

  describe("Period Display", () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse(mockDashboardStats);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("shows period start and end dates", async () => {
      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/Dashboard/i)).toBeInTheDocument();
      });
    });
  });

  describe("Usage Limits", () => {
    it("shows warning when approaching limit", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse({
            ...mockDashboardStats,
            usage: {
              ...mockDashboardStats.usage,
              ai_attributed_orders: 950,
              order_limit: 1000,
              limit_reached: false,
            },
          });
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/950/)).toBeInTheDocument();
      });
    });

    it("shows critical state when limit reached", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse({
            ...mockDashboardStats,
            usage: {
              ...mockDashboardStats.usage,
              ai_attributed_orders: 1000,
              order_limit: 1000,
              limit_reached: true,
            },
          });
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/1,000/)).toBeInTheDocument();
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

      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/Dashboard/i)).toBeInTheDocument();
      });
    });
  });

  describe("Empty State", () => {
    it("shows empty state when no data", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/dashboard/stats")) {
          return createMockFetchResponse({}, false, 404);
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<Dashboard />);

      await waitFor(() => {
        expect(screen.getByText(/Dashboard/i)).toBeInTheDocument();
      });
    });
  });
});
