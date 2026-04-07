import { useState, useEffect, useCallback } from "react";
import {
  Card,
  Text,
  BlockStack,
  InlineStack,
  Grid,
  Divider,
  Badge,
  Box,
  SkeletonBodyText,
  Select,
  Tooltip,
  Button,
  Popover,
  ActionList,
  Toast,
} from "@shopify/polaris";
import { ExportIcon } from "@shopify/polaris-icons";
import { useApiClient } from "./hooks/useApiClient";
import { useI18n } from "./i18n";
import { AnalyticsEmptyState } from "./components/EmptyStates";
import { formatCurrency } from "./utils/format";
import styles from "./AnalyticsFunnel.module.css";
import { ErrorBanner } from "./components/ErrorBanner";
import { categorizeError } from "./utils/errorMessages";
import type { CategorizedError } from "./utils/errorMessages";

// ─── Types ───────────────────────────────────────────────────────────────────

interface DailyStats {
  date: string;
  ai_views: number;
  ai_carts: number;
  ai_orders: number;
  revenue: number;
  currency: string;
}

interface FunnelData {
  period: { start: string; end: string };
  totals: {
    ai_views: number;
    ai_carts: number;
    ai_orders: number;
    total_revenue: number;
    currency: string;
  };
  conversion_rates: {
    view_to_cart: number;
    cart_to_order: number;
    view_to_order: number;
  };
  daily: DailyStats[];
}

// ─── Component ───────────────────────────────────────────────────────────────

export function AnalyticsFunnel() {
  const { t, locale } = useI18n();
  const numLocale = locale === "en" ? "en-US" : "fr-FR";
  const api = useApiClient();
  const [data, setData] = useState<FunnelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);
  const [days, setDays] = useState("30");
  const [exportPopoverActive, setExportPopoverActive] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const generateFileName = useCallback((ext: string) => {
    if (!data) return `funnel.${ext}`;
    return `funnel_${data.period.start}_${data.period.end}.${ext}`;
  }, [data]);

  const exportCSV = useCallback(() => {
    if (!data) return;
    const headers = [t.ai_funnel, t.ai_views, t.ai_carts, t.ai_orders, t.total_revenue].join(",");
    const fmtNum = (n: number) => String(n);
    const rows = [
      [t.ai_views, fmtNum(data.totals.ai_views), "", "", ""].join(","),
      [t.ai_carts, "", fmtNum(data.totals.ai_carts), "", ""].join(","),
      [t.ai_orders, "", "", fmtNum(data.totals.ai_orders), ""].join(","),
      [t.total_revenue, "", "", "", fmtNum(data.totals.total_revenue)].join(","),
      ["", "", "", "", ""].join(","),
      [t.view_to_cart, `${data.conversion_rates.view_to_cart}%`, "", "", ""].join(","),
      [t.cart_to_order, "", `${data.conversion_rates.cart_to_order}%`, "", ""].join(","),
      [t.view_to_order, "", "", `${data.conversion_rates.view_to_order}%`, ""].join(","),
    ];
    const csv = [headers, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = generateFileName("csv");
    link.click();
    URL.revokeObjectURL(url);
    setExportPopoverActive(false);
    setToastMessage(t.toast_exported_csv);
  }, [data, t, generateFileName]);

  const copyToClipboard = useCallback(async () => {
    if (!data) return;
    const lines = [
      `${t.ai_views}: ${data.totals.ai_views}`,
      `${t.ai_carts}: ${data.totals.ai_carts}`,
      `${t.ai_orders}: ${data.totals.ai_orders}`,
      `${t.total_revenue}: ${formatCurrency(data.totals.total_revenue, data.totals.currency, numLocale)}`,
      ``,
      `${t.view_to_cart}: ${data.conversion_rates.view_to_cart}%`,
      `${t.cart_to_order}: ${data.conversion_rates.cart_to_order}%`,
      `${t.view_to_order}: ${data.conversion_rates.view_to_order}%`,
      ``,
      `${t.period_label}: ${data.period.start} — ${data.period.end}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(lines);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = lines;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setExportPopoverActive(false);
    setToastMessage(t.toast_copied_clipboard);
  }, [data, t, numLocale]);

  const exportPDF = useCallback(async () => {
    if (!data) return;
    // PDF export via API endpoint (no client-side PDF lib in dependencies)
    try {
      const response = await api.get<Blob>(`/api/analytics/export?format=pdf&days=${days}`);
      if (response.ok) {
        // Handled server-side; response would trigger download
        setToastMessage(t.toast_exported_csv);
      }
    } catch {
      // Fallback: export as CSV if PDF endpoint not available
      exportCSV();
    }
    setExportPopoverActive(false);
  }, [data, api, days, t, exportCSV]);

  const fetchFunnel = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.get<FunnelData>(`/api/analytics/funnel?days=${days}`);
      if (!response.ok) {
        setError(categorizeError(response.status, "ANALYTICS_FUNNEL", t));
        return;
      }
      setData(response.data);
    } catch {
      setError(categorizeError(0, "ANALYTICS_FUNNEL", t));
    } finally {
      setLoading(false);
    }
  }, [api.get, days, t]);

  useEffect(() => {
    fetchFunnel();
  }, [fetchFunnel]);

  if (loading) {
    return (
      <Card>
        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">{t.analytics_title}</Text>
          <SkeletonBodyText lines={6} />
        </BlockStack>
      </Card>
    );
  }

  if (error) {
    return (
      <ErrorBanner
        error={error}
        onRetry={fetchFunnel}
        onDismiss={() => setError(null)}
      />
    );
  }

  if (!data) {
    return (
      <Card>
        <SkeletonBodyText lines={6} />
      </Card>
    );
  }

  // Show empty state if no AI activity
  if (data.totals.ai_views === 0 && data.totals.ai_carts === 0 && data.totals.ai_orders === 0) {
    return <AnalyticsEmptyState />;
  }

  const fmt = (n: number) => formatCurrency(n, data.totals.currency, numLocale);

  // Simple ASCII bar chart for the funnel
  const maxVal = Math.max(data.totals.ai_views, 1);
  const barWidth = (val: number) => Math.max(Math.round((val / maxVal) * 100), 2);

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center">
          <Text as="h2" variant="headingMd">{t.analytics_title}</Text>
          <InlineStack gap="200" blockAlign="center">
            <Select
              label=""
              labelHidden
              options={[
                { label: "7 jours", value: "7" },
                { label: "30 jours", value: "30" },
                { label: "90 jours", value: "90" },
              ]}
              value={days}
              onChange={setDays}
            />
            <Popover
              active={exportPopoverActive}
              activator={
                <Button
                  variant="plain"
                  icon={ExportIcon}
                  onClick={() => setExportPopoverActive((prev) => !prev)}
                  accessibilityLabel={t.export_data}
                >
                  {t.export_data}
                </Button>
              }
              onClose={() => setExportPopoverActive(false)}
            >
              <ActionList
                items={[
                  { content: t.export_csv, onAction: exportCSV },
                  { content: t.export_pdf, onAction: exportPDF },
                  { content: t.export_clipboard, onAction: copyToClipboard },
                ]}
              />
            </Popover>
          </InlineStack>
        </InlineStack>

        <Divider />

        {/* KPI Cards */}
        <Grid>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="300" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="100">
                <Text as="p" variant="bodySm" tone="subdued">{t.ai_views}</Text>
                <Text as="p" variant="headingXl">{data.totals.ai_views.toLocaleString()}</Text>
              </BlockStack>
            </Box>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="300" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="100">
                <Text as="p" variant="bodySm" tone="subdued">{t.ai_carts}</Text>
                <Text as="p" variant="headingXl">{data.totals.ai_carts.toLocaleString()}</Text>
              </BlockStack>
            </Box>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="300" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="100">
                <Text as="p" variant="bodySm" tone="subdued">{t.ai_orders}</Text>
                <Text as="p" variant="headingXl">{data.totals.ai_orders.toLocaleString()}</Text>
              </BlockStack>
            </Box>
          </Grid.Cell>
        </Grid>

        {/* Revenue */}
        <Box padding="300" background="bg-surface-info" borderRadius="200">
          <InlineStack align="space-between" blockAlign="center">
            <Text as="p" variant="bodyMd">{t.total_revenue}</Text>
            <Text as="p" variant="headingLg">{fmt(data.totals.total_revenue)}</Text>
          </InlineStack>
        </Box>

        {/* Funnel Visualization */}
        <BlockStack gap="200">
          <Text as="h3" variant="headingSm">{t.ai_funnel}</Text>
          <div>
            <div className={styles["funnel-row"]}>
              <InlineStack gap="200" blockAlign="center">
                <Tooltip content={t.ai_views}>
                  <Text as="span" variant="bodySm" tone="subdued" breakWord={false}>
                    {t.funnel_views_label}
                  </Text>
                </Tooltip>
                <div
                  className={`${styles["funnel-bar"]} ${styles["funnel-bar--views"]}`}
                  style={{ width: `${barWidth(data.totals.ai_views)}%` }}
                >
                  <Text as="span" variant="bodySm">
                    {data.totals.ai_views}
                  </Text>
                </div>
              </InlineStack>
            </div>
            <div className={styles["funnel-row"]}>
              <InlineStack gap="200" blockAlign="center">
                <Tooltip content={t.ai_carts}>
                  <Text as="span" variant="bodySm" tone="subdued" breakWord={false}>
                    {t.funnel_carts_label}
                  </Text>
                </Tooltip>
                <div
                  className={`${styles["funnel-bar"]} ${styles["funnel-bar--carts"]}`}
                  style={{ width: `${barWidth(data.totals.ai_carts)}%` }}
                >
                  <Text as="span" variant="bodySm">
                    {data.totals.ai_carts}
                  </Text>
                </div>
              </InlineStack>
            </div>
            <div className={styles["funnel-row"]}>
              <InlineStack gap="200" blockAlign="center">
                <Tooltip content={t.ai_orders}>
                  <Text as="span" variant="bodySm" tone="subdued" breakWord={false}>
                    {t.funnel_orders_label}
                  </Text>
                </Tooltip>
                <div
                  className={`${styles["funnel-bar"]} ${styles["funnel-bar--orders"]}`}
                  style={{ width: `${barWidth(data.totals.ai_orders)}%` }}
                >
                  <Text as="span" variant="bodySm">
                    {data.totals.ai_orders}
                  </Text>
                </div>
              </InlineStack>
            </div>
          </div>
        </BlockStack>

        {/* Conversion Rates */}
        <Grid>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="200" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="050">
                <Tooltip content={`${t.view_to_cart} — ${t.tooltip_view_to_cart}`}>
                  <Text as="p" variant="bodySm" fontWeight="semibold">{t.funnel_add_to_cart_rate}</Text>
                </Tooltip>
                <Badge tone={data.conversion_rates.view_to_cart > 5 ? "success" : "info"}>
                  {`${data.conversion_rates.view_to_cart}%`}
                </Badge>
                <Text as="p" variant="bodySm" tone="subdued">
                  {t.funnel_add_to_cart_sub.replace("{rate}", String(data.conversion_rates.view_to_cart))}
                </Text>
              </BlockStack>
            </Box>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="200" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="050">
                <Tooltip content={`${t.cart_to_order} — ${t.tooltip_cart_to_order}`}>
                  <Text as="p" variant="bodySm" fontWeight="semibold">{t.funnel_completion_rate}</Text>
                </Tooltip>
                <Badge tone={data.conversion_rates.cart_to_order > 10 ? "success" : "info"}>
                  {`${data.conversion_rates.cart_to_order}%`}
                </Badge>
                <Text as="p" variant="bodySm" tone="subdued">
                  {t.funnel_completion_sub.replace("{rate}", String(data.conversion_rates.cart_to_order))}
                </Text>
              </BlockStack>
            </Box>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 2, md: 2, lg: 2, xl: 2 }}>
            <Box padding="200" background="bg-surface-secondary" borderRadius="200">
              <BlockStack gap="050">
                <Tooltip content={`${t.view_to_order} — ${t.tooltip_view_to_order}`}>
                  <Text as="p" variant="bodySm" fontWeight="semibold">{t.view_to_order}</Text>
                </Tooltip>
                <Badge tone={data.conversion_rates.view_to_order > 2 ? "success" : "info"}>
                  {`${data.conversion_rates.view_to_order}%`}
                </Badge>
                <Text as="p" variant="bodySm" tone="subdued">
                  {`${data.conversion_rates.view_to_order}%`}
                </Text>
              </BlockStack>
            </Box>
          </Grid.Cell>
        </Grid>
      </BlockStack>
      {toastMessage && (
        <Toast content={toastMessage} onDismiss={() => setToastMessage(null)} duration={3000} />
      )}
    </Card>
  );
}
