import { useState, useEffect, useCallback, useRef } from "react";
import {
  Popover,
  Button,
  Text,
  BlockStack,
  InlineStack,
  Box,
  Divider,
  Tooltip,
} from "@shopify/polaris";
import { NotificationIcon } from "@shopify/polaris-icons";
import { useApiClient } from "./hooks/useApiClient";
import { useI18n, Translations } from "./i18n";
import { usePollingInterval } from "./hooks/usePollingInterval";

// ─── Types ───────────────────────────────────────────────────────────────────

interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

interface NotificationBellProps {
  pollInterval?: number; // ms, default 30s
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function timeAgo(dateStr: string, t: Translations): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return t.notif_just_now;
  if (diffMin < 60) return t.notif_minutes_ago.replace("{n}", diffMin.toString());
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return t.notif_hours_ago.replace("{n}", diffH.toString());
  const diffD = Math.floor(diffH / 24);
  return t.notif_days_ago.replace("{n}", diffD.toString());
}

function getNotificationIcon(type: string): string {
  switch (type) {
    case "agent_product_view": return "🤖";
    case "agent_checkout": return "🛒";
    case "plan_changed": return "💳";
    case "onboarding_complete": return "✅";
    case "enrichment_complete": return "✨";
    default: return "📢";
  }
}

// ─── Component ───────────────────────────────────────────────────────────────

export function NotificationBell({ pollInterval = 30000 }: NotificationBellProps) {
  const api = useApiClient();
  const { t } = useI18n();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [popoverActive, setPopoverActive] = useState(false);

  const [sseAvailable, setSseAvailable] = useState(true);

  // Consecutive error tracking for graceful degradation
  const consecutiveErrorsRef = useRef(0);
  const MAX_CONSECUTIVE_ERRORS = 3;
  const [degraded, setDegraded] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      const response = await api.get<{ notifications: Notification[]; unreadCount: number }>("/api/notifications?limit=20");
      if (response.ok) {
        setNotifications(response.data.notifications || []);
        setUnreadCount(response.data.unreadCount || 0);
        // Reset error counter on success — connection restored
        if (consecutiveErrorsRef.current > 0) {
          consecutiveErrorsRef.current = 0;
          setDegraded(false);
        }
      } else {
        consecutiveErrorsRef.current += 1;
        console.warn(`[NotificationBell] Failed to fetch notifications: HTTP ${response.status} (attempt ${consecutiveErrorsRef.current})`);
        if (consecutiveErrorsRef.current >= MAX_CONSECUTIVE_ERRORS) {
          setDegraded(true);
        }
      }
    } catch (err) {
      // Graceful degradation: log structured warning and track consecutive failures
      consecutiveErrorsRef.current += 1;
      const message = err instanceof Error ? err.message : "Unknown error";
      console.warn(`[NotificationBell] Failed to fetch notifications: ${message} (attempt ${consecutiveErrorsRef.current})`);
      if (consecutiveErrorsRef.current >= MAX_CONSECUTIVE_ERRORS) {
        setDegraded(true);
      }
    }
  }, [api.get]);

  // Real-time SSE-based notification stream with polling fallback
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let isMounted = true;

    const connectSSE = () => {
      try {
        eventSource = new EventSource("/api/merchant/notifications/stream");

        eventSource.addEventListener("notification", (event) => {
          if (!isMounted) return;
          try {
            const notification = JSON.parse(event.data);
            setNotifications((prev) => [notification, ...prev.slice(0, 19)]);
            setUnreadCount((prev) => prev + 1);
            // SSE success clears degraded state
            consecutiveErrorsRef.current = 0;
            setDegraded(false);
          } catch (parseErr) {
            console.warn("[NotificationBell] SSE notification parse error:", parseErr instanceof Error ? parseErr.message : parseErr);
          }
        });

        eventSource.addEventListener("update", (event) => {
          if (!isMounted) return;
          try {
            const data = JSON.parse(event.data);
            setNotifications(data.notifications || []);
            setUnreadCount(data.unreadCount || 0);
            consecutiveErrorsRef.current = 0;
            setDegraded(false);
          } catch (parseErr) {
            console.warn("[NotificationBell] SSE update parse error:", parseErr instanceof Error ? parseErr.message : parseErr);
          }
        });

        eventSource.onerror = () => {
          // SSE connection failed, fall back to polling
          console.warn("[NotificationBell] SSE connection error, falling back to polling");
          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }
          setSseAvailable(false);
        };
      } catch (err) {
        // EventSource not supported or failed to connect, use polling fallback
        console.warn("[NotificationBell] EventSource not available, using polling fallback");
        setSseAvailable(false);
      }
    };

    connectSSE();

    return () => {
      isMounted = false;
      if (eventSource) {
        eventSource.close();
      }
    };
  }, []);

  // Polling fallback when SSE is unavailable (respects page visibility)
  usePollingInterval(fetchNotifications, {
    intervalMs: pollInterval,
    enabled: !sseAvailable,
    immediate: false,
  });

  const markAllRead = useCallback(async () => {
    try {
      await api.post("/api/notifications/mark-all-read");
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.warn("[NotificationBell] Failed to mark notifications as read:", err instanceof Error ? err.message : err);
    }
  }, [api.post]);

  const togglePopover = useCallback(() => {
    setPopoverActive((prev) => !prev);
  }, []);

  // Listen for keyboard shortcut toggle event
  useEffect(() => {
    const handler = () => setPopoverActive((prev) => !prev);
    window.addEventListener("toggle-notifications", handler);
    return () => window.removeEventListener("toggle-notifications", handler);
  }, []);

  const activator = (
    <div style={{ position: "relative", display: "inline-block" }}>
      <Button
        icon={NotificationIcon}
        onClick={togglePopover}
        accessibilityLabel={t.notifications}
        variant="tertiary"
      />
      {unreadCount > 0 && !degraded && (
        <span
          style={{
            position: "absolute",
            top: -4,
            right: -4,
            background: "var(--p-color-critical)",
            color: "var(--p-color-text-on-critical)",
            borderRadius: "50%",
            width: 18,
            height: 18,
            fontSize: 11,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            lineHeight: 1,
          }}
        >
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      )}
      {degraded && (
        <Tooltip content={t.notif_unavailable_tooltip}>
          <span
            style={{
              position: "absolute",
              top: -4,
              right: -4,
              background: "var(--p-color-bg-fill-warning)",
              color: "var(--p-color-text)",
              borderRadius: "50%",
              width: 18,
              height: 18,
              fontSize: 11,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              lineHeight: 1,
              cursor: "help",
            }}
          >
            {t.notif_unavailable_badge}
          </span>
        </Tooltip>
      )}
    </div>
  );

  return (
    <Popover
      active={popoverActive}
      activator={activator}
      autofocusTarget="first-node"
      onClose={togglePopover}
      preferredAlignment="right"
    >
      <Box padding="400" minWidth="320px">
        <BlockStack gap="300">
          <InlineStack align="space-between" blockAlign="center">
            <Text as="h3" variant="headingSm">
              {t.notifications}
            </Text>
            {unreadCount > 0 && (
              <Button variant="plain" onClick={markAllRead}>
                {t.mark_all_read}
              </Button>
            )}
          </InlineStack>
          <Divider />

          {notifications.length === 0 ? (
            <Box padding="400">
              <Text as="p" variant="bodySm" tone="subdued" alignment="center">
                {t.no_notifications}
              </Text>
            </Box>
          ) : (
            <BlockStack gap="200">
              {notifications.map((notif) => (
                <Box
                  key={notif.id}
                  padding="200"
                  borderRadius="100"
                  background={notif.read ? "bg-surface" : "bg-surface-info"}
                >
                  <InlineStack gap="200" blockAlign="start">
                    <Text as="span" variant="bodyMd">
                      {getNotificationIcon(notif.type)}
                    </Text>
                    <BlockStack gap="050">
                      <Text
                        as="p"
                        variant="bodySm"
                        fontWeight={notif.read ? "regular" : "semibold"}
                      >
                        {notif.message}
                      </Text>
                      <Text as="p" variant="bodySm" tone="subdued">
                        {timeAgo(notif.createdAt, t)}
                      </Text>
                    </BlockStack>
                  </InlineStack>
                </Box>
              ))}
            </BlockStack>
          )}
        </BlockStack>
      </Box>
    </Popover>
  );
}
