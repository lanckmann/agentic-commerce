import { useState, useEffect, useCallback } from "react";
import {
  Card,
  Text,
  BlockStack,
  InlineStack,
  Box,
  SkeletonBodyText,
  Button,
  Divider,
} from "@shopify/polaris";
import { useApiClient } from "./hooks/useApiClient";
import { useI18n, Translations } from "./i18n";
import { ErrorBanner } from "./components/ErrorBanner";
import { categorizeError } from "./utils/errorMessages";
import type { CategorizedError } from "./utils/errorMessages";

// ─── Types ───────────────────────────────────────────────────────────────────

interface ActivityEntry {
  id: string;
  type: "sync" | "enrichment" | "plan_change" | "error_resolved" | "config_update";
  description: string;
  timestamp: string;
}

interface ActivityLogResponse {
  activities: ActivityEntry[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getActivityIcon(type: ActivityEntry["type"]): string {
  switch (type) {
    case "sync": return "🔄";
    case "enrichment": return "✨";
    case "plan_change": return "💳";
    case "error_resolved": return "✅";
    case "config_update": return "⚙️";
    default: return "📋";
  }
}

function getActivityLabel(type: ActivityEntry["type"], t: Translations): string {
  switch (type) {
    case "sync": return t.activity_type_sync;
    case "enrichment": return t.activity_type_enrichment;
    case "plan_change": return t.activity_type_plan_change;
    case "error_resolved": return t.activity_type_error_resolved;
    case "config_update": return t.activity_type_config_update;
    default: return type;
  }
}

function relativeTime(isoDate: string, t: Translations): string {
  const ms = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return t.activity_ago_just_now;
  if (minutes < 60) return t.activity_ago_minutes.replace("{n}", String(minutes));
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t.activity_ago_hours.replace("{n}", String(hours));
  const days = Math.floor(hours / 24);
  return t.activity_ago_days.replace("{n}", String(days));
}

// ─── Component ───────────────────────────────────────────────────────────────

export function ActivityLog() {
  const api = useApiClient();
  const { t } = useI18n();
  const [activities, setActivities] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);

  const fetchActivities = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.get<ActivityLogResponse>("/api/activity-log?limit=10");
      if (!response.ok) {
        setError(categorizeError(response.status, "ACTIVITY_LOG", t));
        return;
      }
      setActivities(response.data.activities || []);
    } catch {
      setError(categorizeError(0, "ACTIVITY_LOG", t));
    } finally {
      setLoading(false);
    }
  }, [api.get, t.error]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  if (loading) {
    return (
      <Card>
        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">{t.activity_log_title}</Text>
          <SkeletonBodyText lines={5} />
        </BlockStack>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">{t.activity_log_title}</Text>
          <ErrorBanner
            error={error}
            onRetry={fetchActivities}
            onDismiss={() => setError(null)}
          />
        </BlockStack>
      </Card>
    );
  }

  return (
    <Card>
      <BlockStack gap="300">
        <Text as="h2" variant="headingMd">{t.activity_log_title}</Text>
        <Divider />

        {activities.length === 0 ? (
          <Box padding="400">
            <Text as="p" variant="bodySm" tone="subdued" alignment="center">
              {t.activity_log_empty}
            </Text>
          </Box>
        ) : (
          <BlockStack gap="200">
            {activities.map((entry) => (
              <Box
                key={entry.id}
                padding="200"
                borderRadius="100"
              >
                <InlineStack gap="300" blockAlign="start" wrap={false}>
                  <div
                    style={{
                      width: 2,
                      minHeight: 32,
                      background: "var(--p-color-border-secondary)",
                      borderRadius: 1,
                      flexShrink: 0,
                      marginLeft: 12,
                    }}
                  />
                  <Text as="span" variant="bodyMd">
                    {getActivityIcon(entry.type)}
                  </Text>
                  <BlockStack gap="050">
                    <InlineStack gap="100" blockAlign="center">
                      <Text as="p" variant="bodySm" fontWeight="semibold">
                        {getActivityLabel(entry.type, t)}
                      </Text>
                      <Text as="p" variant="bodySm" tone="subdued">
                        {relativeTime(entry.timestamp, t)}
                      </Text>
                    </InlineStack>
                    <Text as="p" variant="bodySm" tone="subdued">
                      {entry.description}
                    </Text>
                  </BlockStack>
                </InlineStack>
              </Box>
            ))}
          </BlockStack>
        )}

        {activities.length > 0 && (
          <Button variant="plain" url="/activity-log">
            {t.activity_log_view_all}
          </Button>
        )}
      </BlockStack>
    </Card>
  );
}
