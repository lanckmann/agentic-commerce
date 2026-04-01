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
  Banner,
  ProgressBar,
} from "@shopify/polaris";
import { useApiClient } from "./hooks/useApiClient";

// ─── Types ───────────────────────────────────────────────────────────────────

interface CohortActivation {
  count: number;
  percent: number;
}

interface RecentActivation {
  merchant_domain: string;
  installed_at: string;
  first_order_at: string;
  hours_to_value: number;
}

interface LifecycleData {
  total_merchants: number;
  merchants_with_first_order: number;
  merchants_without_first_order: number;
  activation_rate: number;
  median_time_to_value_hours: number | null;
  avg_time_to_value_hours: number | null;
  p90_time_to_value_hours: number | null;
  cohort_activation: {
    day_7: CohortActivation;
    day_14: CohortActivation;
    day_30: CohortActivation;
  };
  recent_activations: RecentActivation[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatHours(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 1) return `${Math.round(hours * 60)}min`;
  if (hours < 24) return `${Math.round(hours * 10) / 10}h`;
  const days = Math.round((hours / 24) * 10) / 10;
  return `${days}d`;
}

function getTtvBadgeTone(hours: number | null): "success" | "warning" | "critical" | "info" {
  if (hours === null) return "info";
  if (hours <= 24) return "success";
  if (hours <= 72) return "warning";
  return "critical";
}

function getActivationBadgeTone(percent: number): "success" | "warning" | "critical" {
  if (percent >= 50) return "success";
  if (percent >= 25) return "warning";
  return "critical";
}

function timeSince(isoDate: string): string {
  const ms = Date.now() - new Date(isoDate).getTime();
  const hours = ms / 3600000;
  if (hours < 1) return "< 1h ago";
  if (hours < 24) return `${Math.round(hours)}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function TimeToValueWidget() {
  const api = useApiClient();
  const [data, setData] = useState<LifecycleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<LifecycleData>("/api/admin/analytics/lifecycle");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setData(response.data);
    } catch (err) {
      setError("Failed to load lifecycle data");
    } finally {
      setLoading(false);
    }
  }, [api.get]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (loading) {
    return (
      <Card>
        <BlockStack gap="400">
          <Text as="h2" variant="headingMd">Time-to-Value</Text>
          <SkeletonBodyText lines={4} />
        </BlockStack>
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <Banner tone="critical"><p>{error || "No data available"}</p></Banner>
      </Card>
    );
  }

  const medianTone = getTtvBadgeTone(data.median_time_to_value_hours);

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center">
          <Text as="h2" variant="headingMd">Time-to-Value</Text>
          <Badge tone={medianTone}>
            {`Median: ${formatHours(data.median_time_to_value_hours)}`}
          </Badge>
        </InlineStack>

        <Divider />

        {/* KPI Row */}
        <Grid>
          <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
            <BlockStack gap="100">
              <Text as="p" variant="bodySm" tone="subdued">Total Merchants</Text>
              <Text as="p" variant="headingXl">{data.total_merchants}</Text>
            </BlockStack>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
            <BlockStack gap="100">
              <Text as="p" variant="bodySm" tone="subdued">Activated</Text>
              <InlineStack gap="200" blockAlign="center">
                <Text as="p" variant="headingXl">{data.merchants_with_first_order}</Text>
                <Badge tone={getActivationBadgeTone(data.activation_rate)}>
                  {`${data.activation_rate}%`}
                </Badge>
              </InlineStack>
            </BlockStack>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
            <BlockStack gap="100">
              <Text as="p" variant="bodySm" tone="subdued">Avg TTV</Text>
              <Text as="p" variant="headingXl">{formatHours(data.avg_time_to_value_hours)}</Text>
            </BlockStack>
          </Grid.Cell>
          <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3, xl: 3 }}>
            <BlockStack gap="100">
              <Text as="p" variant="bodySm" tone="subdued">P90 TTV</Text>
              <Text as="p" variant="headingXl">{formatHours(data.p90_time_to_value_hours)}</Text>
            </BlockStack>
          </Grid.Cell>
        </Grid>

        <Divider />

        {/* Cohort Activation Bars */}
        <Text as="h3" variant="headingSm">Cohort Activation Rate</Text>
        <BlockStack gap="300">
          {[
            { label: "Day 7", data: data.cohort_activation.day_7 },
            { label: "Day 14", data: data.cohort_activation.day_14 },
            { label: "Day 30", data: data.cohort_activation.day_30 },
          ].map(({ label, data: cohort }) => (
            <Box key={label}>
              <InlineStack align="space-between" blockAlign="center">
                <Text as="p" variant="bodySm">{label}</Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  {cohort.count} merchants ({cohort.percent}%)
                </Text>
              </InlineStack>
              <Box paddingBlockStart="100">
                <ProgressBar
                  progress={cohort.percent}
                  tone={cohort.percent >= 50 ? "success" : cohort.percent >= 25 ? "highlight" : "critical"}
                  size="small"
                />
              </Box>
            </Box>
          ))}
        </BlockStack>

        {/* Recent Activations */}
        {data.recent_activations.length > 0 && (
          <>
            <Divider />
            <Text as="h3" variant="headingSm">Recent Activations</Text>
            <BlockStack gap="200">
              {data.recent_activations.slice(0, 5).map((activation) => (
                <InlineStack key={activation.merchant_domain} align="space-between" blockAlign="center">
                  <Text as="p" variant="bodySm">
                    {activation.merchant_domain.replace(".myshopify.com", "")}
                  </Text>
                  <InlineStack gap="200">
                    <Badge tone={getTtvBadgeTone(activation.hours_to_value)}>
                      {formatHours(activation.hours_to_value)}
                    </Badge>
                    <Text as="p" variant="bodySm" tone="subdued">
                      {timeSince(activation.first_order_at)}
                    </Text>
                  </InlineStack>
                </InlineStack>
              ))}
            </BlockStack>
          </>
        )}
      </BlockStack>
    </Card>
  );
}
