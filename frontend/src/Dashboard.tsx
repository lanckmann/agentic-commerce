import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from "react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  Grid,
  Badge,
  Banner,
  SkeletonBodyText,
  Box,
  InlineStack,
  Divider,
  Button,
  Tooltip,
  FooterHelp,
  Link,
  Popover,
  Tabs,
  Modal,
  DataTable,
} from "@shopify/polaris";
import {
  QuestionCircleIcon,
  ExternalIcon,
  ViewIcon,
  HideIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  LayoutColumns3Icon,
  ListBulletedIcon,
} from "@shopify/polaris-icons";
import { useApiClient } from "./hooks/useApiClient";
import { useAppStore } from "./stores";
import { DashboardEmptyState } from "./components/EmptyStates";
import { ErrorBanner } from "./components/ErrorBanner";
import { EmbedGuide } from "./components/EmbedGuide";
import { SupportButton } from "./components/SupportButton";
import { useI18n } from "./i18n";
import { AnalyticsEvents, identifyMerchant } from "./lib/analytics";
import { formatCurrency, formatRelativeTime } from "./utils/format";
import { categorizeError } from "./utils/errorMessages";
import type { CategorizedError } from "./utils/errorMessages";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useDashboardLayout, type WidgetId } from "./hooks/useDashboardLayout";
import { HealthBadge } from "./components/HealthBadge";
import dashboardStyles from "./Dashboard.module.css";

// Lazy-loaded heavy tab components
const AnalyticsFunnel = lazy(() => import("./AnalyticsFunnel").then(m => ({ default: m.AnalyticsFunnel })));
const PlanSelector = lazy(() => import("./PlanSelector").then(m => ({ default: m.PlanSelector })));
const OnboardingWizard = lazy(() => import("./OnboardingWizard").then(m => ({ default: m.OnboardingWizard })));
const TimeToValueWidget = lazy(() => import("./TimeToValueWidget").then(m => ({ default: m.TimeToValueWidget })));
const ActivityLog = lazy(() => import("./ActivityLog").then(m => ({ default: m.ActivityLog })));

const VIEW_MODE_KEY = "dashboard_view_mode";
type ViewMode = "normal" | "compact";

function getInitialViewMode(): ViewMode {
  try {
    const stored = localStorage.getItem(VIEW_MODE_KEY);
    if (stored === "compact") return "compact";
  } catch { /* ignore */ }
  return "normal";
}

const WIDGET_NAMES: Record<WidgetId, string> = {
  performance: "widget_performance",
  roi: "widget_roi",
  funnel: "widget_funnel",
  ttv: "widget_ttv",
};

interface PlanInfo {
  slug: string;
  name: string;
  amount: number;
  currency: string;
  maxAiOrders: number | null;
  maxProducts: number;
}

interface DashboardStats {
  period: {
    start: string;
    end: string;
  };
  plan: PlanInfo;
  usage: {
    ai_attributed_orders: number;
    ai_attributed_revenue: number;
    order_limit: number | null;
    limit_reached: boolean;
  };
  roi: {
    incremental_revenue: number;
    subscription_cost: number;
    roi_percentage: number;
  };
}

// Configurable help URLs — can be overridden via environment variables
const HELP_URLS = {
  documentation: import.meta.env.VITE_HELP_DOCS_URL || "https://docs.agenticcommerce.com",
  supportEmail: import.meta.env.VITE_HELP_SUPPORT_EMAIL || "support@agenticcommerce.com",
  reportBug: import.meta.env.VITE_HELP_BUG_URL || "https://github.com/agenticcommerce/issues/new",
  integrationGuide: import.meta.env.VITE_HELP_INTEGRATION_URL || "https://docs.agenticcommerce.com/integration",
};

const PLAN_TIERS = [
  { slug: "free", name: "Free", price: 0 },
  { slug: "starter", name: "Starter", price: 9.99 },
  { slug: "growth", name: "Growth", price: 23.99 },
  { slug: "enterprise", name: "Enterprise", price: 99.99 },
];

// Tab slug ↔ index mapping for deep linking
const TAB_SLUGS = ["overview", "analytics", "plans", "configuration"] as const;
type TabSlug = typeof TAB_SLUGS[number];

function getInitialTabIndex(): number {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get("tab") as TabSlug | null;
  const idx = tab ? TAB_SLUGS.indexOf(tab) : -1;
  return idx >= 0 ? idx : 0;
}

function updateTabQueryParam(slug: TabSlug) {
  const url = new URL(window.location.href);
  url.searchParams.set("tab", slug);
  window.history.replaceState({}, "", url.toString());
}

const TabSkeleton = () => (
  <Card><SkeletonBodyText lines={6} /></Card>
);

export function Dashboard() {
  const { t, locale } = useI18n();
  const numLocale = locale === "en" ? "en-US" : "fr-FR";

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);
  const [helpPopover, setHelpPopover] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [selectedTab, setSelectedTab] = useState(getInitialTabIndex);
  const addToast = useAppStore.getState().addToast;
  const [showOnboarding, setShowOnboarding] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("onboarding") === "true" || params.get("billing_confirmed") === "true";
  });
  const [showEmptyState, setShowEmptyState] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>(getInitialViewMode);
  const isCompact = viewMode === "compact";

  const api = useApiClient();
  const dashboardLayout = useDashboardLayout();

  const tabs = [
    { id: "tab-overview", content: t.tab_overview, accessibilityLabel: t.tab_overview },
    { id: "tab-analytics", content: t.tab_analytics, accessibilityLabel: t.tab_analytics },
    { id: "tab-plans", content: t.tab_plans, accessibilityLabel: t.tab_plans },
    { id: "tab-configuration", content: t.tab_configuration, accessibilityLabel: t.tab_configuration },
  ];

  const handleTabChange = useCallback((index: number) => {
    setSelectedTab(index);
    updateTabQueryParam(TAB_SLUGS[index]);
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.get<DashboardStats>("/api/dashboard/stats");
      if (!response.ok) {
        setError(categorizeError(response.status, "DASHBOARD_STATS", t));
        return;
      }
      setStats(response.data);
      setLastUpdated(new Date());
    } catch {
      setError(categorizeError(0, "DASHBOARD_STATS", t));
    } finally {
      setLoading(false);
    }
  }, [api.get, t]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  // Track dashboard view and identify merchant when stats load
  useEffect(() => {
    if (stats) {
      const urlParams = new URLSearchParams(window.location.search);
      const shopDomain = urlParams.get("shop") || "";
      if (shopDomain) {
        identifyMerchant(shopDomain, {
          plan: stats.plan.slug,
          plan_price: stats.plan.amount,
        });
        AnalyticsEvents.dashboardViewed(shopDomain);
      }
      // Show empty state if no AI activity yet
      if (stats.usage.ai_attributed_orders === 0 && stats.usage.ai_attributed_revenue === 0 && !showOnboarding) {
        setShowEmptyState(true);
      }
    }
  }, [stats, showOnboarding]);

  // Compact view persistence
  const toggleViewMode = useCallback(() => {
    setViewMode((prev) => {
      const next = prev === "normal" ? "compact" : "normal";
      try { localStorage.setItem(VIEW_MODE_KEY, next); } catch { /* ignore */ }
      return next;
    });
  }, []);

  // Notification toggle for keyboard shortcut (dispatches event to NotificationBell)
  const toggleNotifications = useCallback(() => {
    window.dispatchEvent(new CustomEvent("toggle-notifications"));
  }, []);

  // Keyboard shortcuts
  useKeyboardShortcuts({
    onRefresh: fetchStats,
    onToggleNotifications: toggleNotifications,
    onNavigatePlans: () => handleTabChange(2),
    onShowHelp: () => setShortcutsModalOpen((prev) => !prev),
    onEscape: () => {
      setShortcutsModalOpen(false);
      setHelpPopover(null);
      dashboardLayout.setEditMode(false);
    },
  });

  // Heading variant helpers for compact mode
  const headingXl = isCompact ? "headingLg" as const : "headingXl" as const;
  const headingLg = isCompact ? "headingMd" as const : "headingLg" as const;
  const cardGap = isCompact ? "200" as const : "300" as const;

  if (loading) {
    return (
      <Page title={t.dashboard_title} titleMetadata={<HealthBadge />}>
        <Grid>
          <Grid.Cell columnSpan={{ xs: 6, sm: 6, md: 6, lg: 6, xl: 6 }}>
            <Card><SkeletonBodyText lines={6} /></Card>
          </Grid.Cell>
        </Grid>
      </Page>
    );
  }

  if (error) {
    return (
      <Page title={t.dashboard_title} titleMetadata={<HealthBadge />}>
        <Grid>
          <Grid.Cell columnSpan={{ xs: 6, sm: 6, md: 6, lg: 6, xl: 6 }}>
            <ErrorBanner
              error={error}
              onRetry={fetchStats}
              onDismiss={() => setError(null)}
            />
          </Grid.Cell>
        </Grid>
      </Page>
    );
  }

  if (!stats) return null;

  const roiBadgeTone = stats.roi.roi_percentage > 0 ? "success" : "attention";
  const currentTierIdx = PLAN_TIERS.findIndex((tier) => tier.slug === stats.plan.slug);
  const canUpgrade = currentTierIdx < PLAN_TIERS.length - 1;

  // Show empty state with onboarding checklist if no AI data
  if (showEmptyState && !showOnboarding) {
    return (
      <Page title={t.dashboard_title} titleMetadata={<HealthBadge />}>
        <DashboardEmptyState
          onStartSetup={() => {
            setShowEmptyState(false);
            setShowOnboarding(true);
          }}
        />
      </Page>
    );
  }

  // ─── Widget renderers ──────────────────────────────────────────────────────
  const widgetRenderers: Record<WidgetId, () => React.ReactNode> = useMemo(() => ({
    performance: () => (
      <Card>
        <BlockStack gap={cardGap}>
          <InlineStack align="space-between" blockAlign="center">
            <Text as="h2" variant="headingMd">{t.ai_performance}</Text>
            <InlineStack gap="200" blockAlign="center">
              <Tooltip content={t.tooltip_roi.replace("{amount}", (stats.roi.roi_percentage / 100).toFixed(2))}>
                <Badge tone={roiBadgeTone}>
                  {`ROI ${stats.roi.roi_percentage > 0 ? "+" : ""}${stats.roi.roi_percentage}%`}
                </Badge>
              </Tooltip>
              <Popover
                active={helpPopover === "ai_performance"}
                activator={
                  <Button
                    variant="plain"
                    icon={QuestionCircleIcon}
                    onClick={() => setHelpPopover(helpPopover === "ai_performance" ? null : "ai_performance")}
                    accessibilityLabel={t.help_learn_more}
                  />
                }
                onClose={() => setHelpPopover(null)}
              >
                <Box padding="400" maxWidth="320px">
                  <BlockStack gap="200">
                    <Text as="p" variant="bodySm">{t.help_section_ai_performance}</Text>
                    <Button variant="plain" icon={ExternalIcon} url={HELP_URLS.documentation} external>
                      {t.help_documentation}
                    </Button>
                  </BlockStack>
                </Box>
              </Popover>
            </InlineStack>
          </InlineStack>
          <Divider />
          <BlockStack gap="200">
            <Tooltip content={t.tooltip_ai_revenue}>
              <Text as="p" variant="bodySm" tone="subdued">{t.ai_attributed_revenue}</Text>
            </Tooltip>
            <Text as="p" variant={headingXl}>
              {formatCurrency(stats.usage.ai_attributed_revenue, stats.plan.currency, numLocale)}
            </Text>
          </BlockStack>
          <BlockStack gap="200">
            <Tooltip content={t.tooltip_ai_orders}>
              <Text as="p" variant="bodySm" tone="subdued">{t.ai_orders}</Text>
            </Tooltip>
            <Text as="p" variant={headingLg}>
              {stats.usage.ai_attributed_orders}
              {stats.usage.order_limit !== null && (
                <Text as="span" variant="bodySm" tone="subdued">
                  {" "}/ {stats.usage.order_limit}
                </Text>
              )}
            </Text>
          </BlockStack>
          {stats.usage.limit_reached && (
            <Banner tone="warning"><p>{t.order_limit_reached}</p></Banner>
          )}
          {!isCompact && (
            <Text as="p" variant="bodySm" tone="subdued">
              {t.period_label} : {new Date(stats.period.start).toLocaleDateString(numLocale)} — {new Date(stats.period.end).toLocaleDateString(numLocale)}
            </Text>
          )}
        </BlockStack>
      </Card>
    ),

    roi: () => (
      <Card>
        <BlockStack gap={cardGap}>
          <InlineStack align="space-between" blockAlign="center">
            <Text as="h2" variant="headingMd">{t.current_plan}</Text>
          </InlineStack>
          <Divider />
          <BlockStack gap="200">
            <Text as="p" variant="bodySm" tone="subdued">{t.plan}</Text>
            <Text as="p" variant={headingLg}>{stats.plan.name}</Text>
          </BlockStack>
          {!isCompact && (
            <BlockStack gap="200">
              <Text as="p" variant="bodySm" tone="subdued">{t.subscription}</Text>
              <Text as="p" variant={headingLg}>
                {stats.plan.amount === 0
                  ? t.free
                  : `${formatCurrency(stats.plan.amount, stats.plan.currency, numLocale)}${t.per_month}`}
              </Text>
            </BlockStack>
          )}
          {!isCompact && (
            <Text as="p" variant="bodySm" tone="subdued">
              {t.incremental_revenue} : {formatCurrency(stats.roi.incremental_revenue, stats.plan.currency, numLocale)}
            </Text>
          )}
          {canUpgrade && (
            <Button url="/api/billing/upgrade" size="slim">{t.upgrade_plan}</Button>
          )}
        </BlockStack>
      </Card>
    ),

    funnel: () => (
      <Card>
        <BlockStack gap={cardGap}>
          <Text as="h2" variant="headingMd">{t.ai_funnel}</Text>
          <Divider />
          <Box padding="200" background="bg-surface-secondary" borderRadius="200">
            <BlockStack gap="050">
              <Text as="p" variant="bodySm" tone="subdued">{t.ai_attributed_revenue}</Text>
              <Text as="p" variant={headingLg}>
                {formatCurrency(stats.usage.ai_attributed_revenue, stats.plan.currency, numLocale)}
              </Text>
            </BlockStack>
          </Box>
          <Box padding="200" background="bg-surface-secondary" borderRadius="200">
            <BlockStack gap="050">
              <Text as="p" variant="bodySm" tone="subdued">{t.ai_orders}</Text>
              <Text as="p" variant={headingLg}>{stats.usage.ai_attributed_orders}</Text>
            </BlockStack>
          </Box>
          {!isCompact && (
            <Box padding="200" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="050">
                <Text as="p" variant="bodySm" tone="subdued">{t.max_products}</Text>
                <Text as="p" variant={headingLg}>{stats.plan.maxProducts}</Text>
              </BlockStack>
            </Box>
          )}
          <Button variant="plain" onClick={() => handleTabChange(1)}>{t.tab_analytics} →</Button>
        </BlockStack>
      </Card>
    ),

    ttv: () => (
      <Suspense fallback={<TabSkeleton />}>
        <TimeToValueWidget />
      </Suspense>
    ),
  }), [stats, t, numLocale, helpPopover, roiBadgeTone, canUpgrade, isCompact, headingXl, headingLg, cardGap, handleTabChange]);

  // Widget wrapper with edit mode controls
  const renderWidget = (widgetId: WidgetId) => {
    const widgetNameKey = WIDGET_NAMES[widgetId];
    const isHidden = dashboardLayout.layout.hidden.includes(widgetId);
    const idx = dashboardLayout.layout.order.indexOf(widgetId);

    if (dashboardLayout.editMode) {
      return (
        <Grid.Cell key={widgetId} columnSpan={{ xs: 6, sm: 6, md: 3, lg: 3, xl: 3 }}>
          <div className={dashboardStyles["widget-edit-overlay"]}>
            <div className={dashboardStyles["widget-edit-controls"]}>
              <Button
                variant="plain"
                icon={isHidden ? HideIcon : ViewIcon}
                onClick={() => dashboardLayout.toggleVisibility(widgetId)}
                accessibilityLabel={isHidden ? "Hide" : "Show"}
                size="micro"
              />
              <Text as="span" variant="bodySm" fontWeight="semibold">
                {(t as unknown as Record<string, string>)[widgetNameKey]}
              </Text>
              <Button
                variant="plain"
                icon={ArrowUpIcon}
                onClick={() => dashboardLayout.moveWidget(widgetId, "up")}
                disabled={idx === 0}
                accessibilityLabel="Move up"
                size="micro"
              />
              <Button
                variant="plain"
                icon={ArrowDownIcon}
                onClick={() => dashboardLayout.moveWidget(widgetId, "down")}
                disabled={idx === dashboardLayout.layout.order.length - 1}
                accessibilityLabel="Move down"
                size="micro"
              />
            </div>
            <div style={{ opacity: isHidden ? 0.4 : 1 }}>
              {widgetRenderers[widgetId]()}
            </div>
          </div>
        </Grid.Cell>
      );
    }

    return (
      <Grid.Cell key={widgetId} columnSpan={{ xs: 6, sm: 6, md: 3, lg: 3, xl: 3 }}>
        {widgetRenderers[widgetId]()}
      </Grid.Cell>
    );
  };

  // ─── Tab: Vue d'ensemble (Overview) ─────────────────────────────────────────
  const renderOverviewTab = () => (
    <BlockStack gap="400">
      {/* Customization & Compact controls */}
      <InlineStack align="space-between" blockAlign="center">
        <InlineStack gap="200">
          {dashboardLayout.editMode ? (
            <>
              <Button onClick={() => dashboardLayout.setEditMode(false)} size="slim">{t.customize_done}</Button>
              <Button variant="plain" onClick={dashboardLayout.resetLayout} size="slim">{t.customize_reset}</Button>
            </>
          ) : (
            <Button variant="plain" onClick={() => dashboardLayout.setEditMode(true)} size="slim">{t.customize}</Button>
          )}
        </InlineStack>
        <Tooltip content={isCompact ? t.normal_view : t.compact_view}>
          <Button
            variant="plain"
            icon={isCompact ? LayoutColumns3Icon : ListBulletedIcon}
            onClick={toggleViewMode}
            accessibilityLabel={isCompact ? t.normal_view : t.compact_view}
          />
        </Tooltip>
      </InlineStack>

      {/* Widget grid — respects order and visibility */}
      <div className={isCompact ? dashboardStyles["compact-wrapper"] : undefined}>
        <Grid>
          {dashboardLayout.editMode
            ? dashboardLayout.layout.order.map((id) => renderWidget(id))
            : dashboardLayout.visibleWidgets.map((id) => renderWidget(id))
          }
        </Grid>
      </div>

      {/* Activity Log */}
      <Suspense fallback={<TabSkeleton />}>
        <ActivityLog />
      </Suspense>

      {/* Last updated info */}
      <InlineStack gap="200" blockAlign="center">
        <Text as="p" variant="bodySm" tone={lastUpdated && (Date.now() - lastUpdated.getTime() > 600000) ? "caution" : "subdued"}>
          {lastUpdated
            ? `${t.last_updated} : ${formatRelativeTime(lastUpdated, t)}`
            : ""}
        </Text>
        <Button variant="plain" size="micro" onClick={fetchStats}>{t.refresh}</Button>
      </InlineStack>
    </BlockStack>
  );

  // ─── Tab: Analytics ─────────────────────────────────────────────────────────
  const renderAnalyticsTab = () => (
    <Suspense fallback={<TabSkeleton />}>
      <AnalyticsFunnel />
    </Suspense>
  );

  // ─── Tab: Plans ─────────────────────────────────────────────────────────────
  const renderPlansTab = () => (
    <Suspense fallback={<TabSkeleton />}>
      <PlanSelector
        currentPlanSlug={stats.plan.slug}
        onPlanChanged={fetchStats}
      />
    </Suspense>
  );

  // ─── Tab: Configuration ─────────────────────────────────────────────────────
  const renderConfigurationTab = () => (
    <BlockStack gap="500">
      {showOnboarding && (
        <Suspense fallback={<TabSkeleton />}>
          <OnboardingWizard
            shopDomain={new URLSearchParams(window.location.search).get("shop") || ""}
            onComplete={() => {
              setShowOnboarding(false);
              fetchStats();
            }}
          />
        </Suspense>
      )}
      {!showOnboarding && (
        <Button onClick={() => setShowOnboarding(true)}>{t.onboarding_start}</Button>
      )}
      <EmbedGuide
        integrationGuideUrl={HELP_URLS.integrationGuide}
        onToast={(msg) => addToast({ content: msg })}
      />
    </BlockStack>
  );

  const tabPanels = [renderOverviewTab, renderAnalyticsTab, renderPlansTab, renderConfigurationTab];

  return (
    <Page
      title={t.dashboard_title}
      titleMetadata={<HealthBadge />}
      primaryAction={<Button onClick={fetchStats} loading={loading} accessibilityLabel={t.refresh}>{t.refresh}</Button>}
    >
      <BlockStack gap="500">
        <Tabs tabs={tabs} selected={selectedTab} onSelect={handleTabChange}>
          <Box paddingBlockStart="400">
            {tabPanels[selectedTab]()}
          </Box>
        </Tabs>

        {/* Footer Help */}
        <FooterHelp>
          <InlineStack gap="400">
            <Link url={HELP_URLS.documentation} external>{t.help_documentation}</Link>
            <Link url={`mailto:${HELP_URLS.supportEmail}`}>{t.help_contact_support}</Link>
            <Link url={HELP_URLS.reportBug} external>{t.help_report_bug}</Link>
            <Button variant="plain" onClick={() => setShortcutsModalOpen(true)}>
              {t.shortcuts_footer_label}
            </Button>
          </InlineStack>
        </FooterHelp>
      </BlockStack>

      {/* Keyboard Shortcuts Help Modal */}
      <Modal
        open={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
        title={t.shortcuts_modal_title}
      >
        <Modal.Section>
          <DataTable
            columnContentTypes={["text", "text"]}
            headings={[t.shortcuts_key, t.shortcuts_action]}
            rows={[
              [<span className={dashboardStyles["shortcut-key"]}>R</span>, t.shortcut_refresh],
              [<span className={dashboardStyles["shortcut-key"]}>N</span>, t.shortcut_notifications],
              [<span className={dashboardStyles["shortcut-key"]}>P</span>, t.shortcut_plans],
              [<span className={dashboardStyles["shortcut-key"]}>?</span>, t.shortcut_help],
              [<span className={dashboardStyles["shortcut-key"]}>Esc</span>, t.shortcut_close],
            ]}
          />
        </Modal.Section>
      </Modal>

      {/* Floating Support Button — outside tabs, lazy-loaded */}
      <SupportButton
        supportEmail={HELP_URLS.supportEmail}
        helpCenterUrl={HELP_URLS.documentation}
        onToast={(msg) => addToast({ content: msg })}
      />

    </Page>
  );
}
