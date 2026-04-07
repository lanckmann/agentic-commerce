import { useState, useEffect, useCallback } from "react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  SkeletonBodyText,
  SkeletonDisplayText,
  SkeletonPage,
  Box,
  InlineStack,
  DataTable,
  TextField,
  ContextualSaveBar,
  Frame,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores";
import { LoyaltyEmptyState } from "../components/EmptyStates";
import { useNavigate } from "react-router-dom";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface LoyaltyConfig {
  points_per_dollar: number;
  redemption_value: number;
}

interface LoyaltyStats {
  total_members: number;
  total_points: number;
  active_members: number;
}

interface MemberActivity {
  customer_id: string;
  customer_name: string;
  points: number;
  tier: string;
  last_activity: string;
}

export function LoyaltyPage() {
  const { t } = useI18n();
  const api = useApiClient();
  const navigate = useNavigate();

  const [config, setConfig] = useState<LoyaltyConfig | null>(null);
  const [stats, setStats] = useState<LoyaltyStats | null>(null);
  const [activities, setActivities] = useState<MemberActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);
  const [saving, setSaving] = useState(false);

  // Inline edit state for dirty detection
  const [pointsPerDollar, setPointsPerDollar] = useState("1");
  const [savedPointsPerDollar, setSavedPointsPerDollar] = useState("1");

  const isDirty = pointsPerDollar !== savedPointsPerDollar;

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [configRes, statsRes] = await Promise.all([
        api.get<LoyaltyConfig>("/api/loyalty/config"),
        api.get<LoyaltyStats>("/api/loyalty/stats"),
      ]);

      if (!configRes.ok || !statsRes.ok) {
        setError(categorizeError(!configRes.ok ? configRes.status : statsRes.status, "LOYALTY", t));
        return;
      }

      setConfig(configRes.data);
      setStats(statsRes.data);
      const val = configRes.data.points_per_dollar.toString();
      setPointsPerDollar(val);
      setSavedPointsPerDollar(val);

      // Mock activity data
      setActivities([
        {
          customer_id: "1",
          customer_name: "Alice Johnson",
          points: 150,
          tier: "Gold",
          last_activity: "2026-03-27",
        },
        {
          customer_id: "2",
          customer_name: "Bob Smith",
          points: 85,
          tier: "Silver",
          last_activity: "2026-03-26",
        },
        {
          customer_id: "3",
          customer_name: "Carol White",
          points: 220,
          tier: "Platinum",
          last_activity: "2026-03-28",
        },
      ]);
    } catch {
      setError(categorizeError(0, "LOYALTY", t));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Block navigation when dirty
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const handleSaveConfig = useCallback(async () => {
    try {
      setSaving(true);
      const response = await api.patch<LoyaltyConfig>("/api/loyalty/config", {
        points_per_dollar: parseFloat(pointsPerDollar),
      });

      if (!response.ok) {
        setError(categorizeError(response.status, "LOYALTY_CONFIG", t));
        return;
      }

      setConfig(response.data);
      setSavedPointsPerDollar(pointsPerDollar);
      useAppStore.getState().addToast({ content: t.toast_config_saved, tone: "success" });
    } catch {
      setError(categorizeError(0, "LOYALTY_CONFIG", t));
    } finally {
      setSaving(false);
    }
  }, [pointsPerDollar, api, t]);

  const handleDiscard = useCallback(() => {
    setPointsPerDollar(savedPointsPerDollar);
  }, [savedPointsPerDollar]);

  if (loading) {
    return (
      <SkeletonPage title={t.loyalty_program} backAction>
        <BlockStack gap="400">
          <Card>
            <BlockStack gap="300">
              <SkeletonDisplayText size="small" />
              <InlineStack gap="400">
                <SkeletonBodyText lines={2} />
                <SkeletonBodyText lines={2} />
              </InlineStack>
            </BlockStack>
          </Card>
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
            <SkeletonBodyText lines={6} />
          </Card>
        </BlockStack>
      </SkeletonPage>
    );
  }

  return (
    <Frame>
      <Page title={t.loyalty_program} backAction={{ content: t.back_to_dashboard, onAction: () => navigate("/") }}>
        {isDirty && (
          <ContextualSaveBar
            message={t.unsaved_changes}
            saveAction={{
              onAction: handleSaveConfig,
              loading: saving,
              disabled: saving,
            }}
            discardAction={{
              onAction: handleDiscard,
            }}
          />
        )}

        <BlockStack gap="400">
          {error && (
            <ErrorBanner
              error={error}
              onRetry={fetchData}
              onDismiss={() => setError(null)}
            />
          )}

          {config && (
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">{t.configuration}</Text>
                <Box>
                  <InlineStack gap="400">
                    <div style={{ maxWidth: 200 }}>
                      <TextField
                        label={t.points_per_dollar}
                        type="number"
                        value={pointsPerDollar}
                        onChange={setPointsPerDollar}
                        step={0.01}
                        min={0}
                        autoComplete="off"
                      />
                    </div>
                    <div>
                      <Text as="p" variant="bodyMd" fontWeight="bold">
                        {t.redemption_value}
                      </Text>
                      <Text as="p" variant="bodyMd">
                        ${config.redemption_value.toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                        })}
                      </Text>
                    </div>
                  </InlineStack>
                </Box>
              </BlockStack>
            </Card>
          )}

          {stats && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "16px" }}>
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">{t.total_members}</Text>
                  <Text as="h3" variant="heading2xl">
                    {stats.total_members.toLocaleString("en-US")}
                  </Text>
                </BlockStack>
              </Card>
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">{t.total_points}</Text>
                  <Text as="h3" variant="heading2xl">
                    {stats.total_points.toLocaleString("en-US")}
                  </Text>
                </BlockStack>
              </Card>
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">{t.active_members}</Text>
                  <Text as="h3" variant="heading2xl">
                    {stats.active_members.toLocaleString("en-US")}
                  </Text>
                </BlockStack>
              </Card>
            </div>
          )}

          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">{t.recent_activity}</Text>
              {activities.length === 0 ? (
                <LoyaltyEmptyState />
              ) : (
                <DataTable
                  columnContentTypes={["text", "numeric", "text", "text"]}
                  headings={[t.customer, t.points, t.tier, t.last_activity]}
                  rows={activities.map((a) => [
                    a.customer_name,
                    a.points.toString(),
                    a.tier,
                    a.last_activity,
                  ])}
                />
              )}
            </BlockStack>
          </Card>
        </BlockStack>
      </Page>
    </Frame>
  );
}
