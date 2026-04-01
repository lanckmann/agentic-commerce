import { useState, useEffect } from "react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  Badge,
  Banner,
  SkeletonBodyText,
  Box,
  InlineStack,
  ProgressBar,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { PlanSelector } from "../PlanSelector";
import { BillingEmptyState } from "../components/EmptyStates";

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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await api.get<BillingStats>("/api/dashboard/stats");
        if (!response.ok) {
          throw new Error(t.error_loading_data);
        }

        setStats(response.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : t.error_loading_data);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, [api.get, t]);

  if (loading) {
    return (
      <Page title={t.billing}>
        <Card>
          <SkeletonBodyText />
        </Card>
      </Page>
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
          <Banner tone="critical">
            <p>{error}</p>
          </Banner>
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
