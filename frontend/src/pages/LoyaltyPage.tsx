import { useState, useEffect, useCallback } from "react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  Banner,
  SkeletonBodyText,
  Box,
  InlineStack,
  DataTable,
  Button,
  TextField,
  Modal,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores";
import { LoyaltyEmptyState } from "../components/EmptyStates";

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

  const [config, setConfig] = useState<LoyaltyConfig | null>(null);
  const [stats, setStats] = useState<LoyaltyStats | null>(null);
  const [activities, setActivities] = useState<MemberActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editModal, setEditModal] = useState(false);
  const [pointsPerDollar, setPointsPerDollar] = useState("1");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setError(null);

        const [configRes, statsRes] = await Promise.all([
          api.get<LoyaltyConfig>("/api/loyalty/config"),
          api.get<LoyaltyStats>("/api/loyalty/stats"),
        ]);

        if (!configRes.ok || !statsRes.ok) {
          throw new Error(t.error_loading_data);
        }

        setConfig(configRes.data);
        setStats(statsRes.data);
        setPointsPerDollar(configRes.data.points_per_dollar.toString());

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
      } catch (err) {
        setError(err instanceof Error ? err.message : t.error_loading_data);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [api, t]);

  const handleSaveConfig = useCallback(async () => {
    try {
      setSaving(true);
      const response = await api.patch<LoyaltyConfig>("/api/loyalty/config", {
        points_per_dollar: parseFloat(pointsPerDollar),
      });

      if (!response.ok) {
        throw new Error(t.error_saving_data);
      }

      setConfig(response.data);
      setEditModal(false);
      useAppStore.getState().addToast({ content: t.toast_config_saved, tone: "success" });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.error_saving_data);
    } finally {
      setSaving(false);
    }
  }, [pointsPerDollar, api, t]);

  if (loading) {
    return (
      <Page title={t.loyalty_program}>
        <Card>
          <SkeletonBodyText />
        </Card>
      </Page>
    );
  }

  return (
    <Page title={t.loyalty_program}>
      <BlockStack gap="400">
        {error && (
          <Banner tone="critical">
            <p>{error}</p>
          </Banner>
        )}

        {config && (
          <Card>
            <BlockStack gap="300">
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">{t.configuration}</Text>
                <Button onClick={() => setEditModal(true)}>
                  {t.configure}
                </Button>
              </InlineStack>
              <Box>
                <InlineStack gap="200">
                  <div>
                    <Text as="p" variant="bodyMd" fontWeight="bold">
                      {t.points_per_dollar}
                    </Text>
                    <Text as="p" variant="bodyMd">{config.points_per_dollar}</Text>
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
              <LoyaltyEmptyState onAction={() => setEditModal(true)} />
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

      <Modal
        open={editModal}
        onClose={() => setEditModal(false)}
        title={t.configure_loyalty}
        primaryAction={{
          content: t.save,
          onAction: handleSaveConfig,
          loading: saving,
        }}
        secondaryActions={[
          {
            content: t.cancel,
            onAction: () => setEditModal(false),
          },
        ]}
      >
        <Modal.Section>
          <TextField
            label={t.points_per_dollar}
            type="number"
            value={pointsPerDollar}
            onChange={setPointsPerDollar}
            step={0.01}
            min={0}
            autoComplete="off"
          />
        </Modal.Section>
      </Modal>
    </Page>
  );
}
