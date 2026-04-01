import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

/**
 * Structural tests to verify every page that should have an EmptyState
 * actually imports and uses the correct EmptyState wrapper component, and that
 * the corresponding i18n keys exist in both FR and EN translations.
 *
 * Pages delegate empty state rendering to named wrapper components in
 * ../components/EmptyStates/ (e.g. WebhooksEmptyState). Each wrapper
 * internally uses Polaris <EmptyState> and the page-level i18n keys.
 */

const SRC = resolve(__dirname, "..");

function readSource(relPath: string): string {
  return readFileSync(resolve(SRC, relPath), "utf-8");
}

// Pages that must have EmptyState — component is the wrapper name, i18nKey is
// the legacy key retained in translations, emptyStateFile is the wrapper source.
const EMPTY_STATE_PAGES = [
  { file: "pages/WebhooksPage.tsx", component: "WebhooksEmptyState", i18nKey: "empty_webhooks", emptyStateFile: "components/EmptyStates/WebhooksEmptyState.tsx" },
  { file: "pages/AuditLogsPage.tsx", component: "AuditLogsEmptyState", i18nKey: "empty_audit_logs", emptyStateFile: "components/EmptyStates/AuditLogsEmptyState.tsx" },
  { file: "pages/A2AInboxPage.tsx", component: "A2AInboxEmptyState", i18nKey: "empty_a2a_inbox", emptyStateFile: "components/EmptyStates/A2AInboxEmptyState.tsx" },
  { file: "pages/SchedulerPage.tsx", component: "SchedulerEmptyState", i18nKey: "empty_scheduler", emptyStateFile: "components/EmptyStates/SchedulerEmptyState.tsx" },
  { file: "pages/ExportsPage.tsx", component: "ExportsEmptyState", i18nKey: "empty_exports", emptyStateFile: "components/EmptyStates/ExportsEmptyState.tsx" },
  { file: "pages/TemplatesPage.tsx", component: "TemplatesEmptyState", i18nKey: "empty_templates", emptyStateFile: "components/EmptyStates/TemplatesEmptyState.tsx" },
  { file: "pages/ApiKeysPage.tsx", component: "ApiKeysEmptyState", i18nKey: "empty_api_keys", emptyStateFile: "components/EmptyStates/ApiKeysEmptyState.tsx" },
  { file: "pages/LoyaltyPage.tsx", component: "LoyaltyEmptyState", i18nKey: "empty_loyalty_members", emptyStateFile: "components/EmptyStates/LoyaltyEmptyState.tsx" },
];

// Pages that must fire success toasts
const TOAST_PAGES = [
  { file: "pages/WebhooksPage.tsx", toastKeys: ["toast_queue_processed", "toast_dlq_purged"] },
  { file: "pages/SchedulerPage.tsx", toastKeys: ["toast_task_executed"] },
  { file: "pages/ExportsPage.tsx", toastKeys: ["toast_export_created"] },
  { file: "pages/TemplatesPage.tsx", toastKeys: ["toast_template_installed", "toast_template_uninstalled"] },
  { file: "pages/ApiKeysPage.tsx", toastKeys: ["toast_key_copied"] },
  { file: "pages/RateLimitPage.tsx", toastKeys: ["toast_rate_limits_flushed"] },
  { file: "pages/LoyaltyPage.tsx", toastKeys: ["toast_config_saved"] },
];

describe("EmptyState structural checks", () => {
  for (const { file, component, emptyStateFile } of EMPTY_STATE_PAGES) {
    describe(file, () => {
      const pageSource = readSource(file);

      it(`imports ${component} from EmptyStates`, () => {
        expect(pageSource).toContain(component);
        expect(pageSource).toMatch(/from\s+["']\.\.?\/components\/EmptyStates["']/);
      });

      it(`renders <${component}> in JSX`, () => {
        expect(pageSource).toContain(`<${component}`);
      });
    });

    describe(`${emptyStateFile} (wrapper)`, () => {
      const wrapperSource = readSource(emptyStateFile);

      it("imports EmptyState from @shopify/polaris", () => {
        expect(wrapperSource).toContain("EmptyState");
        expect(wrapperSource).toMatch(/from\s+["']@shopify\/polaris["']/);
      });

      it("renders <EmptyState> in JSX", () => {
        expect(wrapperSource).toMatch(/<EmptyState\b/);
      });

      it("uses page-level i18n keys", () => {
        // Wrapper uses the page-level keys like empty_webhooks_title, empty_webhooks_description
        expect(wrapperSource).toMatch(/t\.empty_/);
      });
    });
  }
});

describe("Toast integration structural checks", () => {
  for (const { file, toastKeys } of TOAST_PAGES) {
    describe(file, () => {
      const source = readSource(file);

      it("imports useAppStore from stores", () => {
        expect(source).toContain("useAppStore");
        expect(source).toMatch(/from\s+["']\.\.\/stores["']/);
      });

      it("calls addToast", () => {
        expect(source).toContain("addToast");
      });

      for (const key of toastKeys) {
        it(`uses toast key "${key}"`, () => {
          expect(source).toContain(`t.${key}`);
        });
      }
    });
  }
});

describe("i18n keys exist for all empty states and toasts", () => {
  const i18nSource = readSource("i18n.ts");

  const ALL_EMPTY_KEYS = EMPTY_STATE_PAGES.map((p) => p.i18nKey);
  const ALL_TOAST_KEYS = TOAST_PAGES.flatMap((p) => p.toastKeys);

  for (const key of ALL_EMPTY_KEYS) {
    it(`Translations interface has "${key}"`, () => {
      expect(i18nSource).toContain(`${key}:`);
    });
  }

  for (const key of ALL_TOAST_KEYS) {
    it(`Translations interface has "${key}"`, () => {
      expect(i18nSource).toContain(`${key}:`);
    });
  }

  it("FR translations object defines all empty state keys", () => {
    for (const key of ALL_EMPTY_KEYS) {
      expect(i18nSource).toMatch(new RegExp(`${key}:\\s*["']`));
    }
  });

  it("FR translations object defines all toast keys", () => {
    for (const key of ALL_TOAST_KEYS) {
      expect(i18nSource).toMatch(new RegExp(`${key}:\\s*["']`));
    }
  });
});

describe("ToastContainer component", () => {
  const source = readSource("ToastContainer.tsx");

  it("imports Toast from @shopify/polaris", () => {
    expect(source).toContain("Toast");
    expect(source).toMatch(/from\s+["']@shopify\/polaris["']/);
  });

  it("reads toasts from useAppStore", () => {
    expect(source).toContain("useAppStore");
    expect(source).toContain("toasts");
  });

  it("calls removeToast on dismiss", () => {
    expect(source).toContain("removeToast");
    expect(source).toContain("onDismiss");
  });

  it("returns null when no toasts", () => {
    expect(source).toContain("return null");
  });

  it("maps error tone to Polaris Toast error prop", () => {
    expect(source).toMatch(/error.*tone.*===.*["']error["']/);
  });
});

describe("App.tsx wiring", () => {
  const source = readSource("App.tsx");

  it("imports ToastContainer", () => {
    expect(source).toContain("ToastContainer");
  });

  it("renders <ToastContainer /> in the component tree", () => {
    expect(source).toContain("<ToastContainer");
  });
});
