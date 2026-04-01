import React, { ReactElement } from "react";
import { render, RenderOptions } from "@testing-library/react";
import { MemoryRouter, MemoryRouterProps } from "react-router-dom";
import { AppProvider } from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";

// ─── Wrapper with all providers ──────────────────────────────────────────────
interface AllProvidersProps {
  children: React.ReactNode;
  routerProps?: MemoryRouterProps;
}

function AllProviders({ children, routerProps }: AllProvidersProps) {
  return (
    <AppProvider i18n={enTranslations}>
      <MemoryRouter {...routerProps}>{children}</MemoryRouter>
    </AppProvider>
  );
}

// ─── Custom render function ──────────────────────────────────────────────────
interface CustomRenderOptions extends Omit<RenderOptions, "wrapper"> {
  routerProps?: MemoryRouterProps;
}

export function renderWithProviders(
  ui: ReactElement,
  options: CustomRenderOptions = {}
) {
  const { routerProps, ...renderOptions } = options;

  return render(ui, {
    wrapper: ({ children }) => (
      <AllProviders routerProps={routerProps}>{children}</AllProviders>
    ),
    ...renderOptions,
  });
}

// ─── Mock API Response helpers ───────────────────────────────────────────────
export function createMockApiResponse<T>(data: T, ok = true, status = 200) {
  return { data, ok, status };
}

export function createMockFetchResponse<T>(data: T, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
    headers: new Headers(),
  } as Response);
}

// ─── Mock Data Factories ─────────────────────────────────────────────────────
export const mockDashboardStats = {
  period: { start: "2024-01-01", end: "2024-01-31" },
  plan: {
    slug: "pro",
    name: "Pro Plan",
    amount: 99,
    currency: "USD",
    maxAiOrders: 1000,
    maxProducts: 500,
  },
  usage: {
    ai_attributed_orders: 150,
    ai_attributed_revenue: 15000,
    order_limit: 1000,
    limit_reached: false,
  },
  roi: {
    incremental_revenue: 12000,
    subscription_cost: 99,
    roi_percentage: 12021,
  },
};

export const mockHealthStatus = {
  status: "healthy" as const,
  timestamp: new Date().toISOString(),
  components: [
    { name: "Database", status: "healthy", latencyMs: 5 },
    { name: "Redis", status: "healthy", latencyMs: 2 },
    { name: "Shopify API", status: "healthy", latencyMs: 120 },
  ],
  memory: {
    heapUsedMB: 150,
    heapTotalMB: 512,
    rssMB: 200,
    usagePercent: 29,
  },
};

export const mockBillingStats = {
  current_plan: {
    name: "Pro",
    price: 99,
    billing_cycle: "month",
  },
  usage: {
    orders_used: 500,
    orders_limit: 1000,
    emails_used: 2500,
    emails_limit: 10000,
  },
};

export const mockAuditLogs = [
  {
    timestamp: new Date().toISOString(),
    action: "user.login",
    severity: "info" as const,
    actor: "admin@example.com",
    details: "User logged in successfully",
  },
  {
    timestamp: new Date().toISOString(),
    action: "settings.update",
    severity: "warning" as const,
    actor: "admin@example.com",
    details: "Settings modified",
  },
];

export const mockAuditStats = {
  total_logs: 1250,
  logs_today: 45,
  by_severity: { info: 1000, warning: 200, error: 40, critical: 10 },
};

export const mockFeatureFlags = {
  subscriptions: { enabled: true },
  a2a_messaging: { enabled: true },
  loyalty_program: { enabled: true },
  advanced_analytics: { enabled: true },
  semantic_engine: { enabled: true },
  priority_support: { enabled: false },
  page_api_keys: { enabled: true },
  page_exports: { enabled: true },
  page_audit_logs: { enabled: true },
  page_rate_limit: { enabled: true },
  page_scheduler: { enabled: true },
  page_templates: { enabled: true },
  page_webhooks: { enabled: true },
};

// ─── Wait utilities ──────────────────────────────────────────────────────────
export const waitForLoadingToFinish = () =>
  new Promise((resolve) => setTimeout(resolve, 0));

// ─── Re-export everything from RTL ──────────────────────────────────────────
export * from "@testing-library/react";
export { default as userEvent } from "@testing-library/user-event";
