import { useState, useCallback } from "react";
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
import { usePollingInterval } from "../hooks/usePollingInterval";
import { HealthEmptyState } from "../components/EmptyStates";
import { useNavigate } from "react-router-dom";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface HealthComponent {
  name: string;
  status: string;
  latencyMs?: number;
  lastCheckedAt?: string;
  message?: string;
  details?: Record<string, unknown>;
}

interface HealthStatus {
  status: "healthy" | "degraded" | "unhealthy";
  timestamp: string;
  components: HealthComponent[];
  memory: {
    heapUsedMB: number;
    heapTotalMB: number;
    rssMB: number;
    usagePercent: number;
  };
}

interface HealthHistory {
  timestamp: string;
  status: "healthy" | "degraded" | "unhealthy";
}

export function HealthPage() {
  const { t } = useI18n();
  const api = useApiClient();
  const navigate = useNavigate();

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [history, setHistory] = useState<HealthHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);

  const fetchHealthData = useCallback(async () => {
    try {
      setError(null);
      const [healthRes, historyRes] = await Promise.all([
        api.get<HealthStatus>("/api/health"),
        api.get<{ history: HealthHistory[] }>("/api/health/history"),
      ]);

      if (!healthRes.ok) {
        setError(categorizeError(healthRes.status, "HEALTH", t));
        return;
      }

      setHealth(healthRes.data);
      setHistory(historyRes.ok && historyRes.data?.history ? historyRes.data.history : []);
    } catch {
      setError(categorizeError(0, "HEALTH", t));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  // Polling with page visibility awareness
  usePollingInterval(fetchHealthData, { intervalMs: 30000 });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "healthy":
        return <Badge tone="success">{t.healthy}</Badge>;
      case "degraded":
        return <Badge tone="attention">{t.degraded}</Badge>;
      case "unhealthy":
        return <Badge tone="critical">{t.unhealthy}</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  if (loading) {
    return (
      <SkeletonPage title={t.system_health} backAction>
        <BlockStack gap="400">
          <Card>
            <BlockStack gap="300">
              <InlineStack align="space-between">
                <SkeletonDisplayText size="small" />
                <SkeletonBodyText lines={1} />
              </InlineStack>
              <SkeletonBodyText lines={1} />
            </BlockStack>
          </Card>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "16px" }}>
            {[1, 2, 3, 4].map((i) => (
              <Card key={i}>
                <BlockStack gap="200">
                  <InlineStack align="space-between">
                    <SkeletonDisplayText size="small" />
                    <SkeletonBodyText lines={1} />
                  </InlineStack>
                  <SkeletonBodyText lines={2} />
                </BlockStack>
              </Card>
            ))}
          </div>
          <Card>
            <BlockStack gap="300">
              <SkeletonDisplayText size="small" />
              <SkeletonBodyText lines={3} />
            </BlockStack>
          </Card>
        </BlockStack>
      </SkeletonPage>
    );
  }

  const memoryUsagePercent = health
    ? health.memory.usagePercent
    : 0;

  // Show empty state if no health data
  if (!health && !loading) {
    return (
      <Page title={t.system_health} backAction={{ content: t.back_to_dashboard, onAction: () => navigate("/") }}>
        <HealthEmptyState onAction={fetchHealthData} />
      </Page>
    );
  }

  return (
    <Page title={t.system_health}>
      <BlockStack gap="400">
        {error && (
          <ErrorBanner
            error={error}
            onRetry={fetchHealthData}
            onDismiss={() => setError(null)}
          />
        )}

        {health && (
          <>
            <Card>
              <BlockStack gap="300">
                <InlineStack align="space-between">
                  <Text as="h2" variant="headingMd">{t.health_status}</Text>
                  {getStatusBadge(health.status)}
                </InlineStack>
                <Text as="p" variant="bodySm" tone="subdued">
                  {health.timestamp}
                </Text>
              </BlockStack>
            </Card>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, 1fr)",
                gap: "16px",
              }}
            >
              {health.components.map((comp) => (
                <Card key={comp.name}>
                  <BlockStack gap="200">
                    <InlineStack align="space-between">
                      <Text as="p" variant="bodyMd" fontWeight="bold">
                        {comp.name}
                      </Text>
                      {getStatusBadge(comp.status)}
                    </InlineStack>
                    {comp.latencyMs != null && (
                      <Text as="p" variant="bodySm">
                        {t.latency}: {comp.latencyMs}ms
                      </Text>
                    )}
                    {comp.message && (
                      <Text as="p" variant="bodySm" tone="subdued">
                        {comp.message}
                      </Text>
                    )}
                    {comp.lastCheckedAt && (
                      <Text as="p" variant="bodySm" tone="subdued">
                        {new Date(comp.lastCheckedAt).toLocaleTimeString()}
                      </Text>
                    )}
                  </BlockStack>
                </Card>
              ))}
            </div>

            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">{t.memory_usage}</Text>
                <Box>
                  <ProgressBar
                    progress={memoryUsagePercent}
                    tone={
                      memoryUsagePercent > 80
                        ? "critical"
                        : memoryUsagePercent > 60
                          ? "highlight"
                          : "success"
                    }
                  />
                </Box>
                <Text as="p" variant="bodySm">
                  {health.memory.heapUsedMB} MB / {health.memory.heapTotalMB} MB (
                  {memoryUsagePercent}%)
                </Text>
              </BlockStack>
            </Card>

            {history.length > 0 && (
              <Card>
                <BlockStack gap="200">
                  <Text as="h2" variant="headingMd">{t.recent_status_history}</Text>
                  <div style={{ maxHeight: "200px", overflowY: "auto" }}>
                    {history.map((h, idx) => (
                      <InlineStack key={idx} align="space-between">
                        <Text as="p" variant="bodySm">{h.timestamp}</Text>
                        {getStatusBadge(h.status)}
                      </InlineStack>
                    ))}
                  </div>
                </BlockStack>
              </Card>
            )}
          </>
        )}
      </BlockStack>
    </Page>
  );
}
