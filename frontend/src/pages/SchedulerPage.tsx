import { useState, useEffect, useCallback } from "react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  Badge,
  Banner,
  SkeletonBodyText,
  InlineStack,
  DataTable,
  Button,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores";
import { SchedulerEmptyState } from "../components/EmptyStates";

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
  const [error, setError] = useState<string | null>(null);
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
        throw new Error(t.error);
      }

      setTasks(tasksRes.data || []);
      setStats(statsRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.error);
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
          throw new Error("Failed to run task");
        }

        useAppStore.getState().addToast({ content: t.toast_task_executed, tone: "success" });
        await fetchData();
      } catch (err) {
        setError(err instanceof Error ? err.message : t.error);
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
          throw new Error("Failed to toggle task");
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

  const handleRunAllDue = useCallback(async () => {
    try {
      setActionLoading("all");
      const res = await api.post("/api/scheduler/run-due");

      if (!res.ok) {
        throw new Error("Failed to run due tasks");
      }

      useAppStore.getState().addToast({ content: t.toast_task_executed, tone: "success" });
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.error);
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
      <Page title={t.scheduled_tasks}>
        <Card>
          <SkeletonBodyText />
        </Card>
      </Page>
    );
  }

  return (
    <Page title={t.scheduled_tasks}>
      <BlockStack gap="400">
        {error && (
          <Banner tone="critical">
            <p>{error}</p>
          </Banner>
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
