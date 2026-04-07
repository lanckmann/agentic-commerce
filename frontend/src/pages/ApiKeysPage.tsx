import { useState, useEffect, useCallback } from "react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  Badge,
  Banner,
  SkeletonBodyText,
  SkeletonDisplayText,
  SkeletonPage,
  Box,
  InlineStack,
  DataTable,
  Button,
  Modal,
  TextField,
  Select,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { ClipboardIcon } from "@shopify/polaris-icons";
import { useAppStore } from "../stores";
import { ApiKeysEmptyState } from "../components/EmptyStates";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface ApiKey {
  id: string;
  name: string;
  masked_key: string;
  scopes: string[];
  created_at: string;
  status: "active" | "revoked";
}

export function ApiKeysPage() {
  const { t } = useI18n();
  const api = useApiClient();

  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);
  const [keyNameError, setKeyNameError] = useState("");
  const [scopesError, setScopesError] = useState("");
  const [createModal, setCreateModal] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);

  const scopeOptions = [
    { label: t.read_loyalty, value: "read:loyalty" },
    { label: t.write_loyalty, value: "write:loyalty" },
    { label: t.read_analytics, value: "read:analytics" },
    { label: t.write_analytics, value: "write:analytics" },
  ];

  const fetchKeys = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await api.get<ApiKey[]>("/api/developer/keys");
      if (!response.ok) {
        setError(categorizeError(response.status, "API_KEYS", t));
        return;
      }

      setKeys(response.data);
    } catch {
      setError(categorizeError(0, "API_KEYS", t));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  const handleCreateKey = useCallback(async () => {
    if (!keyName.trim()) {
      setKeyNameError(t.error_field_required);
      return;
    }
    if (selectedScopes.length === 0) {
      setScopesError(t.error_field_required);
      return;
    }
    setKeyNameError("");
    setScopesError("");

    try {
      setSaving(true);
      const response = await api.post("/api/developer/keys", {
        name: keyName,
        scopes: selectedScopes,
      });

      if (!response.ok) {
        setError(categorizeError(response.status, "API_KEY_CREATE", t));
        return;
      }

      const data = response.data as any;
      setNewKey(data.raw_key);
      setKeys([...keys, data.key]);
      setKeyName("");
      setSelectedScopes([]);
    } catch {
      setError(categorizeError(0, "API_KEY_CREATE", t));
    } finally {
      setSaving(false);
    }
  }, [keyName, selectedScopes, keys, api, t]);


  const handleCopyKey = useCallback(() => {
    if (newKey) {
      navigator.clipboard.writeText(newKey);
      useAppStore.getState().addToast({ content: t.toast_key_copied, tone: "success" });
    }
  }, [newKey, t]);

  if (loading) {
    return (
      <SkeletonPage title={t.api_keys} backAction>
        <BlockStack gap="400">
          <SkeletonBodyText lines={2} />
          <Card>
            <BlockStack gap="300">
              {[1, 2, 3].map((i) => (
                <BlockStack key={i} gap="200">
                  <InlineStack align="space-between">
                    <SkeletonDisplayText size="small" />
                    <SkeletonBodyText lines={1} />
                  </InlineStack>
                  <SkeletonBodyText lines={1} />
                </BlockStack>
              ))}
            </BlockStack>
          </Card>
        </BlockStack>
      </SkeletonPage>
    );
  }

  return (
    <Page title={t.api_keys}>
      <BlockStack gap="400">
        {error && (
          <ErrorBanner
            error={error}
            onRetry={fetchKeys}
            onDismiss={() => setError(null)}
          />
        )}

        {newKey && (
          <Banner tone="success">
            <BlockStack gap="200">
              <Text as="p" variant="bodyMd">{t.key_created_successfully}</Text>
              <InlineStack gap="200">
                <TextField
                  label=""
                  value={newKey}
                  readOnly
                  autoFocus
                  onChange={() => {}}
                  autoComplete="off"
                />
                <Button onClick={handleCopyKey} icon={ClipboardIcon}>
                  {t.copy}
                </Button>
              </InlineStack>
              <Text as="p" variant="bodySm" tone="subdued">
                {t.save_key_warning}
              </Text>
              <Button onClick={() => setNewKey(null)}>
                {t.dismiss}
              </Button>
            </BlockStack>
          </Banner>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button onClick={() => setCreateModal(true)} variant="primary">
            {t.create_api_key}
          </Button>
        </div>

        {keys.length === 0 && !newKey ? (
          <ApiKeysEmptyState onAction={() => setCreateModal(true)} />
        ) : (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">{t.api_keys}</Text>
              <DataTable
                columnContentTypes={["text", "text", "text", "text", "text"]}
                headings={[t.name, t.key, t.scopes, t.created, t.status]}
                rows={keys.map((key) => [
                  key.name,
                  key.masked_key,
                  <Box key={`scopes-${key.id}`}>
                    <InlineStack gap="100">
                      {key.scopes.map((scope) => (
                        <Badge key={scope} tone="info">
                          {scope}
                        </Badge>
                      ))}
                    </InlineStack>
                  </Box>,
                  key.created_at,
                  <Badge
                    key={`status-${key.id}`}
                    tone={key.status === "active" ? "success" : "critical"}
                  >
                    {key.status}
                  </Badge>,
                ])}
              />
            </BlockStack>
          </Card>
        )}
      </BlockStack>

      <Modal
        open={createModal}
        onClose={() => setCreateModal(false)}
        title={t.create_api_key}
        primaryAction={{
          content: t.create,
          onAction: handleCreateKey,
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
            <TextField
              label={t.key_name}
              value={keyName}
              onChange={setKeyName}
              placeholder={t.production_api_key}
              autoComplete="off"
              error={keyNameError}
            />
            <Select
              label={t.scopes}
              error={scopesError}
              options={[
                { label: t.select_scopes, value: "" },
                ...scopeOptions,
              ]}
              value={selectedScopes[0] || ""}
              onChange={(value) => {
                if (value && !selectedScopes.includes(value)) {
                  setSelectedScopes([...selectedScopes, value]);
                }
              }}
            />
            {selectedScopes.length > 0 && (
              <Box>
                <InlineStack gap="100" wrap>
                  {selectedScopes.map((scope) => (
                    <div key={scope} style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      <Badge tone="info">
                        {scope}
                      </Badge>
                      <Button
                        variant="plain"
                        size="slim"
                        onClick={() =>
                          setSelectedScopes(
                            selectedScopes.filter((s) => s !== scope)
                          )
                        }
                      >
                        ✕
                      </Button>
                    </div>
                  ))}
                </InlineStack>
              </Box>
            )}
          </BlockStack>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
