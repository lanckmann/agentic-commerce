import { Card, BlockStack, Text, Box, InlineStack, Icon, Badge } from "@shopify/polaris";
import { SettingsIcon, CheckCircleIcon } from "@shopify/polaris-icons";
import { useI18n } from "../../i18n";

interface DefaultSetting {
  label: string;
  value: string;
  configured: boolean;
}

interface SettingsEmptyStateProps {
  defaultSettings?: DefaultSetting[];
}

export function SettingsEmptyState({ defaultSettings }: SettingsEmptyStateProps) {
  const { t } = useI18n();

  const settings: DefaultSetting[] = defaultSettings || [
    { label: t.settings_mcp_endpoint, value: t.settings_mcp_default, configured: true },
    { label: t.settings_sync_interval, value: t.settings_sync_default, configured: true },
    { label: t.settings_ai_enrichment, value: t.settings_enrichment_default, configured: true },
    { label: t.settings_attribution_window, value: t.settings_attribution_default, configured: true },
  ];

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack gap="200" blockAlign="center">
          <Icon source={SettingsIcon} tone="base" />
          <Text as="h2" variant="headingMd">{t.settings_default_title}</Text>
        </InlineStack>
        
        <Text as="p" variant="bodyMd" tone="subdued">
          {t.settings_default_description}
        </Text>

        <BlockStack gap="200">
          {settings.map((setting, index) => (
            <Box
              key={index}
              padding="300"
              background="bg-surface-secondary"
              borderRadius="200"
            >
              <InlineStack align="space-between" blockAlign="center">
                <BlockStack gap="100">
                  <Text as="span" variant="bodyMd" fontWeight="semibold">
                    {setting.label}
                  </Text>
                  <Text as="span" variant="bodySm" tone="subdued">
                    {setting.value}
                  </Text>
                </BlockStack>
                {setting.configured && (
                  <Badge tone="success" icon={CheckCircleIcon}>
                    {t.configured}
                  </Badge>
                )}
              </InlineStack>
            </Box>
          ))}
        </BlockStack>
      </BlockStack>
    </Card>
  );
}
