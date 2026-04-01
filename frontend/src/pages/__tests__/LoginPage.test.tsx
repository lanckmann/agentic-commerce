import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, createMockFetchResponse } from "../../test/testUtils";
import { LoginPage } from "../LoginPage";

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Loading State", () => {
    it("shows loading spinner while fetching session", async () => {
      vi.mocked(global.fetch).mockImplementation(() => 
        new Promise(() => {}) // Never resolves - stays in loading
      );

      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      expect(screen.getByText(/Loading/i)).toBeInTheDocument();
    });
  });

  describe("Error State - No Session", () => {
    it("shows error when no auth_session provided", async () => {
      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login"] },
      });

      await waitFor(() => {
        expect(screen.getByText(/No authentication session/i)).toBeInTheDocument();
      });
    });

    it("shows Go to Home button on error", async () => {
      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Go to Home/i })).toBeInTheDocument();
      });
    });
  });

  describe("Ready State - Login Form", () => {
    const mockSession = {
      session_id: "test-session-123",
      shop: "",
      redirect_uri: "https://app.example.com/callback",
      scope: "read_products,write_products",
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    };

    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/login/session")) {
          return createMockFetchResponse(mockSession);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("renders login form after session loads", async () => {
      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByText(/Connect Your Store/i)).toBeInTheDocument();
      });

      expect(screen.getByLabelText(/Shop Domain/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Continue with Shopify/i })).toBeInTheDocument();
    });

    it("shows security notice", async () => {
      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByText(/Secure authentication/i)).toBeInTheDocument();
      });
    });
  });

  describe("Shop Domain Input", () => {
    const mockSession = {
      session_id: "test-session-123",
      shop: "",
      redirect_uri: "https://app.example.com/callback",
      scope: "read_products",
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    };

    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/login/session")) {
          return createMockFetchResponse(mockSession);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("allows typing in shop domain field", async () => {
      const user = userEvent.setup();

      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByLabelText(/Shop Domain/i)).toBeInTheDocument();
      });

      const input = screen.getByLabelText(/Shop Domain/i);
      await user.type(input, "my-store.myshopify.com");

      expect(input).toHaveValue("my-store.myshopify.com");
    });

    it("shows placeholder text", async () => {
      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/your-store.myshopify.com/i)).toBeInTheDocument();
      });
    });
  });

  describe("Domain Validation", () => {
    const mockSession = {
      session_id: "test-session-123",
      shop: "",
      redirect_uri: "https://app.example.com/callback",
      scope: "read_products",
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    };

    beforeEach(() => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/login/session")) {
          return createMockFetchResponse(mockSession);
        }
        return createMockFetchResponse({}, false, 404);
      });
    });

    it("shows validation error for invalid domain on blur", async () => {
      const user = userEvent.setup();

      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByLabelText(/Shop Domain/i)).toBeInTheDocument();
      });

      const input = screen.getByLabelText(/Shop Domain/i);
      await user.type(input, "invalid-domain");
      fireEvent.blur(input);

      await waitFor(() => {
        expect(screen.getByText(/Invalid format/i)).toBeInTheDocument();
      });
    });

    it("disables submit button when domain is empty", async () => {
      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Continue with Shopify/i })).toBeInTheDocument();
      });

      const submitButton = screen.getByRole("button", { name: /Continue with Shopify/i });
      expect(submitButton).toBeDisabled();
    });

    it("enables submit button when valid domain is entered", async () => {
      const user = userEvent.setup();

      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByLabelText(/Shop Domain/i)).toBeInTheDocument();
      });

      const input = screen.getByLabelText(/Shop Domain/i);
      await user.type(input, "my-store.myshopify.com");

      const submitButton = screen.getByRole("button", { name: /Continue with Shopify/i });
      expect(submitButton).not.toBeDisabled();
    });
  });

  describe("Form Submission", () => {
    const mockSession = {
      session_id: "test-session-123",
      shop: "",
      redirect_uri: "https://app.example.com/callback",
      scope: "read_products",
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    };

    it("submits form and redirects on success", async () => {
      const user = userEvent.setup();
      const originalLocation = window.location;
      
      // Mock window.location
      Object.defineProperty(window, "location", {
        writable: true,
        value: { ...originalLocation, href: "" },
      });

      vi.mocked(global.fetch).mockImplementation((url, _options) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/login/session")) {
          return createMockFetchResponse(mockSession);
        }
        if (urlStr.includes("/api/login/validate-domain")) {
          return createMockFetchResponse({ valid: true });
        }
        if (urlStr.includes("/api/login/initiate")) {
          return createMockFetchResponse({ 
            authorization_url: "https://shop.myshopify.com/admin/oauth/authorize" 
          });
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByLabelText(/Shop Domain/i)).toBeInTheDocument();
      });

      const input = screen.getByLabelText(/Shop Domain/i);
      await user.type(input, "my-store.myshopify.com");

      const submitButton = screen.getByRole("button", { name: /Continue with Shopify/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(window.location.href).toBe("https://shop.myshopify.com/admin/oauth/authorize");
      });

      // Restore
      Object.defineProperty(window, "location", {
        writable: true,
        value: originalLocation,
      });
    });

    it("shows loading state while submitting", async () => {
      const user = userEvent.setup();

      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/login/session")) {
          return createMockFetchResponse(mockSession);
        }
        if (urlStr.includes("/api/login/validate-domain")) {
          return createMockFetchResponse({ valid: true });
        }
        if (urlStr.includes("/api/login/initiate")) {
          return new Promise(() => {}); // Never resolves
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByLabelText(/Shop Domain/i)).toBeInTheDocument();
      });

      const input = screen.getByLabelText(/Shop Domain/i);
      await user.type(input, "my-store.myshopify.com");

      const submitButton = screen.getByRole("button", { name: /Continue with Shopify/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/Connecting/i)).toBeInTheDocument();
      });
    });
  });

  describe("Error Handling", () => {
    const mockSession = {
      session_id: "test-session-123",
      shop: "",
      redirect_uri: "https://app.example.com/callback",
      scope: "read_products",
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    };

    it("shows rate limit error", async () => {
      const user = userEvent.setup();

      vi.mocked(global.fetch).mockImplementation((url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/login/session")) {
          return createMockFetchResponse(mockSession);
        }
        if (urlStr.includes("/api/login/validate-domain")) {
          return createMockFetchResponse(
            { error: "rate_limit_exceeded", error_description: "Too many attempts" },
            false,
            429
          );
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=test-session-123"] },
      });

      await waitFor(() => {
        expect(screen.getByLabelText(/Shop Domain/i)).toBeInTheDocument();
      });

      const input = screen.getByLabelText(/Shop Domain/i);
      await user.type(input, "my-store.myshopify.com");

      const submitButton = screen.getByRole("button", { name: /Continue with Shopify/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/Too many/i)).toBeInTheDocument();
      });
    });

    it("shows session expired error", async () => {
      vi.mocked(global.fetch).mockImplementation((url) => {
        if (String(url).includes("/api/login/session")) {
          return createMockFetchResponse(
            { error: "session_expired", error_description: "Session expired", error_code: "SESSION_EXPIRED" },
            false,
            410
          );
        }
        return createMockFetchResponse({}, false, 404);
      });

      renderWithProviders(<LoginPage />, {
        routerProps: { initialEntries: ["/login?auth_session=expired-session"] },
      });

      // The error state shows an error banner, not the expired page (since SESSION_EXPIRED is set in response)
      await waitFor(() => {
        expect(screen.getByText(/Session expired/i)).toBeInTheDocument();
      });
    });
  });

  describe("Domain Validation Regex", () => {
    const SHOP_DOMAIN_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;

    it("accepts valid shop domains", () => {
      const validDomains = [
        "my-store.myshopify.com",
        "store123.myshopify.com",
        "a.myshopify.com",
        "test-shop-name.myshopify.com",
        "UPPERCASE.myshopify.com",
        "Mixed-Case123.myshopify.com",
      ];

      validDomains.forEach((domain) => {
        expect(SHOP_DOMAIN_REGEX.test(domain)).toBe(true);
      });
    });

    it("rejects invalid shop domains", () => {
      const invalidDomains = [
        "my-store.shopify.com",
        "-my-store.myshopify.com",
        "my_store.myshopify.com",
        "my store.myshopify.com",
        ".myshopify.com",
        "myshopify.com",
        "store@123.myshopify.com",
        "",
      ];

      invalidDomains.forEach((domain) => {
        expect(SHOP_DOMAIN_REGEX.test(domain)).toBe(false);
      });
    });
  });
});
