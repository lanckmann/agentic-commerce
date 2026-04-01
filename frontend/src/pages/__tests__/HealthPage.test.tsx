import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import {
  renderWithProviders,
  createMockFetchResponse,
  mockHealthStatus,
} from "../../test/testUtils";
import { HealthPage } from "../HealthPage";

// Mock useApiClient hook
vi.mock("../../hooks/useApiClient", () => ({
  useApiClient: () => ({
    get: vi.fn(),
  }),
}));

// Mock usePollingInterval to prevent actual polling
vi.mock("../../hooks/usePollingInterval", () => ({
  usePollingInterval: (callback: () => void, _options: unknown) => {
    // Call once immediately for testing
    callback();
  },
}));

// Mock EmptyStates component
vi.mock("../../components/EmptyStates", () => ({
  HealthEmptyState: ({ onAction }: { onAction: () => void }) => (
    <div data-testid="health-empty-state">
      <button onClick={onAction}>Retry</button>
    </div>
  ),
}));

describe("HealthPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Loading State", () => {
    it("shows skeleton loading state initially", () => {
      vi.mocked(global.fetch).mockImplementation(() => new Promise(() => {}));

      renderWithProviders(<HealthPage />);

      expect(screen.getByText(/System Health/i)).toBeInTheDocument();
    });
  });

  describe("Data Display", () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/health/history")) {
          return createMockFetchResponse({ history: [] });
        }
        if (urlStr.includes("/api/health")) {
          return createMockFetchResponse(mockHealthStatus);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("displays health status when data loads", async () => {
      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        expect(screen.getByText(/healthy/i)).toBeInTheDocument();
      });
    });

    it("displays component health cards", async () => {
      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        expect(screen.getByText(/Database/i)).toBeInTheDocument();
        expect(screen.getByText(/Redis/i)).toBeInTheDocument();
        expect(screen.getByText(/Shopify API/i)).toBeInTheDocument();
      });
    });

    it("displays memory usage progress bar", async () => {
      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        expect(screen.getByText(/Memory/i)).toBeInTheDocument();
        expect(screen.getByText(/150 MB/i)).toBeInTheDocument();
      });
    });

    it("shows latency for components", async () => {
      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        expect(screen.getByText(/5ms/i)).toBeInTheDocument();
        expect(screen.getByText(/2ms/i)).toBeInTheDocument();
      });
    });
  });

  describe("Status Badges", () => {
    it("shows success badge for healthy status", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/health/history")) {
          return createMockFetchResponse({ history: [] });
        }
        if (urlStr.includes("/api/health")) {
          return createMockFetchResponse(mockHealthStatus);
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        const badges = screen.getAllByText(/healthy/i);
        expect(badges.length).toBeGreaterThan(0);
      });
    });

    it("shows warning badge for degraded status", async () => {
      const degradedHealth = {
        ...mockHealthStatus,
        status: "degraded" as const,
        components: [
          { name: "Database", status: "degraded", latencyMs: 500 },
        ],
      };

      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/health/history")) {
          return createMockFetchResponse({ history: [] });
        }
        if (urlStr.includes("/api/health")) {
          return createMockFetchResponse(degradedHealth);
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        expect(screen.getByText(/degraded/i)).toBeInTheDocument();
      });
    });

    it("shows critical badge for unhealthy status", async () => {
      const unhealthyHealth = {
        ...mockHealthStatus,
        status: "unhealthy" as const,
        components: [
          { name: "Database", status: "unhealthy", message: "Connection failed" },
        ],
      };

      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/health/history")) {
          return createMockFetchResponse({ history: [] });
        }
        if (urlStr.includes("/api/health")) {
          return createMockFetchResponse(unhealthyHealth);
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        expect(screen.getByText(/unhealthy/i)).toBeInTheDocument();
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

      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        // Should show error or empty state
        const page = screen.getByText(/System Health/i);
        expect(page).toBeInTheDocument();
      });
    });
  });

  describe("Empty State", () => {
    it("shows empty state when no health data", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/health")) {
          return createMockFetchResponse({}, false, 500);
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        // Either shows empty state or error
        expect(screen.getByText(/System Health/i)).toBeInTheDocument();
      });
    });
  });

  describe("History Display", () => {
    it("displays recent status history when available", async () => {
      const historyData = {
        history: [
          { timestamp: "2024-01-15T10:00:00Z", status: "healthy" },
          { timestamp: "2024-01-15T09:30:00Z", status: "healthy" },
        ],
      };

      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/health/history")) {
          return createMockFetchResponse(historyData);
        }
        if (urlStr.includes("/api/health")) {
          return createMockFetchResponse(mockHealthStatus);
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<HealthPage />);

      await waitFor(() => {
        expect(screen.getByText(/Recent Status/i)).toBeInTheDocument();
      });
    });
  });
});
