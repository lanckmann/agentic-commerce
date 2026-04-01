import { useState, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Frame, Navigation, TopBar } from "@shopify/polaris";
import {
  HomeIcon,
  HeartIcon,
  KeyIcon,
  ChatIcon,
  CreditCardIcon,
  StatusActiveIcon,
  LockIcon,
  CalendarIcon,
  NotificationIcon,
  ExportIcon,
  ChartVerticalFilledIcon,
  ClockIcon,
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
  const dashboardItems = useMemo(() => {
    const items = [
      // Core MVP: Always visible
      { label: t.dashboard_title.replace("Agentic Commerce ", ""), icon: HomeIcon, ...nav("/") },
      { label: t.analytics_title, icon: ChartVerticalFilledIcon, ...nav("/analytics") },
    ];

    // Nice-to-have: A2A Inbox (controlled by existing a2a_messaging flag)
    if (isEnabled("a2a_messaging")) {
      items.push({ label: t.a2a_inbox, icon: ChatIcon, ...nav("/a2a") });
    }

    // Premature: Loyalty Program (controlled by existing loyalty_program flag)
    if (isEnabled("loyalty_program")) {
      items.push({ label: t.loyalty_program, icon: HeartIcon, ...nav("/loyalty") });
    }

    return items;
  }, [t, location.pathname, isEnabled]);

  const developerItems = useMemo(() => {
    const items = [];

    // Nice-to-have: API Keys
    if (isEnabled("page_api_keys")) {
      items.push({ label: t.api_keys, icon: KeyIcon, ...nav("/api-keys") });
    }

    // Premature: Templates Marketplace
    if (isEnabled("page_templates")) {
      items.push({ label: t.templates_marketplace, icon: NotificationIcon, ...nav("/templates") });
    }

    return items;
  }, [t, location.pathname, isEnabled]);

  const systemItems = useMemo(() => {
    const items = [
      // Core MVP: Health page always visible
      { label: t.system_health, icon: StatusActiveIcon, ...nav("/health") },
    ];

    // Premature: Scheduler
    if (isEnabled("page_scheduler")) {
      items.push({ label: t.scheduled_tasks, icon: CalendarIcon, ...nav("/scheduler") });
    }

    // Premature: Webhooks
    if (isEnabled("page_webhooks")) {
      items.push({ label: t.webhook_queue, icon: NotificationIcon, ...nav("/webhooks") });
    }

    // Premature: Rate Limit
    if (isEnabled("page_rate_limit")) {
      items.push({ label: t.rate_limiting, icon: ClockIcon, ...nav("/rate-limit") });
    }

    // Premature: Audit Logs
    if (isEnabled("page_audit_logs")) {
      items.push({ label: t.audit_logs, icon: LockIcon, ...nav("/audit") });
    }

    // Nice-to-have: Data Export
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
      {/* Only show Developer section if there are items */}
      {developerItems.length > 0 && (
        <Navigation.Section
          title={t.developer_api}
          items={developerItems}
        />
      )}
      <Navigation.Section
        title={t.system_health}
        separator
        items={systemItems}
      />
      <Navigation.Section
        title={t.subscription}
        separator
        items={[
          // Core MVP: Billing always visible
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
