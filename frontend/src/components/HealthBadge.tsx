import { useState, useEffect, useCallback } from "react";
import { Badge, Tooltip } from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";

type HealthStatus = "healthy" | "degraded" | "unhealthy";

interface HealthResponse {
  status: HealthStatus;
  timestamp: string;
}

const BADGE_TONE: Record<HealthStatus, "success" | "attention" | "critical"> = {
  healthy: "success",
  degraded: "attention",
  unhealthy: "critical",
};

const POLL_INTERVAL = 60_000; // 1 minute

export function HealthBadge() {
  const { t } = useI18n();
  const api = useApiClient();
  const [status, setStatus] = useState<HealthStatus | null>(null);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await api.get<HealthResponse>("/api/health");
      if (res.ok && res.data) {
        setStatus(res.data.status);
      }
    } catch {
      // Silently fail — badge just won't show
    }
  }, [api.get]);

  useEffect(() => {
    fetchHealth();
    const id = setInterval(fetchHealth, POLL_INTERVAL);
    return () => clearInterval(id);
  }, [fetchHealth]);

  if (!status) return null;

  const label = status === "healthy" ? t.healthy : status === "degraded" ? t.degraded : t.unhealthy;

  return (
    <Tooltip content={t.system_health}>
      <Badge tone={BADGE_TONE[status]}>{label}</Badge>
    </Tooltip>
  );
}
