import { useState, useEffect, useCallback } from "react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  Banner,
  SkeletonBodyText,
  InlineStack,
  DataTable,
  Button,
  Modal,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores";
import { WebhooksEmptyState } from "../components/EmptyStates";

interface QueueStats {
  pending: number;
  completed: number;
  failed: number;
  processing_rate: number;
}

interface DLQJob {
  id: string;
  topic: string;
  error: string;
  attempts: number;
  created: string;
}

export function WebhooksPage() {
  const { t } = useI18n();
  const api = useApiClient();

  const [stats, setStats] = useState<QueueStats | null>(null);
  const [dlqJobs, setDlqJobs] = useState<DLQJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [purgeModal, setPurgeModal] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [statsRes, dlqRes] = await Promise.all([
        api.get<QueueStats>("/api/webhooks/queue/stats"),
        api.get<DLQJob[]>("/api/webhooks/dlq"),
      ]);

      if (!statsRes.ok || !dlqRes.ok) {
        throw new Error(t.error);
      }

      setStats(statsRes.data);
      setDlqJobs(dlqRes.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.error);
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleProcessQueue = useCallback(async () => {
    try {
      setActionLoading("process");
      const res = await api.post("/api/webhooks/queue/process", {});

      if (!res.ok) {
        throw new Error("Failed to process queue");
      }

      useAppStore.getState().addToast({ content: t.toast_queue_processed, tone: "success" });
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.error);
    } finally {
      setActionLoading(null);
    }
  }, [api, fetchData, t]);

  const handleRetryJob = useCallback(
    async (jobId: string) => {
      try {
        setActionLoading(jobId);
        const res = await api.post(`/api/webhooks/dlq/${jobId}/retry`, {});

        if (!res.ok) {
          throw new Error("Failed to retry job");
        }

        await fetchData();
      } catch (err) {
        setError(err instanceof Error ? err.message : t.error);
      } finally {
        setActionLoading(null);
      }
    },
    [api, fetchData, t]
  );

  const handlePurgeDLQ = useCallback(async () => {
    try {
      setActionLoading("purge");
      const res = await api.delete("/api/webhooks/dlq");

      if (!res.ok) {
        throw new Error("Failed to purge DLQ");
      }

      useAppStore.getState().addToast({ content: t.toast_dlq_purged, tone: "success" });
      setPurgeModal(false);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.error);
    } finally {
      setActionLoading(null);
    }
  }, [api, fetchData, t]);

  const formatTimestamp = (ts: string) => {
    const date = new Date(ts);
    return date.toLocaleString("en-US");
  };

  if (loading) {
    return (
      <Page title={t.webhook_queue}>
        <Card>
          <SkeletonBodyText />
        </Card>
      </Page>
    );
  }

  return (
    <Page title={t.webhook_queue}>
      <BlockStack gap="400">
        {error && (
          <Banner tone="critical">
            <p>{error}</p>
          </Banner>
        )}

        {stats && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: "16px",
              }}
            >
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">{t.webhook_pending}</Text>
                  <Text as="h3" variant="heading2xl">
                    {stats.pending.toLocaleString("en-US")}
                  </Text>
                </BlockStack>
              </Card>
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">{t.webhook_completed}</Text>
                  <Text as="h3" variant="heading2xl">
                    {stats.completed.toLocaleString("en-US")}
                  </Text>
                </BlockStack>
              </Card>
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">Failed</Text>
                  <Text as="h3" variant="heading2xl" tone="critical">
                    {stats.failed.toLocaleString("en-US")}
                  </Text>
                </BlockStack>
              </Card>
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">Processing Rate</Text>
                  <Text as="h3" variant="heading2xl">
                    {stats.processing_rate.toFixed(2)}/s
                  </Text>
                </BlockStack>
              </Card>
            </div>

            <Card>
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">Queue Management</Text>
                <Button
                  onClick={handleProcessQueue}
                  loading={actionLoading === "process"}
                  accessibilityLabel={t.process_queue}
                >
                  {t.process_queue}
                </Button>
              </InlineStack>
            </Card>
          </>
        )}

        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between">
              <Text as="h2" variant="headingMd">{t.dead_letter_queue}</Text>
              <Button
                tone="critical"
                onClick={() => setPurgeModal(true)}
                loading={actionLoading === "purge"}
                accessibilityLabel={t.purge}
              >
                {t.purge_dlq}
              </Button>
            </InlineStack>

            {dlqJobs.length > 0 ? (
              <DataTable
                columnContentTypes={[
                  "text",
                  "text",
                  "numeric",
                  "text",
                  "text",
                ]}
                headings={[
                  t.topic,
                  t.error,
                  t.attempts,
                  t.created,
                  t.actions,
                ]}
                rows={dlqJobs.map((job) => [
                  job.topic,
                  job.error.substring(0, 50) + (job.error.length > 50 ? "..." : ""),
                  job.attempts.toString(),
                  formatTimestamp(job.created),
                  <Button
                    key={job.id}
                    size="slim"
                    onClick={() => handleRetryJob(job.id)}
                    loading={actionLoading === job.id}
                    accessibilityLabel={t.retry_job}
                  >
                    {t.retry_job}
                  </Button>,
                ])}
              />
            ) : dlqJobs.length === 0 && stats && stats.pending === 0 && stats.failed === 0 ? (
              <WebhooksEmptyState />
            ) : (
              <Text as="p" variant="bodySm" tone="subdued">
                No failed jobs
              </Text>
            )}
          </BlockStack>
        </Card>
      </BlockStack>

      <Modal
        open={purgeModal}
        onClose={() => setPurgeModal(false)}
        title="Purge Dead Letter Queue"
        primaryAction={{
          content: t.purge,
          onAction: handlePurgeDLQ,
          loading: actionLoading === "purge",
        }}
        secondaryActions={[
          {
            content: t.cancel,
            onAction: () => setPurgeModal(false),
          },
        ]}
      >
        <Modal.Section>
          <Text as="p" variant="bodyMd">
            Are you sure you want to purge all failed jobs from the Dead Letter
            Queue? This action cannot be undone.
          </Text>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
