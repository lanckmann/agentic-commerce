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
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores";
import { SchedulerEmptyState } from "../components/EmptyStates";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface ScheduledTask {
  id: string;
  name: string;
  schedule: string;
  last_run: string | null;
  next_run: string;
  status: "active" | "paused" | "failed";
  enabled: boolean;
}

interface SchedulerStats {
  total_tasks: number;
  active_tasks: number;
  failed_tasks: number;
  last_execution: string;
}

export function SchedulerPage() {
  const { t } = useI18n();
  const api = useApiClient();

  const [tasks, setTasks] = useState<ScheduledTask[]>([]);
  const [stats, setStats] = useState<SchedulerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [tasksRes, statsRes] = await Promise.all([
        api.get<ScheduledTask[]>("/api/scheduler/tasks"),
        api.get<SchedulerStats>("/api/scheduler/stats"),
      ]);

      if (!tasksRes.ok || !statsRes.ok) {
        const failedStatus = !tasksRes.ok ? tasksRes.status : statsRes.status;
        setError(categorizeError(failedStatus, "SCHEDULER", t));
        return;
      }

      setTasks(tasksRes.data || []);
      setStats(statsRes.data);
    } catch {
      setError(categorizeError(0, "SCHEDULER", t));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return <Badge tone="success">Active</Badge>;
      case "paused":
        return <Badge tone="attention">Paused</Badge>;
      case "failed":
        return <Badge tone="critical">Failed</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  const handleRunNow = useCallback(
    async (taskId: string) => {
      try {
        setActionLoading(taskId);
        const res = await api.post(`/api/scheduler/tasks/${taskId}/run`);

        if (!res.ok) {
          setError(categorizeError(res.status, "SCHEDULER_RUN", t));
          return;
        }

        useAppStore.getState().addToast({ content: t.toast_task_executed, tone: "success" });
        await fetchData();
      } catch {
        setError(categorizeError(0, "SCHEDULER_RUN", t));
      } finally {
        setActionLoading(null);
      }
    },
    [api, fetchData, t]
  );

  const handleToggleTask = useCallback(
    async (taskId: string, enabled: boolean) => {
      try {
        setActionLoading(taskId);
        const res = await api.put(`/api/scheduler/tasks/${taskId}`, {
          enabled: !enabled,
        });

        if (!res.ok) {
          setError(categorizeError(res.status, "SCHEDULER_TOGGLE", t));
          return;
        }

        await fetchData();
      } catch {
        setError(categorizeError(0, "SCHEDULER_TOGGLE", t));
      } finally {
        setActionLoading(null);
      }
    },
    [api, fetchData, t]
  );

  const handleRunAllDue = useCallback(async () => {
    try {
      setActionLoading("all");
      const res = await api.post("/api/scheduler/run-due");

      if (!res.ok) {
        setError(categorizeError(res.status, "SCHEDULER_RUN", t));
        return;
      }

      useAppStore.getState().addToast({ content: t.toast_task_executed, tone: "success" });
      await fetchData();
    } catch {
      setError(categorizeError(0, "SCHEDULER_RUN", t));
    } finally {
      setActionLoading(null);
    }
  }, [api, fetchData, t]);

  const formatTimestamp = (ts: string | null) => {
    if (!ts) return t.never;
    const date = new Date(ts);
    return date.toLocaleString("en-US");
  };

  if (loading) {
    return (
      <SkeletonPage title={t.scheduled_tasks} backAction>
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
              <InlineStack align="space-between">
                <SkeletonDisplayText size="small" />
                <SkeletonBodyText lines={1} />
              </InlineStack>
              <SkeletonBodyText lines={6} />
            </BlockStack>
          </Card>
        </BlockStack>
      </SkeletonPage>
    );
  }

  return (
    <Page title={t.scheduled_tasks}>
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
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "16px",
            }}
          >
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">Total Tasks</Text>
                <Text as="h3" variant="heading2xl">
                  {stats.total_tasks.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">Active</Text>
                <Text as="h3" variant="heading2xl">
                  {stats.active_tasks.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">Failed</Text>
                <Text as="h3" variant="heading2xl" tone="critical">
                  {stats.failed_tasks.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>
          </div>
        )}

        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between">
              <Text as="h2" variant="headingMd">{t.scheduled_tasks}</Text>
              <Button
                onClick={handleRunAllDue}
                loading={actionLoading === "all"}
                accessibilityLabel={t.run_due_tasks}
              >
                {t.run_due_tasks}
              </Button>
            </InlineStack>

            {tasks.length > 0 ? (
              <DataTable
                columnContentTypes={[
                  "text",
                  "text",
                  "text",
                  "text",
                  "text",
                  "text",
                ]}
                headings={[
                  t.task_name,
                  t.task_schedule,
                  t.task_last_run,
                  t.task_next_run,
                  t.status,
                  t.actions,
                ]}
                rows={tasks.map((task) => [
                  task.name,
                  task.schedule,
                  formatTimestamp(task.last_run),
                  formatTimestamp(task.next_run),
                  getStatusBadge(task.status),
                  <InlineStack key={task.id} gap="100">
                    <Button
                      size="slim"
                      onClick={() => handleRunNow(task.id)}
                      loading={actionLoading === task.id}
                      accessibilityLabel={t.run_now}
                    >
                      {t.run_now}
                    </Button>
                    <Button
                      size="slim"
                      variant={task.enabled ? "primary" : "secondary"}
                      onClick={() => handleToggleTask(task.id, task.enabled)}
                      loading={actionLoading === task.id}
                      accessibilityLabel={task.enabled ? t.pause : t.enable}
                    >
                      {task.enabled ? t.pause : t.enable}
                    </Button>
                  </InlineStack>,
                ])}
              />
            ) : (
              <SchedulerEmptyState />
            )}
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
