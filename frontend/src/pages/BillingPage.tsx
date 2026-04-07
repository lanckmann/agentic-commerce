import { useState, useEffect, useCallback } from "react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  Badge,
  SkeletonBodyText,
  SkeletonDisplayText,
  SkeletonPage,
  Box,
  InlineStack,
  ProgressBar,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { PlanSelector } from "../PlanSelector";
import { BillingEmptyState } from "../components/EmptyStates";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface BillingStats {
  current_plan: {
    name: string;
    price: number;
    billing_cycle: string;
  };
  usage: {
    orders_used: number;
    orders_limit: number;
    emails_used: number;
    emails_limit: number;
  };
}

export function BillingPage() {
  const { t } = useI18n();
  const api = useApiClient();

  const [stats, setStats] = useState<BillingStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await api.get<BillingStats>("/api/dashboard/stats");
      if (!response.ok) {
        setError(categorizeError(response.status, "BILLING", t));
        return;
      }

      setStats(response.data);
    } catch {
      setError(categorizeError(0, "BILLING", t));
    } finally {
      setLoading(false);
    }
  }, [api.get, t]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  if (loading) {
    return (
      <SkeletonPage title={t.billing} backAction>
        <BlockStack gap="400">
          <Card>
            <BlockStack gap="300">
              <InlineStack align="space-between">
                <SkeletonDisplayText size="small" />
                <SkeletonBodyText lines={1} />
              </InlineStack>
              <InlineStack gap="300">
                <BlockStack gap="200">
                  <SkeletonBodyText lines={1} />
                  <SkeletonDisplayText size="medium" />
                </BlockStack>
                <BlockStack gap="200">
                  <SkeletonBodyText lines={1} />
                  <SkeletonDisplayText size="medium" />
                </BlockStack>
              </InlineStack>
            </BlockStack>
          </Card>
          <Card>
            <BlockStack gap="300">
              <SkeletonDisplayText size="small" />
              <SkeletonBodyText lines={2} />
              <SkeletonBodyText lines={2} />
            </BlockStack>
          </Card>
          <Card>
            <BlockStack gap="300">
              <SkeletonDisplayText size="small" />
              <SkeletonBodyText lines={4} />
            </BlockStack>
          </Card>
        </BlockStack>
      </SkeletonPage>
    );
  }

  const ordersProgress =
    stats && stats.usage.orders_limit > 0
      ? (stats.usage.orders_used / stats.usage.orders_limit) * 100
      : 0;

  const emailsProgress =
    stats && stats.usage.emails_limit > 0
      ? (stats.usage.emails_used / stats.usage.emails_limit) * 100
      : 0;

  return (
    <Page title={t.billing}>
      <BlockStack gap="400">
        {error && (
          <ErrorBanner
            error={error}
            onRetry={fetchStats}
            onDismiss={() => setError(null)}
          />
        )}

        {stats && (
          <>
            <Card>
              <BlockStack gap="300">
                <InlineStack align="space-between">
                  <div>
                    <Text as="h2" variant="headingMd">{t.current_plan}</Text>
                  </div>
                  <Badge tone="success">{t.active}</Badge>
                </InlineStack>

                <Box>
                  <BlockStack gap="200">
                    <InlineStack gap="300">
                      <div>
                        <Text as="p" variant="bodySm">{t.plan_name}</Text>
                        <Text as="h3" variant="heading2xl">{stats.current_plan.name}</Text>
                      </div>
                      <div>
                        <Text as="p" variant="bodySm">{t.price}</Text>
                        <Text as="h3" variant="heading2xl">
                          ${stats.current_plan.price.toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                          })}
                          <Text variant="bodySm" as="span">
                            {" "}
                            / {stats.current_plan.billing_cycle}
                          </Text>
                        </Text>
                      </div>
                    </InlineStack>
                  </BlockStack>
                </Box>
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">{t.usage}</Text>

                <Box>
                  <BlockStack gap="300">
                    <div>
                      <InlineStack gap="100">
                        <Text as="p" variant="bodySm">{t.orders_processed}</Text>
                        <Text as="p" variant="bodySm" tone="subdued">
                          {stats.usage.orders_used.toLocaleString("en-US")} /{" "}
                          {stats.usage.orders_limit.toLocaleString("en-US")}
                        </Text>
                      </InlineStack>
                      <Box paddingBlockStart="100">
                        <ProgressBar
                          progress={ordersProgress}
                          tone={
                            ordersProgress > 90
                              ? "critical"
                              : ordersProgress > 75
                                ? "highlight"
                                : "success"
                          }
                        />
                      </Box>
                    </div>

                    <div>
                      <InlineStack gap="100">
                        <Text as="p" variant="bodySm">{t.emails_sent}</Text>
                        <Text as="p" variant="bodySm" tone="subdued">
                          {stats.usage.emails_used.toLocaleString("en-US")} /{" "}
                          {stats.usage.emails_limit.toLocaleString("en-US")}
                        </Text>
                      </InlineStack>
                      <Box paddingBlockStart="100">
                        <ProgressBar
                          progress={emailsProgress}
                          tone={
                            emailsProgress > 90
                              ? "critical"
                              : emailsProgress > 75
                                ? "highlight"
                                : "success"
                          }
                        />
                      </Box>
                    </div>
                  </BlockStack>
                </Box>
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">{t.upgrade_downgrade}</Text>
                <PlanSelector currentPlanSlug={stats.current_plan.name} />
              </BlockStack>
            </Card>

            <BillingEmptyState />
          </>
        )}
      </BlockStack>
    </Page>
  );
}
