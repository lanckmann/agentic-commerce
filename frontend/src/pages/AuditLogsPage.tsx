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
  DataTable,
  Button,
  Select,
  TextField,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { AuditLogsEmptyState } from "../components/EmptyStates";
import { useNavigate } from "react-router-dom";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface AuditLog {
  timestamp: string;
  action: string;
  severity: "info" | "warning" | "error" | "critical";
  actor: string;
  details: string;
}

interface AuditStats {
  total_logs: number;
  logs_today: number;
  by_severity: Record<string, number>;
}

export function AuditLogsPage() {
  const { t } = useI18n();
  const api = useApiClient();
  const navigate = useNavigate();

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [stats, setStats] = useState<AuditStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);

  const [severity, setSeverity] = useState("");
  const [action, setAction] = useState("");
  const [_limit, _setLimit] = useState(50);
  const [offset, setOffset] = useState(0);

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      if (severity) params.append("severity", severity);
      if (action) params.append("action", action);
      params.append("limit", _limit.toString());
      params.append("offset", offset.toString());

      const [logsRes, statsRes] = await Promise.all([
        api.get<AuditLog[]>(`/api/audit-logs?${params}`),
        api.get<AuditStats>("/api/audit-logs/stats"),
      ]);

      if (!logsRes.ok || !statsRes.ok) {
        setError(categorizeError(!logsRes.ok ? logsRes.status : statsRes.status, "AUDIT_LOGS", t));
        return;
      }

      setLogs(logsRes.data || []);
      setStats(statsRes.data);
    } catch {
      setError(categorizeError(0, "AUDIT_LOGS", t));
    } finally {
      setLoading(false);
    }
  }, [api.get, severity, action, _limit, offset, t]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const getSeverityBadge = (sev: string) => {
    switch (sev) {
      case "info":
        return <Badge tone="info">{sev}</Badge>;
      case "warning":
        return <Badge tone="attention">{sev}</Badge>;
      case "error":
        return <Badge tone="critical">{sev}</Badge>;
      case "critical":
        return <Badge tone="critical">{sev}</Badge>;
      default:
        return <Badge>{sev}</Badge>;
    }
  };

  const formatTimestamp = (ts: string) => {
    const date = new Date(ts);
    return date.toLocaleString("en-US");
  };

  if (loading && logs.length === 0) {
    return (
      <SkeletonPage title={t.audit_logs} backAction>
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
            <BlockStack gap="300">
              <SkeletonDisplayText size="small" />
              <InlineStack gap="200">
                <SkeletonBodyText lines={2} />
                <SkeletonBodyText lines={2} />
              </InlineStack>
            </BlockStack>
          </Card>
          <Card>
            <SkeletonBodyText lines={15} />
          </Card>
        </BlockStack>
      </SkeletonPage>
    );
  }

  return (
    <Page title={t.audit_logs}>
      <BlockStack gap="400">
        {error && (
          <ErrorBanner
            error={error}
            onRetry={fetchLogs}
            onDismiss={() => setError(null)}
          />
        )}

        {stats && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "16px",
            }}
          >
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">Total Logs</Text>
                <Text as="h3" variant="heading2xl">
                  {stats.total_logs.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">Today</Text>
                <Text as="h3" variant="heading2xl">
                  {stats.logs_today.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">Critical Events</Text>
                <Text as="h3" variant="heading2xl">
                  {(stats.by_severity.critical || 0).toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
          </div>
        )}

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">Filters</Text>
            <InlineStack gap="200">
              <Select
                label={t.audit_severity}
                options={[
                  { label: t.all_severities, value: "" },
                  { label: "Info", value: "info" },
                  { label: "Warning", value: "warning" },
                  { label: "Error", value: "error" },
                  { label: "Critical", value: "critical" },
                ]}
                value={severity}
                onChange={setSeverity}
              />
              <TextField
                label={t.audit_action}
                value={action}
                onChange={setAction}
                placeholder={t.all_actions}
                autoComplete="off"
              />
              <Button onClick={() => setOffset(0)} accessibilityLabel={t.search}>
                {t.search}
              </Button>
            </InlineStack>
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">{t.audit_logs}</Text>
            {logs.length > 0 ? (
              <DataTable
                columnContentTypes={[
                  "text",
                  "text",
                  "text",
                  "text",
                  "text",
                ]}
                headings={[
                  t.audit_timestamp,
                  t.audit_action,
                  t.audit_severity,
                  t.audit_actor,
                  t.details,
                ]}
                rows={logs.map((log) => [
                  formatTimestamp(log.timestamp),
                  log.action,
                  getSeverityBadge(log.severity),
                  log.actor,
                  log.details.substring(0, 50) + (log.details.length > 50 ? "..." : ""),
                ])}
              />
            ) : (
              <AuditLogsEmptyState onAction={() => navigate("/")} />
            )}
          </BlockStack>
        </Card>

        <InlineStack gap="200">
          <Button
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - _limit))}
            accessibilityLabel="Previous page"
          >
            Previous
          </Button>
          <Text as="p" variant="bodySm">
            Page {Math.floor(offset / _limit) + 1}
          </Text>
          <Button
            onClick={() => setOffset(offset + _limit)}
            accessibilityLabel="Next page"
          >
            Next
          </Button>
        </InlineStack>
      </BlockStack>
    </Page>
  );
}
