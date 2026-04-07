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
  Box,
  InlineStack,
  DataTable,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { A2AInboxEmptyState } from "../components/EmptyStates";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface A2AMessage {
  id: string;
  from_agent: string;
  intent: string;
  timestamp: string;
  status: "pending" | "processed" | "failed";
  message: string;
}

interface A2AStats {
  total_messages: number;
  by_intent: Record<string, number>;
  by_agent: Record<string, number>;
}

const INTENT_TONE_MAP: Record<
  string,
  "info" | "warning" | "critical" | "success"
> = {
  VERIFY_COMPATIBILITY: "info",
  CHECK_LOYALTY_STATUS: "warning",
  REQUEST_HUMAN_HANDOFF: "critical",
};

export function A2AInboxPage() {
  const { t } = useI18n();
  const api = useApiClient();

  const [messages, setMessages] = useState<A2AMessage[]>([]);
  const [stats, setStats] = useState<A2AStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [messagesRes, statsRes] = await Promise.all([
        api.get<A2AMessage[]>("/api/a2a/inbox"),
        api.get<A2AStats>("/api/a2a/stats"),
      ]);

      if (!messagesRes.ok || !statsRes.ok) {
        const status = !messagesRes.ok ? messagesRes.status : statsRes.status;
        setError(categorizeError(status, "A2A_INBOX", t));
        return;
      }

      setMessages(messagesRes.data);
      setStats(statsRes.data);
    } catch {
      setError(categorizeError(0, "A2A_INBOX", t));
    } finally {
      setLoading(false);
    }
  }, [api.get, t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (loading) {
    return (
      <SkeletonPage title={t.a2a_inbox} backAction>
        <BlockStack gap="400">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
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
            <SkeletonBodyText lines={10} />
          </Card>
        </BlockStack>
      </SkeletonPage>
    );
  }

  const getIntentTone = (intent: string): "info" | "warning" | "critical" | "success" => {
    return INTENT_TONE_MAP[intent] || "info";
  };

  return (
    <Page title={t.a2a_inbox}>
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
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "16px",
            }}
          >
            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">{t.total_messages}</Text>
                <Text as="h3" variant="heading2xl">
                  {stats.total_messages.toLocaleString("en-US")}
                </Text>
              </BlockStack>
            </Card>

            {Object.entries(stats.by_intent).map(([intent, count]) => (
              <Card key={intent}>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">{intent}</Text>
                  <Text as="h3" variant="heading2xl">{count.toLocaleString("en-US")}</Text>
                </BlockStack>
              </Card>
            ))}

            {Object.entries(stats.by_agent).slice(0, 2).map(([agent, count]) => (
              <Card key={agent}>
                <BlockStack gap="200">
                  <Text as="p" variant="bodySm">{agent}</Text>
                  <Text as="h3" variant="heading2xl">{count.toLocaleString("en-US")}</Text>
                </BlockStack>
              </Card>
            ))}
          </div>
        )}

        {messages.length > 0 ? (
          <>
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">{t.messages}</Text>
                <DataTable
                  columnContentTypes={["text", "text", "text", "text"]}
                  headings={[t.from_agent, t.intent, t.timestamp, t.status]}
                  rows={messages.map((msg) => [
                    msg.from_agent,
                    (
                      <Badge key={`intent-${msg.id}`} tone={getIntentTone(msg.intent)}>
                        {msg.intent}
                      </Badge>
                    ),
                    msg.timestamp,
                    (
                      <Badge
                        key={`status-${msg.id}`}
                        tone={
                          msg.status === "processed"
                            ? "success"
                            : msg.status === "failed"
                              ? "critical"
                              : "warning"
                        }
                      >
                        {msg.status}
                      </Badge>
                    ),
                  ])}
                />
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">{t.recent_message}</Text>
                <Box padding="400" background="bg-surface-secondary">
                  <BlockStack gap="200">
                    <InlineStack gap="200">
                      <div>
                        <Text as="p" variant="bodySm" fontWeight="bold">
                          {t.from_agent}
                        </Text>
                        <Text as="p" variant="bodySm">{messages[0].from_agent}</Text>
                      </div>
                      <div>
                        <Text as="p" variant="bodySm" fontWeight="bold">
                          {t.intent}
                        </Text>
                        <Badge tone={getIntentTone(messages[0].intent)}>
                          {messages[0].intent}
                        </Badge>
                      </div>
                    </InlineStack>
                    <div>
                      <Text as="p" variant="bodySm" fontWeight="bold">
                        {t.message}
                      </Text>
                      <Text as="p" variant="bodySm">{messages[0].message}</Text>
                    </div>
                  </BlockStack>
                </Box>
              </BlockStack>
            </Card>
          </>
        ) : (
          <A2AInboxEmptyState />
        )}
      </BlockStack>
    </Page>
  );
}
