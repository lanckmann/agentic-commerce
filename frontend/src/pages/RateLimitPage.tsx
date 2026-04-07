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
  InlineStack,
  Button,
  Modal,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores";
import { RateLimitEmptyState } from "../components/EmptyStates";
import { useNavigate } from "react-router-dom";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface RateLimitStats {
  total_checks: number;
  total_blocked: number;
  block_rate: number;
}

interface PresetStats {
  name: string;
  window: string;
  max_requests: number;
  current_blocked: number;
}

interface RateLimitData {
  stats: RateLimitStats;
  presets: PresetStats[];
}

export function RateLimitPage() {
  const { t } = useI18n();
  const api = useApiClient();
  const navigate = useNavigate();

  const [data, setData] = useState<RateLimitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [flushModal, setFlushModal] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const res = await api.get<RateLimitData>("/api/rate-limit/stats");

      if (!res.ok) {
        setError(categorizeError(res.status, "RATE_LIMIT", t));
        return;
      }

      setData(res.data);
    } catch {
      setError(categorizeError(0, "RATE_LIMIT", t));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const handleFlushStats = useCallback(async () => {
    try {
      setActionLoading(true);
      const res = await api.post("/api/rate-limit/flush");

      if (!res.ok) {
        setError(categorizeError(res.status, "RATE_LIMIT_FLUSH", t));
        return;
      }

      setFlushModal(false);
      await fetchData();
      useAppStore.getState().addToast({ content: t.toast_rate_limits_flushed, tone: "success" });
    } catch {
      setError(categorizeError(0, "RATE_LIMIT_FLUSH", t));
    } finally {
      setActionLoading(false);
    }
  }, [api, fetchData, t]);

  if (loading) {
    return (
      <SkeletonPage title={t.rate_limiting} backAction>
        <BlockStack gap="400">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "16px" }}>
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <BlockStack gap="200">
                  <SkeletonBodyText lines={1} />
                  <SkeletonDisplayText size="medium" />
                </BlockStack>
              </Card>
            ))}
          </div>
          <Card>
            <SkeletonBodyText lines={2} />
          </Card>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "16px" }}>
            {[1, 2, 3, 4].map((i) => (
              <Card key={i}>
                <BlockStack gap="200">
                  <SkeletonDisplayText size="small" />
                  <SkeletonBodyText lines={3} />
                </BlockStack>
              </Card>
            ))}
          </div>
        </BlockStack>
      </SkeletonPage>
    );
  }

  return (
    <Page title={t.rate_limiting}>
      <BlockStack gap="400">
        {error && (
          <ErrorBanner
            error={error}
            onRetry={fetchData}
            onDismiss={() => setError(null)}
          />
        )}

        {!data || data.stats.total_checks === 0 ? (
          <RateLimitEmptyState onAction={() => navigate("/api-keys")} />
        ) : (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: "16px",
              }}
            >
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">Total Checks</Text>
                  <Text as="h3" variant="heading2xl">
                    {data.stats.total_checks.toLocaleString("en-US")}
                  </Text>
                </BlockStack>
              </Card>
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">{t.requests_blocked}</Text>
                  <Text as="h3" variant="heading2xl" tone="critical">
                    {data.stats.total_blocked.toLocaleString("en-US")}
                  </Text>
                </BlockStack>
              </Card>
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">{t.block_rate}</Text>
                  <Text as="h3" variant="heading2xl">
                    {data.stats.block_rate.toFixed(2)}%
                  </Text>
                </BlockStack>
              </Card>
            </div>

            <Card>
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">{t.rate_limit_stats}</Text>
                <Button
                  onClick={() => setFlushModal(true)}
                  loading={actionLoading}
                  tone="critical"
                  accessibilityLabel={t.flush_stats}
                >
                  {t.flush_stats}
                </Button>
              </InlineStack>
            </Card>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, 1fr)",
                gap: "16px",
              }}
            >
              {data.presets.map((preset) => (
                <Card key={preset.name}>
                  <BlockStack gap="300">
                    <InlineStack align="space-between">
                      <Text as="h3" variant="headingMd">{preset.name}</Text>
                      {preset.current_blocked > 0 ? (
                        <Badge tone="attention">
                          {`${preset.current_blocked} blocked`}
                        </Badge>
                      ) : (
                        <Badge tone="success">Healthy</Badge>
                      )}
                    </InlineStack>

                    <BlockStack gap="200">
                      <InlineStack align="space-between">
                        <Text as="p" variant="bodySm">Window</Text>
                        <Text as="p" variant="bodySm" fontWeight="bold">
                          {preset.window}
                        </Text>
                      </InlineStack>
                      <InlineStack align="space-between">
                        <Text as="p" variant="bodySm">Max Requests</Text>
                        <Text as="p" variant="bodySm" fontWeight="bold">
                          {preset.max_requests.toLocaleString("en-US")}
                        </Text>
                      </InlineStack>
                      <InlineStack align="space-between">
                        <Text as="p" variant="bodySm">Currently Blocked</Text>
                        <Text
                          as="p"
                          variant="bodySm"
                          fontWeight="bold"
                          tone={
                            preset.current_blocked > 0 ? "critical" : "success"
                          }
                        >
                          {preset.current_blocked.toLocaleString("en-US")}
                        </Text>
                      </InlineStack>
                    </BlockStack>
                  </BlockStack>
                </Card>
              ))}
            </div>
          </>
        )}
      </BlockStack>

      <Modal
        open={flushModal}
        onClose={() => setFlushModal(false)}
        title={t.flush_stats}
        primaryAction={{
          content: t.flush,
          onAction: handleFlushStats,
          loading: actionLoading,
          destructive: true,
        }}
        secondaryActions={[
          {
            content: t.cancel,
            onAction: () => setFlushModal(false),
          },
        ]}
      >
        <Modal.Section>
          <Text as="p" variant="bodyMd">
            Are you sure you want to flush all rate limit statistics? This will
            reset all counters and cannot be undone.
          </Text>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
