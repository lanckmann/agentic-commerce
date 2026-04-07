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
  Button,
  TextField,
  Select,
  Tabs,
  Modal,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores";
import { TemplatesEmptyState } from "../components/EmptyStates";
import { useNavigate } from "react-router-dom";
import { ErrorBanner } from "../components/ErrorBanner";
import { categorizeError } from "../utils/errorMessages";
import type { CategorizedError } from "../utils/errorMessages";

interface Template {
  id: string;
  name: string;
  category: string;
  install_count: number;
  rating: number;
  description?: string;
}

interface InstalledTemplate {
  id: string;
  name: string;
  installed_at: string;
}

export function TemplatesPage() {
  const { t } = useI18n();
  const api = useApiClient();
  const navigate = useNavigate();

  const [templates, setTemplates] = useState<Template[]>([]);
  const [installedTemplates, setInstalledTemplates] = useState<
    InstalledTemplate[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CategorizedError | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [activeTab, setActiveTab] = useState(0);
  const [installing, setInstalling] = useState<string | null>(null);
  const [uninstallTarget, setUninstallTarget] = useState<string | null>(null);

  const categories = [
    { label: t.all_categories, value: "" },
    { label: t.email_templates, value: "email" },
    { label: t.sms_templates, value: "sms" },
    { label: t.loyalty_templates, value: "loyalty" },
  ];

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [templatesRes, installedRes] = await Promise.all([
        api.get<Template[]>("/api/templates"),
        api.get<InstalledTemplate[]>("/api/templates/merchant/installed"),
      ]);

      if (!templatesRes.ok || !installedRes.ok) {
        const failedStatus = !templatesRes.ok ? templatesRes.status : installedRes.status;
        setError(categorizeError(failedStatus, "TEMPLATES", t));
        return;
      }

      setTemplates(templatesRes.data);
      setInstalledTemplates(installedRes.data);
    } catch {
      setError(categorizeError(0, "TEMPLATES", t));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleInstall = useCallback(
    async (templateId: string) => {
      try {
        setInstalling(templateId);
        const response = await api.post<InstalledTemplate>(
          `/api/templates/${templateId}/install`
        );

        if (!response.ok) {
          setError(categorizeError(response.status, "TEMPLATE_INSTALL", t));
          return;
        }

        setInstalledTemplates([...installedTemplates, response.data]);
        useAppStore.getState().addToast({ content: t.toast_template_installed, tone: "success" });
      } catch {
        setError(categorizeError(0, "TEMPLATE_INSTALL", t));
      } finally {
        setInstalling(null);
      }
    },
    [installedTemplates, api, t]
  );

  const handleUninstall = useCallback(
    async (templateId: string) => {
      try {
        setInstalling(templateId);
        setUninstallTarget(null);
        const response = await api.delete(
          `/api/templates/${templateId}/install`
        );

        if (!response.ok) {
          setError(categorizeError(response.status, "TEMPLATE_UNINSTALL", t));
          return;
        }

        setInstalledTemplates(
          installedTemplates.filter((t) => t.id !== templateId)
        );
        useAppStore.getState().addToast({ content: t.toast_template_uninstalled, tone: "success" });
      } catch {
        setError(categorizeError(0, "TEMPLATE_UNINSTALL", t));
      } finally {
        setInstalling(null);
      }
    },
    [installedTemplates, api, t]
  );

  const filteredTemplates = templates.filter((template) => {
    const matchesSearch = template.name
      .toLowerCase()
      .includes(searchTerm.toLowerCase());
    const matchesCategory =
      !selectedCategory || template.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const browseContent = (
    <BlockStack gap="400">
      <Card>
        <BlockStack gap="300">
          <TextField
            label={t.search}
            placeholder={t.search_templates}
            value={searchTerm}
            onChange={setSearchTerm}
            autoComplete="off"
          />
          <Select
            label={t.category}
            options={categories}
            value={selectedCategory}
            onChange={setSelectedCategory}
          />
        </BlockStack>
      </Card>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))",
          gap: "16px",
        }}
      >
        {filteredTemplates.map((template) => (
          <Card key={template.id}>
            <BlockStack gap="200">
              <Text as="h3" variant="headingMd">{template.name}</Text>
              <Text as="p" variant="bodySm">{template.description}</Text>
              <InlineStack gap="100">
                <Badge tone="info">{template.category}</Badge>
                <Badge>{`${template.rating.toFixed(1)} ⭐`}</Badge>
              </InlineStack>
              <Text as="p" variant="bodySm" tone="subdued">
                {template.install_count.toLocaleString("en-US")}{" "}
                {t.installs}
              </Text>
              <Button
                onClick={() => handleInstall(template.id)}
                loading={installing === template.id}
              >
                {t.install}
              </Button>
            </BlockStack>
          </Card>
        ))}
      </div>
    </BlockStack>
  );

  const installedContent = (
    <BlockStack gap="400">
      {installedTemplates.length === 0 ? (
        <TemplatesEmptyState onAction={() => setActiveTab(0)} />
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))",
            gap: "16px",
          }}
        >
          {installedTemplates.map((template) => {
            return (
              <Card key={template.id}>
                <BlockStack gap="200">
                  <Text as="h3" variant="headingMd">{template.name}</Text>
                  <Text as="p" variant="bodySm" tone="subdued">
                    {t.installed} {template.installed_at}
                  </Text>
                  <Button
                    onClick={() => setUninstallTarget(template.id)}
                    loading={installing === template.id}
                    tone="critical"
                  >
                    {t.uninstall}
                  </Button>
                </BlockStack>
              </Card>
            );
          })}
        </div>
      )}
    </BlockStack>
  );

  if (loading) {
    return (
      <SkeletonPage title={t.templates} backAction>
        <BlockStack gap="400">
          <Card>
            <BlockStack gap="300">
              <SkeletonBodyText lines={2} />
              <SkeletonBodyText lines={2} />
            </BlockStack>
          </Card>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: "16px" }}>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Card key={i}>
                <BlockStack gap="200">
                  <SkeletonDisplayText size="small" />
                  <SkeletonBodyText lines={2} />
                  <SkeletonBodyText lines={1} />
                  <SkeletonBodyText lines={1} />
                </BlockStack>
              </Card>
            ))}
          </div>
        </BlockStack>
      </SkeletonPage>
    );
  }

  return (
    <Page title={t.templates} backAction={{ content: t.back_to_dashboard, onAction: () => navigate("/") }}>
      <BlockStack gap="400">
        {error && (
          <ErrorBanner
            error={error}
            onRetry={fetchData}
            onDismiss={() => setError(null)}
          />
        )}

        <Tabs
          tabs={[
            {
              id: "browse",
              content: t.browse,
              panelID: "browse-panel",
            },
            {
              id: "installed",
              content: t.installed,
              panelID: "installed-panel",
            },
          ]}
          selected={activeTab}
          onSelect={setActiveTab}
        >
          {activeTab === 0 && browseContent}
          {activeTab === 1 && installedContent}
        </Tabs>
      </BlockStack>

      <Modal
        open={uninstallTarget !== null}
        onClose={() => setUninstallTarget(null)}
        title={t.uninstall_template_title}
        primaryAction={{
          content: t.uninstall,
          onAction: () => uninstallTarget && handleUninstall(uninstallTarget),
          destructive: true,
        }}
        secondaryActions={[
          {
            content: t.cancel,
            onAction: () => setUninstallTarget(null),
          },
        ]}
      >
        <Modal.Section>
          <Text as="p" variant="bodyMd">
            {t.confirm_uninstall_template}
          </Text>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
