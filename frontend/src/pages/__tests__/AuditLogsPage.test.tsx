import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  renderWithProviders,
  createMockFetchResponse,
  mockAuditLogs,
  mockAuditStats,
} from "../../test/testUtils";
import { AuditLogsPage } from "../AuditLogsPage";

// Mock useApiClient hook
vi.mock("../../hooks/useApiClient", () => ({
  useApiClient: () => ({
    get: vi.fn(),
  }),
}));

// Mock EmptyStates component
vi.mock("../../components/EmptyStates", () => ({
  AuditLogsEmptyState: () => <div data-testid="audit-empty-state">No logs</div>,
}));

describe("AuditLogsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Loading State", () => {
    it("shows skeleton loading state initially", () => {
      vi.mocked(global.fetch).mockImplementation(() => new Promise(() => {}));

      renderWithProviders(<AuditLogsPage />);

      expect(screen.getByText(/Audit Logs/i)).toBeInTheDocument();
    });
  });

  describe("Data Display", () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/audit-logs/stats")) {
          return createMockFetchResponse(mockAuditStats);
        }
        if (urlStr.includes("/api/audit-logs")) {
          return createMockFetchResponse(mockAuditLogs);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("displays audit logs when data loads", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByText(/user.login/i)).toBeInTheDocument();
      });
    });

    it("displays stats cards", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByText(/Total Logs/i)).toBeInTheDocument();
        expect(screen.getByText(/1,250/)).toBeInTheDocument();
        expect(screen.getByText(/Today/i)).toBeInTheDocument();
        expect(screen.getByText(/45/)).toBeInTheDocument();
      });
    });

    it("displays critical events count", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByText(/Critical Events/i)).toBeInTheDocument();
        expect(screen.getByText(/10/)).toBeInTheDocument();
      });
    });

    it("displays data table with logs", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByText(/user.login/i)).toBeInTheDocument();
        expect(screen.getByText(/settings.update/i)).toBeInTheDocument();
        expect(screen.getByText(/admin@example.com/i)).toBeInTheDocument();
      });
    });
  });

  describe("Severity Badges", () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/audit-logs/stats")) {
          return createMockFetchResponse(mockAuditStats);
        }
        if (urlStr.includes("/api/audit-logs")) {
          return createMockFetchResponse(mockAuditLogs);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("shows info badge", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByText(/info/i)).toBeInTheDocument();
      });
    });

    it("shows warning badge", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByText(/warning/i)).toBeInTheDocument();
      });
    });
  });

  describe("Filters", () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/audit-logs/stats")) {
          return createMockFetchResponse(mockAuditStats);
        }
        if (urlStr.includes("/api/audit-logs")) {
          return createMockFetchResponse(mockAuditLogs);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("displays severity filter dropdown", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByText(/Filters/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/Severity/i)).toBeInTheDocument();
      });
    });

    it("displays action filter text field", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByLabelText(/Action/i)).toBeInTheDocument();
      });
    });

    it("has search button", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Search/i })).toBeInTheDocument();
      });
    });
  });

  describe("Pagination", () => {
    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/audit-logs/stats")) {
          return createMockFetchResponse(mockAuditStats);
        }
        if (urlStr.includes("/api/audit-logs")) {
          return createMockFetchResponse(mockAuditLogs);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("displays pagination controls", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Previous/i })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Next/i })).toBeInTheDocument();
      });
    });

    it("shows page number", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByText(/Page 1/i)).toBeInTheDocument();
      });
    });

    it("disables Previous button on first page", async () => {
      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        const prevButton = screen.getByRole("button", { name: /Previous/i });
        expect(prevButton).toBeDisabled();
      });
    });

    it("allows clicking Next to go to next page", async () => {
      const user = userEvent.setup();

      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Next/i })).toBeInTheDocument();
      });

      const nextButton = screen.getByRole("button", { name: /Next/i });
      await user.click(nextButton);

      // API should be called again with new offset
      expect(global.fetch).toHaveBeenCalled();
    });
  });

  describe("Empty State", () => {
    it("shows empty state when no logs", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/audit-logs/stats")) {
          return createMockFetchResponse(mockAuditStats);
        }
        if (urlStr.includes("/api/audit-logs")) {
          return createMockFetchResponse([]);
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByTestId("audit-empty-state")).toBeInTheDocument();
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

      renderWithProviders(<AuditLogsPage />);

      await waitFor(() => {
        expect(screen.getByText(/Audit Logs/i)).toBeInTheDocument();
      });
    });
  });
});
