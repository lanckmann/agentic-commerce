import { useState, useMemo, useEffect, ReactNode } from "react";
import { AppProvider } from "@shopify/polaris";
import { Provider } from "@shopify/app-bridge-react";
import "@shopify/polaris/build/esm/styles.css";
import frTranslations from "@shopify/polaris/locales/fr.json";
import enTranslations from "@shopify/polaris/locales/en.json";
import { NotificationBell } from "./NotificationBell";
import { AppNavigation } from "./AppNavigation";
import { ErrorBoundary } from "./ErrorBoundary";
import { ToastContainer } from "./ToastContainer";
import { I18nContext, Locale, getTranslations } from "./i18n";
import { usePageVisibility } from "./hooks/usePageVisibility";
import { initAnalytics, identifyMerchant, trackEvent } from "./lib/analytics";
import { AuthenticatedFetchProvider } from "./hooks/AuthenticatedFetchProvider";

function getAppBridgeConfig() {
  const urlParams = new URLSearchParams(window.location.search);
  const host = urlParams.get("host") || "";
  const apiKey = import.meta.env.VITE_SHOPIFY_API_KEY || "";

  return { apiKey, host, forceRedirect: true };
}

/**
 * Conditionally wraps children in Shopify App Bridge Provider + AuthenticatedFetchProvider.
 * Only mounts when running inside a Shopify admin iframe (host param present).
 * Outside Shopify, children use native fetch via the default FetchContext.
 */
function AppBridgeWrapper({ children }: { children: ReactNode }) {
  const config = getAppBridgeConfig();
  if (config.host && config.apiKey) {
    return (
      <Provider config={config}>
        <AuthenticatedFetchProvider>{children}</AuthenticatedFetchProvider>
      </Provider>
    );
  }
  return <>{children}</>;
}

function detectInitialLocale(): Locale {
  const urlParams = new URLSearchParams(window.location.search);
  const langParam = urlParams.get("lang");
  if (langParam === "en") return "en";
  if (langParam === "fr") return "fr";

  const browserLang = navigator.language?.slice(0, 2);
  if (browserLang === "en") return "en";
  return "fr";
}

const POLARIS_TRANSLATIONS: Record<Locale, Record<string, unknown>> = {
  fr: frTranslations,
  en: enTranslations,
};

export default function App() {
  usePageVisibility(); // Track page visibility
  const [locale, setLocale] = useState<Locale>(detectInitialLocale);

  // Initialize analytics on mount
  useEffect(() => {
    initAnalytics();

    // Extract shop domain from URL params for identification
    const urlParams = new URLSearchParams(window.location.search);
    const shop = urlParams.get("shop");
    if (shop) {
      identifyMerchant(shop, { locale });
      trackEvent("dashboard_viewed", { shop_domain: shop });
    }
  }, []);

  const i18nValue = useMemo(
    () => ({
      locale,
      t: getTranslations(locale),
      setLocale,
    }),
    [locale]
  );

  return (
    <I18nContext.Provider value={i18nValue}>
      <AppProvider i18n={POLARIS_TRANSLATIONS[locale] as any}>
        <ErrorBoundary>
          <AppBridgeWrapper>
            <div style={{ position: "relative" }}>
              <div style={{ position: "fixed", top: 12, right: 24, zIndex: 200, display: "flex", gap: 8, alignItems: "center" }}>
                <button
                  onClick={() => setLocale(locale === "fr" ? "en" : "fr")}
                  style={{
                    background: "none",
                    border: "1px solid var(--p-color-border)",
                    borderRadius: 6,
                    padding: "4px 10px",
                    cursor: "pointer",
                    fontSize: 13,
                    color: "var(--p-color-text)",
                  }}
                  title={i18nValue.t.switch_language}
                  aria-label={i18nValue.t.switch_language}
                >
                  {locale === "fr" ? "EN" : "FR"}
                </button>
                <NotificationBell />
              </div>
              <AppNavigation />
              <ToastContainer />
            </div>
          </AppBridgeWrapper>
        </ErrorBoundary>
      </AppProvider>
    </I18nContext.Provider>
  );
}
