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
  Button,
  TextField,
  Select,
  Tabs,
} from "@shopify/polaris";
import { useApiClient } from "../hooks/useApiClient";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores";
import { TemplatesEmptyState } from "../components/EmptyStates";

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

  const [templates, setTemplates] = useState<Template[]>([]);
  const [installedTemplates, setInstalledTemplates] = useState<
    InstalledTemplate[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [activeTab, setActiveTab] = useState(0);
  const [installing, setInstalling] = useState<string | null>(null);

  const categories = [
    { label: t.all_categories, value: "" },
    { label: t.email_templates, value: "email" },
    { label: t.sms_templates, value: "sms" },
    { label: t.loyalty_templates, value: "loyalty" },
  ];

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setError(null);

        const [templatesRes, installedRes] = await Promise.all([
          api.get<Template[]>("/api/templates"),
          api.get<InstalledTemplate[]>("/api/templates/merchant/installed"),
        ]);

        if (!templatesRes.ok || !installedRes.ok) {
          throw new Error(t.error_loading_data);
        }

        setTemplates(templatesRes.data);
        setInstalledTemplates(installedRes.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : t.error_loading_data);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [api, t]);

  const handleInstall = useCallback(
    async (templateId: string) => {
      try {
        setInstalling(templateId);
        const response = await api.post<InstalledTemplate>(
          `/api/templates/${templateId}/install`
        );

        if (!response.ok) {
          throw new Error(t.error_installing_template);
        }

        setInstalledTemplates([...installedTemplates, response.data]);
        useAppStore.getState().addToast({ content: t.toast_template_installed, tone: "success" });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : t.error_installing_template
        );
      } finally {
        setInstalling(null);
      }
    },
    [installedTemplates, api, t]
  );

  const handleUninstall = useCallback(
    async (templateId: string) => {
      if (!window.confirm(t.confirm_uninstall_template)) {
        return;
      }

      try {
        setInstalling(templateId);
        const response = await api.delete(
          `/api/templates/${templateId}/install`
        );

        if (!response.ok) {
          throw new Error(t.error_uninstalling_template);
        }

        setInstalledTemplates(
          installedTemplates.filter((t) => t.id !== templateId)
        );
        useAppStore.getState().addToast({ content: t.toast_template_uninstalled, tone: "success" });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : t.error_uninstalling_template
        );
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
                    onClick={() => handleUninstall(template.id)}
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
      <Page title={t.templates}>
        <Card>
          <SkeletonBodyText />
        </Card>
      </Page>
    );
  }

  return (
    <Page title={t.templates}>
      <BlockStack gap="400">
        {error && (
          <Banner tone="critical">
            <p>{error}</p>
          </Banner>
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
    </Page>
  );
}
