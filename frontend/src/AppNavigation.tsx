import { useState, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Frame, Navigation, TopBar } from "@shopify/polaris";
import {
  HomeIcon,
  KeyIcon,
  ChatIcon,
  CreditCardIcon,
  ExportIcon,
  ChartVerticalFilledIcon,
} from "@shopify/polaris-icons";
import { useI18n } from "./i18n";
import { AppRoutes } from "./routes";
import { useFeatureFlags } from "./hooks/useFeatureFlags";

export function AppNavigation() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileNavActive, setMobileNavActive] = useState(false);
  const { isEnabled } = useFeatureFlags();

  const toggleMobileNav = () => setMobileNavActive((v) => !v);

  const nav = (path: string) => ({
    selected: location.pathname === path,
    onClick: () => {
      navigate(path);
      setMobileNavActive(false);
    },
  });

  // ─── Build navigation items conditionally based on feature flags ─────────────
  // Simplified nav: only show pages that matter at this stage.
  // Hidden pages (Health, Audit, Webhooks, Scheduler, Rate Limit, Loyalty, Templates)
  // remain accessible via direct URL — see routes.tsx.

  const dashboardItems = useMemo(() => {
    const items = [
      { label: t.dashboard_title.replace("Agentic Commerce ", ""), icon: HomeIcon, ...nav("/") },
      { label: t.analytics_title, icon: ChartVerticalFilledIcon, ...nav("/analytics") },
    ];

    if (isEnabled("a2a_messaging")) {
      items.push({ label: t.a2a_inbox, icon: ChatIcon, ...nav("/a2a") });
    }

    return items;
  }, [t, location.pathname, isEnabled]);

  const toolsItems = useMemo(() => {
    const items = [];

    if (isEnabled("page_api_keys")) {
      items.push({ label: t.api_keys, icon: KeyIcon, ...nav("/api-keys") });
    }

    if (isEnabled("page_exports")) {
      items.push({ label: t.data_export, icon: ExportIcon, ...nav("/exports") });
    }

    return items;
  }, [t, location.pathname, isEnabled]);

  const navigationMarkup = (
    <Navigation location="/">
      <Navigation.Section
        title={t.dashboard_title}
        items={dashboardItems}
      />
      {toolsItems.length > 0 && (
        <Navigation.Section
          title={t.developer_api}
          separator
          items={toolsItems}
        />
      )}
      <Navigation.Section
        title={t.subscription}
        separator
        items={[
          { label: t.subscription, icon: CreditCardIcon, ...nav("/billing") },
        ]}
      />
    </Navigation>
  );

  const topBarMarkup = (
    <TopBar
      showNavigationToggle
      onNavigationToggle={toggleMobileNav}
    />
  );

  return (
    <Frame
      topBar={topBarMarkup}
      navigation={navigationMarkup}
      showMobileNavigation={mobileNavActive}
      onNavigationDismiss={toggleMobileNav}
    >
      <AppRoutes />
    </Frame>
  );
}
