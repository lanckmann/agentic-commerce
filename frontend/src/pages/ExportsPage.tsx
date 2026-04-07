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
  DataTable,
  Button,
  Modal,
  Select,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useAuthenticatedFetch } from "@shopify/app-bridge-react";
import { useI18n } from "../i18n";
import { ArrowDownIcon } from "@shopify/polaris-icons";
import { useAppStore } from "../stores";
import { ExportsEmptyState } from "../components/EmptyStates";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface Export {
  id: string;
  type: string;
  format: string;
  status: "pending" | "completed" | "failed";
  created_at: string;
  file_size?: number;
}

interface ExportStats {
  total_exports: number;
  pending: number;
  completed: number;
  failed: number;
}

export function ExportsPage() {
  const { t } = useI18n();
  const api = useApiClient();
  // Blob downloads require raw fetch — useApiClient parses JSON/text automatically
  const fetch = useAuthenticatedFetch();

  const [exports, setExports] = useState<Export[]>([]);
  const [stats, setStats] = useState<ExportStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);
  const [createModal, setCreateModal] = useState(false);
  const [exportType, setExportType] = useState("");
  const [exportFormat, setExportFormat] = useState("csv");
  const [saving, setSaving] = useState(false);

  const exportTypeOptions = [
    { label: t.select_export_type, value: "" },
    { label: t.analytics_funnel, value: "analytics_funnel" },
    { label: t.analytics_revenue, value: "analytics_revenue" },
    { label: t.loyalty_members, value: "loyalty_members" },
    { label: t.customer_data, value: "customer_data" },
    { label: t.order_history, value: "order_history" },
  ];

  const formatOptions = [
    { label: "CSV", value: "csv" },
    { label: "JSON", value: "json" },
  ];

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [exportsRes, statsRes] = await Promise.all([
        api.get<Export[]>("/api/exports"),
        api.get<ExportStats>("/api/exports/stats"),
      ]);

      if (!exportsRes.ok || !statsRes.ok) {
        setError(categorizeError(!exportsRes.ok ? exportsRes.status : statsRes.status, "EXPORTS", t));
        return;
      }

      setExports(exportsRes.data);
      setStats(statsRes.data);
    } catch {
      setError(categorizeError(0, "EXPORTS", t));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCreateExport = useCallback(async () => {
    if (!exportType) {
      useAppStore.getState().addToast({ content: t.select_export_type, tone: "error" });
      return;
    }

    try {
      setSaving(true);
      const response = await api.post<Export>("/api/exports", {
        type: exportType,
        format: exportFormat,
      });

      if (!response.ok) {
        setError(categorizeError(response.status, "EXPORT_CREATE", t));
        return;
      }

      setExports([response.data, ...exports]);
      setCreateModal(false);
      setExportType("");
      setExportFormat("csv");
      useAppStore.getState().addToast({ content: t.toast_export_created, tone: "success" });
    } catch {
      setError(categorizeError(0, "EXPORT_CREATE", t));
    } finally {
      setSaving(false);
    }
  }, [exportType, exportFormat, exports, api, t]);

  const handleDownload = useCallback(
    async (exportId: string) => {
      try {
        const response = await fetch(`/api/exports/${exportId}/download`);

        if (!response.ok) {
          setError(categorizeError(response.status, "EXPORT_DOWNLOAD", t));
          return;
        }

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `export-${exportId}.${exportFormat}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      } catch {
        setError(categorizeError(0, "EXPORT_DOWNLOAD", t));
      }
    },
    [exportFormat, fetch, t]
  );

  const getStatusTone = (
    status: "pending" | "completed" | "failed"
  ): "info" | "success" | "critical" => {
    switch (status) {
      case "completed":
        return "success";
      case "failed":
        return "critical";
      case "pending":
      default:
        return "info";
    }
  };

  const formatFileSize = (bytes?: number): string => {
    if (!bytes) return "-";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024)
      return (bytes / 1024).toFixed(2) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  };

  if (loading) {
    return (
      <SkeletonPage title={t.exports} backAction>
        <BlockStack gap="400">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "16px" }}>
            {[1, 2, 3, 4].map((i) => (
              <Card key={i}>
                <BlockStack gap="200">
                  <SkeletonBodyText lines={1} />
                  <SkeletonDisplayText size="medium" />
                </BlockStack>
              </Card>
            ))}
          </div>
          <Card>
            <SkeletonBodyText lines={8} />
          </Card>
        </BlockStack>
      </SkeletonPage>
    );
  }

  return (
    <Page title={t.exports}>
      <BlockStack gap="400">
        {error && (
          <ErrorBanner
            error={error}
            onRetry={fetchData}
            onDismiss={() => setError(null)}
          />
        )}

        {stats && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "16px",
            }}
          >
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">{t.total_exports}</Text>
                <Text as="h3" variant="heading2xl">
                  {stats.total_exports.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">{t.pending}</Text>
                <Text as="h3" variant="heading2xl">
                  {stats.pending.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">{t.completed}</Text>
                <Text as="h3" variant="heading2xl">
                  {stats.completed.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">{t.failed}</Text>
                <Text as="h3" variant="heading2xl">
                  {stats.failed.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button onClick={() => setCreateModal(true)} variant="primary" accessibilityLabel={t.create_export}>
            {t.create_export}
          </Button>
        </div>

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">{t.exports}</Text>
            {exports.length === 0 ? (
              <ExportsEmptyState onAction={() => setCreateModal(true)} />
            ) : (
              <DataTable
                columnContentTypes={["text", "text", "text", "text", "text"]}
                headings={[t.type, t.format, t.status, t.created, t.download]}
                rows={exports.map((exp) => [
                  exp.type,
                  exp.format.toUpperCase(),
                  (
                    <Badge key={`status-${exp.id}`} tone={getStatusTone(exp.status)}>
                      {exp.status}
                    </Badge>
                  ),
                  exp.created_at,
                  exp.status === "completed" ? (
                    <Button
                      key={`download-${exp.id}`}
                      onClick={() => handleDownload(exp.id)}
                      icon={ArrowDownIcon}
                      variant="plain"
                      accessibilityLabel={t.download}
                    >
                      {formatFileSize(exp.file_size)}
                    </Button>
                  ) : (
                    <Text key={`na-${exp.id}`} as="p" variant="bodySm" tone="subdued">
                      -
                    </Text>
                  ),
                ])}
              />
            )}
          </BlockStack>
        </Card>
      </BlockStack>

      <Modal
        open={createModal}
        onClose={() => setCreateModal(false)}
        title={t.create_export}
        primaryAction={{
          content: t.create,
          onAction: handleCreateExport,
          loading: saving,
        }}
        secondaryActions={[
          {
            content: t.cancel,
            onAction: () => setCreateModal(false),
          },
        ]}
      >
        <Modal.Section>
          <BlockStack gap="300">
            <Select
              label={t.export_type}
              options={exportTypeOptions}
              value={exportType}
              onChange={setExportType}
            />
            <Select
              label={t.format}
              options={formatOptions}
              value={exportFormat}
              onChange={setExportFormat}
            />
          </BlockStack>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
