import { vi } from "vitest";
import "@testing-library/jest-dom";
import React from "react";

// ─── Mock Shopify App Bridge ─────────────────────────────────────────────────
vi.mock("@shopify/app-bridge-react", () => ({
  Provider: ({ children }: { children: React.ReactNode }) => children,
  useAuthenticatedFetch: () => vi.fn(),
  useAppBridge: () => ({
    dispatch: vi.fn(),
    subscribe: vi.fn(),
    getState: vi.fn(() => ({})),
  }),
}));

// ─── Mock Shopify Polaris CSS ────────────────────────────────────────────────
vi.mock("@shopify/polaris/build/esm/styles.css", () => ({}));

// ─── Mock PostHog ────────────────────────────────────────────────────────────
vi.mock("posthog-js", () => ({
  default: {
    init: vi.fn(),
    identify: vi.fn(),
    capture: vi.fn(),
    reset: vi.fn(),
    people: { set: vi.fn() },
    isFeatureEnabled: vi.fn(() => false),
  },
  posthog: {
    init: vi.fn(),
    identify: vi.fn(),
    capture: vi.fn(),
    reset: vi.fn(),
    people: { set: vi.fn() },
    isFeatureEnabled: vi.fn(() => false),
  },
}));

// ─── Mock Window APIs ────────────────────────────────────────────────────────
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: vi.fn(),
});

// Mock ResizeObserver
global.ResizeObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// Mock IntersectionObserver
global.IntersectionObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// ─── Mock fetch ──────────────────────────────────────────────────────────────
global.fetch = vi.fn();

// ─── Clean up after each test ────────────────────────────────────────────────
afterEach(() => {
  vi.clearAllMocks();
});
